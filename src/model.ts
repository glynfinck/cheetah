import type Connection from './connection';
import Schema, {
  type NewRow,
  type Row,
  type RowChanges,
  type SchemaDefinition,
} from './schema';
import { DeleteQuery, SelectQuery, UpdateQuery } from './query';
import * as utils from './utils';
import CheetahError from './error/cheetahError';

export interface ModelOptions {
  /** The table to use, instead of the lowercase plural of the model's name. */
  tableName?: string;
}

/**
 * A table in kdb+ and the schema of its rows. Create one with
 * `cheetah.model()`.
 */
export default class Model<const S extends SchemaDefinition = SchemaDefinition> {
  readonly tableName: string;

  constructor(
    readonly modelName: string,
    readonly schema: Schema<S>,
    readonly connection: Connection,
    options: ModelOptions = {}
  ) {
    this.tableName = options.tableName ?? Model.pluralizeName(modelName);
  }

  static validateName(modelName: string): void {
    if (!utils.isValidVariableName(modelName)) {
      throw new CheetahError(
        'Invalid model name. Must be alphanumeric and have a letter for the first character.'
      );
    }
  }

  static pluralizeName(modelName: string): string {
    return `${modelName.toLowerCase()}s`;
  }

  /** Creates the table for a model, or updates its columns if it exists. */
  static async compile<const S extends SchemaDefinition>(
    name: string,
    schema: Schema<S>,
    connection: Connection,
    options: ModelOptions = {}
  ): Promise<Model<S>> {
    Model.validateName(name);
    const model = new Model<S>(name, schema, connection, options);
    const { tableName } = model;
    if (utils.isReservedName(tableName)) {
      throw new CheetahError(
        `The table name \`${tableName}\` is a q keyword. Choose another one with the \`tableName\` option.`
      );
    }

    if (await connection.tableExists(tableName)) {
      await Schema.validateSchemaUpdate(name, tableName, schema, connection);
      await connection.updateTable(tableName, schema);
    } else if (await connection.variableExists(tableName)) {
      throw new CheetahError(
        `\`${tableName}\` already exists in kdb+ and is not a plain table.`
      );
    } else {
      await connection.createTable(tableName, schema);
    }

    return model;
  }

  /**
   * Inserts one row or a list of rows, and returns what was stored with the
   * defaults filled in. If any row is invalid, nothing is inserted.
   *
   *     await Trade.create({ sym: 'AAPL', price: 45.99 });
   */
  async create(rows: readonly NewRow<S>[]): Promise<Row<S>[]>;
  async create(row: NewRow<S>): Promise<Row<S>>;
  async create(
    rows: NewRow<S> | readonly NewRow<S>[]
  ): Promise<Row<S> | Row<S>[]> {
    if (rows === undefined) {
      throw new CheetahError('The required parameter `rows` is undefined.');
    }
    if (!utils.isObject(rows)) {
      throw new CheetahError(
        'The parameter `rows` must be an object or an array.'
      );
    }

    const list = (Array.isArray(rows) ? rows : [rows]) as unknown[];
    const prepared = list.map((row) => this.#prepareRow(row));
    await this.connection.addRows(this.tableName, this.schema, prepared);

    const stored = prepared.map((row) => this.#storedRow(row));
    return Array.isArray(rows) ? stored : stored[0];
  }

  /** Fills in defaults and nulls, and checks every value. */
  #prepareRow(row: unknown): Record<string, unknown> {
    if (!utils.isObject(row)) {
      throw new CheetahError(
        `The parameter "row" must be an object. A type of "${typeof row}" was given.`
      );
    }

    const schema: SchemaDefinition = this.schema.schema;
    for (const name of Object.keys(row)) {
      if (!Object.hasOwn(schema, name)) {
        throw new CheetahError(
          `The column \`${name}\` is not in the schema for model '${this.modelName}'.`
        );
      }
    }

    const prepared: Record<string, unknown> = {};
    for (const [name, column] of Object.entries(schema)) {
      const value =
        row[name] === undefined ? (column.default ?? null) : row[name];
      if (value === null && column.required) {
        throw new CheetahError(
          `The column \`${name}\` is required for model '${this.modelName}'.`
        );
      }
      const err = column.type.valid(value);
      if (err) {
        throw new CheetahError(
          `Invalid value for the column \`${name}\`. ${err.message}`
        );
      }
      prepared[name] = value;
    }
    return prepared;
  }

  /** The row as a query would return it, for the types where that differs. */
  #storedRow(row: Record<string, unknown>): Row<S> {
    const schema: SchemaDefinition = this.schema.schema;
    return Object.fromEntries(
      Object.entries(schema).map(([name, { type }]) => [
        name,
        type.fromInput(row[name]),
      ])
    ) as Row<S>;
  }

  #query(): SelectQuery<S, S, Row<S>> {
    const { schema } = this.schema;
    return new SelectQuery({
      connection: this.connection,
      table: this.tableName,
      own: schema,
      columns: schema,
      joins: [],
      conditions: [],
      order: [],
    });
  }

  /** Starts a query. See `SelectQuery.select`. */
  get select(): SelectQuery<S, S, Row<S>>['select'] {
    const query = this.#query();
    return query.select.bind(query) as typeof query.select;
  }

  /** Starts a query on the rows that match. See `SelectQuery.where`. */
  get where(): SelectQuery<S, S, Row<S>>['where'] {
    return this.#query().where;
  }

  /** Starts a grouped query. See `SelectQuery.by`. */
  get by(): SelectQuery<S, S, Row<S>>['by'] {
    const query = this.#query();
    return query.by.bind(query) as typeof query.by;
  }

  /**
   * Changes rows, and resolves to how many matched.
   *
   *     await Trade.update({ price: 50 }).where({ sym: 'AAPL' });
   */
  update(changes: RowChanges<S>): UpdateQuery<S> {
    return new UpdateQuery(this, changes);
  }

  /**
   * Deletes rows, and resolves to how many there were.
   *
   *     await Trade.delete().where('price', '<', 1);
   */
  delete(): DeleteQuery<S> {
    return new DeleteQuery(this);
  }
}
