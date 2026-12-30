import { Float, Long } from './schema-types';
import type { ColumnOutput, SchemaDefinition } from './schema';
import type { InputOf, KdbTypeClass } from './schema/kdb-type';
import CheetahError from './error/cheetahError';
import { qString } from './utils';

/** A q expression and the type its value is read back as. */
export class Expression<Out = unknown> {
  declare readonly _out: Out;
  constructor(
    /** @internal */ readonly q: string,
    /** @internal */ readonly type: KdbTypeClass
  ) {}
}

/** A q expression that is true or false for each row. */
export class Condition {
  /** @internal */
  constructor(readonly q: string) {}
}

/** A long that is small enough in practice to read as a Number. */
class Count extends Long {
  static override hydrate(raw: unknown): any {
    return Number(raw);
  }
}

type NumericName = 'byte' | 'short' | 'int' | 'long' | 'real' | 'float';
type BucketName = NumericName | 'date' | 'time' | 'timespan' | 'timestamp';

type KeysOfType<C extends SchemaDefinition, Name extends string> = {
  [K in keyof C & string]: C[K]['type']['kdbName'] extends Name ? K : never;
}[keyof C & string];

export type NumericKey<C extends SchemaDefinition> = KeysOfType<C, NumericName>;
export type BucketKey<C extends SchemaDefinition> = KeysOfType<C, BucketName>;

type SumOutput<T extends KdbTypeClass> = T['kdbName'] extends 'real' | 'float'
  ? number
  : bigint;

const NUMERIC = new Set(['byte', 'short', 'int', 'long', 'real', 'float']);

/** @internal */
export function columnType(columns: SchemaDefinition, name: string): KdbTypeClass {
  if (!Object.hasOwn(columns, name)) {
    throw new CheetahError(
      `Unknown column \`${name}\`. The columns are: ${Object.keys(columns).join(', ')}.`
    );
  }
  return columns[name].type;
}

function numericType(columns: SchemaDefinition, name: string): KdbTypeClass {
  const Type = columnType(columns, name);
  if (!NUMERIC.has(Type.kdbName)) {
    throw new CheetahError(
      `The column \`${name}\` is a ${Type.kdbName}, but this aggregation needs a number.`
    );
  }
  return Type;
}

/** The functions passed to `select((agg) => ({ ... }))`. */
export class Aggregations<C extends SchemaDefinition> {
  readonly #columns: SchemaDefinition;

  /** @internal */
  constructor(columns: C) {
    this.#columns = columns;
  }

  /** The number of rows. */
  count = (): Expression<number> => new Expression('count i', Count);

  countDistinct = (column: keyof C & string): Expression<number> => {
    columnType(this.#columns, column);
    return new Expression(`count distinct ${column}`, Count);
  };

  /** Whole numbers are added up as longs, so the sum of a narrow type does not overflow. */
  sum = <K extends NumericKey<C>>(
    column: K
  ): Expression<SumOutput<C[K]['type']>> => {
    const { kdbName } = numericType(this.#columns, column);
    const Type = kdbName === 'real' || kdbName === 'float' ? Float : Long;
    return new Expression(`sum \`${Type.kdbName}$${column}`, Type);
  };

  avg = (column: NumericKey<C>) => this.#float('avg', column);
  med = (column: NumericKey<C>) => this.#float('med', column);
  dev = (column: NumericKey<C>) => this.#float('dev', column);

  /** The average of `column` weighted by `weight`: `wavg('size', 'price')` is a VWAP. */
  wavg = (
    weight: NumericKey<C>,
    column: NumericKey<C>
  ): Expression<number | null> => {
    numericType(this.#columns, weight);
    numericType(this.#columns, column);
    return new Expression(`${weight} wavg ${column}`, Float);
  };

  min = <K extends keyof C & string>(column: K) => this.#same('min', column);
  max = <K extends keyof C & string>(column: K) => this.#same('max', column);
  first = <K extends keyof C & string>(column: K) =>
    this.#same('first', column);
  last = <K extends keyof C & string>(column: K) => this.#same('last', column);

  #float(name: string, column: string): Expression<number | null> {
    numericType(this.#columns, column);
    return new Expression(`${name} ${column}`, Float);
  }

  #same<K extends keyof C & string>(
    name: string,
    column: K
  ): Expression<ColumnOutput<C[K]>> {
    return new Expression(
      `${name} ${column}`,
      columnType(this.#columns, column)
    );
  }
}

/** The functions passed to `by((group) => ({ ... }))`. */
export class Groupings<C extends SchemaDefinition> {
  readonly #columns: SchemaDefinition;

  /** @internal */
  constructor(columns: C) {
    this.#columns = columns;
  }

  column = <K extends keyof C & string>(
    column: K
  ): Expression<ColumnOutput<C[K]>> =>
    new Expression(column, columnType(this.#columns, column));

  /**
   * Rounds down to a multiple of `size`. The size is in milliseconds for
   * times, timespans and timestamps, and in days for dates.
   */
  xbar = <K extends BucketKey<C>>(
    size: number,
    column: K
  ): Expression<ColumnOutput<C[K]>> => {
    const Type = columnType(this.#columns, column);
    const isFloat = Type.kdbName === 'real' || Type.kdbName === 'float';
    if (!(size > 0) || (!isFloat && !Number.isSafeInteger(size))) {
      throw new CheetahError(
        `The size of an xbar on \`${column}\` must be a positive ${isFloat ? '' : 'whole '}number.`
      );
    }

    let width: string;
    if (Type.kdbName === 'timespan' || Type.kdbName === 'timestamp') {
      width = `(\`timespan$${BigInt(size) * 1000000n})`;
    } else if (NUMERIC.has(Type.kdbName) || ['date', 'time'].includes(Type.kdbName)) {
      width = isFloat ? Float.convert(size) : String(size);
    } else {
      throw new CheetahError(
        `The column \`${column}\` is a ${Type.kdbName}, which xbar does not support.`
      );
    }
    return new Expression(`\`${Type.kdbName}$${width} xbar ${column}`, Type);
  };
}

type Comparison = '=' | '<>' | '<' | '<=' | '>' | '>=';
type Value<C extends SchemaDefinition, K extends keyof C> = InputOf<
  C[K]['type']
>;

export type Match<C extends SchemaDefinition> = {
  readonly [K in keyof C]?: Value<C, K> | null;
};

/** The arguments that describe a condition on the columns `C`. */
export interface ConditionFunction<C extends SchemaDefinition, Result> {
  /** Every column equals its value. */
  (match: Match<C>): Result;
  <K extends keyof C & string>(
    column: K,
    operator: '=' | '<>',
    value: Value<C, K> | null
  ): Result;
  <K extends keyof C & string>(
    column: K,
    operator: Comparison,
    value: Value<C, K>
  ): Result;
  <K extends keyof C & string>(
    column: K,
    operator: 'in' | 'not in',
    values: readonly (Value<C, K> | null)[]
  ): Result;
  /** Both ends are included. */
  <K extends keyof C & string>(
    column: K,
    operator: 'within',
    range: readonly [Value<C, K>, Value<C, K>]
  ): Result;
  /** A q pattern: `*` is any text, `?` any character and `[ab]` one of a set. */
  (
    column: KeysOfType<C, 'symbol'>,
    operator: 'like',
    pattern: string
  ): Result;
}

export interface ConditionBuilder<C extends SchemaDefinition>
  extends ConditionFunction<C, Condition> {
  and(...conditions: Condition[]): Condition;
  or(...conditions: Condition[]): Condition;
  not(condition: Condition): Condition;
}

function compare(
  columns: SchemaDefinition,
  column: string,
  operator: string,
  value: unknown
): string {
  const Type = columnType(columns, column);
  // undefined is nearly always a mistake, and would silently widen a delete
  if (value === undefined) {
    throw new CheetahError(
      `The value to compare the column \`${column}\` with is undefined.`
    );
  }

  switch (operator) {
    case '=':
    case '<>':
      if (value === null && Type.hasNull) {
        return operator === '=' ? `null ${column}` : `not null ${column}`;
      }
      return `${column}${operator}${Type.convert(value)}`;
    case '<':
    case '<=':
    case '>':
    case '>=':
      if (value === null) {
        break;
      }
      return `${column}${operator}${Type.convert(value)}`;
    case 'in':
    case 'not in':
      if (!Array.isArray(value)) {
        break;
      }
      return `${operator === 'in' ? '' : 'not '}${column} in ${Type.vector(value)}`;
    case 'within':
      if (!Array.isArray(value) || value.length !== 2 || value.includes(null)) {
        break;
      }
      return `${column} within (${Type.convert(value[0])};${Type.convert(value[1])})`;
    case 'like':
      if (typeof value !== 'string' || Type.kdbName !== 'symbol') {
        break;
      }
      // a string of one character is an atom in q, and like needs a list
      return `${column} like ${value.length === 1 ? `enlist ${qString(value)}` : qString(value)}`;
    default:
      throw new CheetahError(`Unknown operator \`${operator}\`.`);
  }
  throw new CheetahError(
    `The operator \`${operator}\` on the column \`${column}\` cannot take the value ${String(value)}.`
  );
}

function join(conditions: Condition[], operator: '&' | '|'): Condition {
  if (conditions.length === 0) {
    throw new CheetahError('`and` and `or` need at least one condition.');
  }
  return new Condition(
    `(${conditions.map(({ q }) => `(${q})`).join(operator)})`
  );
}

/** @internal */
export function parseConditions(
  columns: SchemaDefinition,
  args: readonly unknown[]
): Condition[] {
  const [first, operator, value] = args;
  if (typeof first === 'function') {
    const condition = first(conditionBuilder(columns));
    if (!(condition instanceof Condition)) {
      throw new CheetahError('The `where` callback must return a condition.');
    }
    return [condition];
  }
  if (typeof first === 'string') {
    return [new Condition(compare(columns, first, operator as string, value))];
  }
  if (typeof first !== 'object' || first === null) {
    throw new CheetahError(
      '`where` takes a column, an operator and a value, or an object, or a function.'
    );
  }
  return Object.entries(first).map(
    ([column, val]) => new Condition(compare(columns, column, '=', val))
  );
}

function conditionBuilder(columns: SchemaDefinition): ConditionBuilder<any> {
  const build = (...args: unknown[]): Condition => {
    const conditions = parseConditions(columns, args);
    return conditions.length === 1 ? conditions[0] : join(conditions, '&');
  };
  return Object.assign(build, {
    and: (...conditions: Condition[]) => join(conditions, '&'),
    or: (...conditions: Condition[]) => join(conditions, '|'),
    not: (condition: Condition) => new Condition(`not (${condition.q})`),
  }) as ConditionBuilder<any>;
}
