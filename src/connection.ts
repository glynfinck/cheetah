import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import STATES from './connection-state';
import KdbType, { type KdbTypeClass } from './schema/kdb-type';
import { convertFromNumType } from './schema-types';
import type Schema from './schema';
import type { SchemaDefinition } from './schema';
import * as utils from './utils';
import CheetahError from './error/cheetahError';
import ParamTypeError from './error/paramTypeError';
import QueryError from './error/queryError';

export interface ConnectOptions {
  /** Username, when the q process was started with `-u` or `-U`. */
  user?: string;
  /** Password for `user`. */
  pass?: string;
  /** Reject a query that has no answer after this many milliseconds. Off by default. */
  timeout?: number;
}

interface PendingRequest {
  query: string;
  resolve(result: unknown): void;
  reject(err: Error): void;
  timer?: NodeJS.Timeout;
}

/** A WebSocket connection to a q process that has loaded `q/cheetah.q`. */
export default class Connection {
  static readonly STATES = STATES;

  readyState: STATES = STATES.disconnected;

  #socket: WebSocket | null = null;
  #pending = new Map<string, PendingRequest>();
  #timeout?: number;

  async connect(
    host: string,
    port: number,
    options: ConnectOptions = {}
  ): Promise<this> {
    if (this.readyState !== STATES.disconnected) {
      throw new CheetahError('This connection is already open.');
    }

    this.#timeout = options.timeout;
    this.readyState = STATES.connecting;

    const socket = new WebSocket(`ws://${host}:${port}`, {
      auth:
        options.user === undefined
          ? undefined
          : `${options.user}:${options.pass ?? ''}`,
    });
    this.#socket = socket;

    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('open', resolve);
        socket.once('error', reject);
      });
    } catch (err) {
      this.readyState = STATES.disconnected;
      throw err;
    }

    this.readyState = STATES.connected;
    socket.on('message', (data) => this.#receive(data.toString()));
    // 'close' always follows 'error', and it rejects what is still waiting
    socket.on('error', () => {});
    socket.on('close', () => {
      this.readyState = STATES.disconnected;
      this.#rejectAll(new CheetahError('The connection to kdb+ was closed.'));
    });

    return this;
  }

  async close(): Promise<void> {
    const socket = this.#socket;
    if (!socket || this.readyState !== STATES.connected) {
      return;
    }
    this.readyState = STATES.disconnecting;
    await new Promise<void>((resolve) => {
      socket.once('close', () => resolve());
      socket.close();
    });
  }

  /**
   * Runs any q expression and returns its value as parsed JSON. The expression
   * is evaluated as it is, so never build it from untrusted input.
   */
  async query<T = unknown>(query: string): Promise<T> {
    const socket = this.#socket;
    if (!socket || this.readyState !== STATES.connected) {
      throw new CheetahError(
        'Tried to query on a connection that is not connected.'
      );
    }

    const id = randomUUID();
    return new Promise<T>((resolve, reject) => {
      const request: PendingRequest = {
        query,
        resolve: resolve as (result: unknown) => void,
        reject,
      };
      if (this.#timeout) {
        request.timer = setTimeout(() => {
          this.#pending.delete(id);
          reject(
            new CheetahError(
              `No answer from kdb+ after ${this.#timeout}ms for the query: ${query}`
            )
          );
        }, this.#timeout);
      }
      this.#pending.set(id, request);
      socket.send(JSON.stringify({ id, query }));
    });
  }

  #receive(message: string): void {
    let answer: { id: string; result?: unknown; error?: string };
    try {
      answer = JSON.parse(message);
    } catch {
      // Without an id there is no telling whose answer this was. q writes
      // infinity as `inf`, which is not JSON, so say so instead of hanging.
      this.#rejectAll(
        new CheetahError(
          `kdb+ sent an answer that is not valid JSON: ${message.slice(0, 200)}`
        )
      );
      return;
    }

    const request = this.#pending.get(answer.id);
    if (!request) {
      return;
    }
    this.#pending.delete(answer.id);
    clearTimeout(request.timer);

    if (answer.error !== undefined) {
      request.reject(new QueryError(answer.error, request.query));
    } else {
      request.resolve(answer.result);
    }
  }

  #rejectAll(err: Error): void {
    for (const request of this.#pending.values()) {
      clearTimeout(request.timer);
      request.reject(err);
    }
    this.#pending.clear();
  }

  async createTable(table_name: string, new_schema: Schema<any>): Promise<void> {
    const definitions: SchemaDefinition = new_schema.schema;
    const columns = Object.entries(definitions).map(
      ([name, column]) => `${name}:\`${column.type.kdbName}$()`
    );
    await this.query(`${table_name}:([]${columns.join(';')})`);
  }

  /**
   * Changes the columns of a table to match a schema. Call
   * `Schema.validateSchemaUpdate()` first, this does not check for lost data.
   */
  async updateTable(table_name: string, new_schema: Schema<any>): Promise<void> {
    const [current, table_size] =
      await this.getCurrentTableTypeSchema(table_name);
    const next: SchemaDefinition = new_schema.schema;

    for (const [column, definition] of Object.entries(next)) {
      const Type: KdbTypeClass = definition.type;
      if (current[column]?.type === Type) {
        continue;
      }
      // a single value fills every row, but an empty table needs an empty list
      const value =
        table_size === 0
          ? `\`${Type.kdbName}$()`
          : Type.convert(definition.default ?? null);
      await this.query(
        `${table_name}:update ${column}:${value} from ${table_name}`
      );
    }

    for (const column of Object.keys(current)) {
      if (!next[column]) {
        await this.query(`${table_name}:delete ${column} from ${table_name}`);
      }
    }
  }

  async getColumnsOrdered(table_name: string): Promise<string[]> {
    return this.query<string[]>(`cols ${table_name}`);
  }

  /** Inserts rows in one query, so either all of them are added or none. */
  async addRows(
    table_name: string,
    schema: Schema<any>,
    rows: readonly Record<string, unknown>[]
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }

    // q inserts by position, so follow the column order of the table
    const names = await this.getColumnsOrdered(table_name);
    const values = names.map((name) => {
      const Type: KdbTypeClass | undefined = schema.schema[name]?.type;
      if (!Type) {
        throw new CheetahError(
          `The table \`${table_name}\` has a column \`${name}\` that is not in the schema.`
        );
      }
      const vals = rows.map((row) => row[name]);
      return vals.length === 1 ? Type.convert(vals[0]) : Type.vector(vals);
    });

    const list =
      values.length === 1 ? `enlist ${values[0]}` : `(${values.join(';')})`;
    await this.query(`\`${table_name} insert ${list}`);
  }

  async variableExists(var_name: string): Promise<boolean> {
    return !!(await this.query(`\`${var_name}~key \`${var_name}`));
  }

  /** The raw JSON value of a variable and its kdb+ type number. */
  async getVariable(name: string): Promise<{ value: unknown; type: number }> {
    this.#validateVariableName('getVariable', name);
    if (!(await this.variableExists(name))) {
      throw new CheetahError(`Variable with name \`${name}\` does not exist.`);
    }

    const value = await this.query(name);
    const type = await this.getVariableNumType(name);
    return { value, type };
  }

  /** Sets a variable, such as `createVariable('limit', new types.Int(5))`. */
  async createVariable<T extends KdbType<any, any>>(
    name: string,
    value: T
  ): Promise<Record<string, T>> {
    this.#validateVariableName('createVariable', name);
    if (!(value instanceof KdbType)) {
      throw new CheetahError(
        `The parameter \`value\` must be an instance of a valid schema type.`
      );
    }

    await this.query(`${name}:${value.getValue()}`);
    return { [name]: value };
  }

  async getVariableNumType(var_name: string): Promise<number> {
    return this.query<number>(`type ${var_name}`);
  }

  async tableExists(table_name: string): Promise<boolean> {
    this.#validateVariableName('tableExists', table_name);
    if (!(await this.variableExists(table_name))) {
      return false;
    }
    // 98 is the type number of a table
    return (await this.getVariableNumType(table_name)) === 98;
  }

  /**
   * The column types and the number of rows of a table in kdb+.
   *
   *     const [schema, size] = await conn.getCurrentTableTypeSchema('trades');
   *     // schema = { date: { type: KDate }, sym: { type: Symbol } }, size = 0
   */
  async getCurrentTableTypeSchema(
    table_name: string
  ): Promise<[Record<string, { type: KdbTypeClass }>, number]> {
    if (!(await this.tableExists(table_name))) {
      throw new CheetahError(`Table with name "${table_name}" does not exist.`);
    }

    const schema: Record<string, { type: KdbTypeClass }> = {};
    for (const column of await this.getColumnsOrdered(table_name)) {
      const numType = await this.query<number>(
        `type exec ${column} from ${table_name}`
      );
      schema[column] = { type: convertFromNumType(numType) };
    }

    return [schema, await this.query<number>(`count ${table_name}`)];
  }

  #validateVariableName(functionName: string, name: string): void {
    if (typeof name !== 'string') {
      throw new ParamTypeError(
        functionName,
        'name',
        typeof name,
        'string',
        'Connection'
      );
    }
    if (!utils.isValidVariableName(name)) {
      throw new CheetahError(
        'Invalid parameter `name`. Must be alphanumeric and have a letter for the first character.'
      );
    }
  }
}
