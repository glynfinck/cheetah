import * as utils from './utils';
import { isKdbType } from './schema-types';
import type { KdbTypeClass, InputOf, OutputOf } from './schema/kdb-type';
import type Connection from './connection';
import CheetahError from './error/cheetahError';
import SchemaColumnError from './error/schemaColumnError';
import SchemaColumnMissingKey from './error/schemaColumnMissingKey';
import SchemaColumnTypeError from './error/schemaColumnTypeError';
import SchemaColumnInvalidKeys from './error/schemaColumnInvalidKeys';

export interface ColumnDefinition<T extends KdbTypeClass = KdbTypeClass> {
  /** One of the types in `cheetah.types`. */
  readonly type: T;
  /** Reject rows that have no value for this column. */
  readonly required?: boolean;
  /** Used when a row has no value for this column. */
  readonly default?: InputOf<T> | null;
}

export type SchemaDefinition = Readonly<Record<string, ColumnDefinition>>;

/** What a column holds when read: null is possible unless it is `required`. */
export type ColumnOutput<D extends ColumnDefinition> = D extends {
  readonly required: true;
}
  ? OutputOf<D['type']>
  : OutputOf<D['type']> extends boolean
    ? OutputOf<D['type']>
    : OutputOf<D['type']> | null;

/** A row read from the table. */
export type Row<S extends SchemaDefinition> = {
  -readonly [K in keyof S]: ColumnOutput<S[K]>;
};

type MandatoryKeys<S extends SchemaDefinition> = {
  [K in keyof S]: S[K] extends { readonly required: true }
    ? S[K] extends { readonly default: {} }
      ? never
      : K
    : never;
}[keyof S];

type ColumnInput<D extends ColumnDefinition> = D extends {
  readonly required: true;
}
  ? InputOf<D['type']>
  : InputOf<D['type']> | null;

/** A row to insert: only required columns without a default are mandatory. */
export type NewRow<S extends SchemaDefinition> = {
  -readonly [K in MandatoryKeys<S>]: ColumnInput<S[K]>;
} & {
  -readonly [K in Exclude<keyof S, MandatoryKeys<S>>]?: ColumnInput<S[K]>;
};

/** The values an update may set. */
export type RowChanges<S extends SchemaDefinition> = {
  -readonly [K in keyof S]?: ColumnInput<S[K]>;
};

const COLUMN_KEYS = new Set(['type', 'required', 'default']);

export default class Schema<const S extends SchemaDefinition = SchemaDefinition> {
  readonly schema: S;

  constructor(schema: S) {
    Schema.isValidSchemaObj(schema);
    this.schema = schema;
  }

  /** Throws when `obj` is not a valid schema definition. */
  static isValidSchemaObj(obj: unknown): asserts obj is SchemaDefinition {
    if (!utils.isObject(obj)) {
      throw new CheetahError(
        'Invalid input `obj`. Input `obj` must be of type Object.'
      );
    }

    for (const [column, definition] of Object.entries(obj)) {
      if (!utils.isValidVariableName(column) || utils.isReservedName(column)) {
        throw new CheetahError(
          `Invalid column name \`${column}\`. Must be alphanumeric, have a letter for the first character, and not be a q keyword.`
        );
      }
      if (!utils.isObject(definition)) {
        throw new SchemaColumnError(column);
      }

      const type = definition.type;
      if (!type) {
        throw new SchemaColumnMissingKey(column, 'type');
      }
      if (!isKdbType(type)) {
        throw new SchemaColumnTypeError(
          column,
          (type as { name?: string }).name ?? String(type)
        );
      }

      const invalidKeys = utils.difference(Object.keys(definition), COLUMN_KEYS);
      if (invalidKeys.size > 0) {
        throw new SchemaColumnInvalidKeys(column, invalidKeys, COLUMN_KEYS);
      }

      if (definition.default !== undefined) {
        const err = type.valid(definition.default);
        if (err) {
          throw new CheetahError(
            `Invalid default for the column \`${column}\`. ${err.message}`
          );
        }
      }
    }
  }

  /**
   * Throws when moving a table from its current columns to the new schema would
   * lose or invent data. An empty table can change freely.
   *
   * @internal
   */
  static _validateSchemaUpdate(
    name: string,
    table_name: string,
    current_table_size: number,
    current_schema_obj: SchemaDefinition,
    new_schema_obj: SchemaDefinition
  ): void {
    if (current_table_size === 0) {
      return;
    }

    const columns = utils.union(
      Object.keys(current_schema_obj),
      Object.keys(new_schema_obj)
    );
    for (const column of columns) {
      const current = current_schema_obj[column];
      const next = new_schema_obj[column];

      if (!current && next.required && (next.default ?? null) === null) {
        throw new CheetahError(
          `Must provide a default in the schema for model '${name}' for the column with name '${column}' if the table exists, is not empty, and "required" is set to "true". Either provide a default value to the schema for model '${name}', remove rows from the table '${table_name}', or remove the "required" key in the schema.`
        );
      }

      if (current && next && !utils.isSameType(current.type, next.type)) {
        throw new CheetahError(
          `A column's type was changed for the schema of model '${name}' and the corresponding table with name '${table_name}' is not empty. The column '${column}' has a current type of '${current.type.name}' and was tried to change to type '${next.type.name}'.`
        );
      }

      if (current && !next) {
        throw new CheetahError(
          `Tried to remove the column "${column}" in the schema for model '${name}' and the table is not empty. To remove the column from a table first delete all data in the table with name '${table_name}'.`
        );
      }
    }
  }

  /** Checks a new schema against the table that is in the database now. */
  static async validateSchemaUpdate(
    name: string,
    table_name: string,
    new_schema: Schema<any>,
    connection: Connection
  ): Promise<void> {
    const [current_schema, table_size] =
      await connection.getCurrentTableTypeSchema(table_name);

    Schema._validateSchemaUpdate(
      name,
      table_name,
      table_size,
      current_schema,
      new_schema.schema
    );
  }
}
