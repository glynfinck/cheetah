import Connection, { type ConnectOptions } from './connection';
import Model, { type ModelOptions } from './model';
import Schema, { type SchemaDefinition } from './schema';
import * as types from './schema-types';
import * as utils from './utils';
import CheetahError from './error/cheetahError';
import MissingSchemaError from './error/missingSchema';

/**
 * Holds a connection and its models. The package exports an instance named
 * `cheetah`, and most apps only need that one. Create another to work with a
 * second kdb+ process.
 */
export class Cheetah {
  /** The default connection, set by `connect()`. */
  connection: Connection | null = null;
  readonly models: Record<string, Model<any>> = {};
  readonly types = types;
  readonly Schema = Schema;
  readonly Model = Model;
  readonly Cheetah = Cheetah;

  /**
   * Connects to a q process that has loaded `q/cheetah.q`.
   *
   *     await cheetah.connect('localhost', 5001);
   */
  async connect(
    host: string,
    port: number,
    options?: ConnectOptions
  ): Promise<Connection> {
    if (typeof host !== 'string' || !host || !Number.isInteger(port)) {
      throw new CheetahError(
        'The parameters for `cheetah.connect()` must be a host and port with types of string and integer respectively'
      );
    }

    this.connection = await new Connection().connect(host, port, options);
    return this.connection;
  }

  async close(): Promise<void> {
    await this.connection?.close();
  }

  /**
   * Creates a model, and creates or updates its table in kdb+.
   *
   *     const Trade = await cheetah.model('Trade', new Schema({
   *       sym: { type: types.Symbol, required: true },
   *       price: { type: types.Real },
   *     }));
   */
  async model<const S extends SchemaDefinition>(
    name: string,
    schema: Schema<S> | S,
    options?: ModelOptions
  ): Promise<Model<S>>;
  /** Returns a model that was created before. */
  async model(name: string): Promise<Model<any>>;
  async model(
    name: string,
    schema?: Schema<any> | SchemaDefinition,
    options?: ModelOptions
  ): Promise<Model<any>> {
    if (schema === undefined) {
      if (!Object.hasOwn(this.models, name)) {
        throw new MissingSchemaError(name);
      }
      return this.models[name];
    }

    if (!utils.isObject(schema)) {
      throw new CheetahError(
        'The 2nd parameter to `cheetah.model()` should be a Schema or a valid JavaScript object which will be converted to a Schema.'
      );
    }
    if (!this.connection) {
      throw new CheetahError(
        'Call `cheetah.connect()` before creating a model.'
      );
    }

    const model = await Model.compile(
      name,
      schema instanceof Schema ? schema : new Schema(schema as SchemaDefinition),
      this.connection,
      options
    );
    this.models[name] = model;
    return model;
  }
}

export default new Cheetah();
