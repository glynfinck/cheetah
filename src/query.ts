import type Connection from './connection';
import type Model from './model';
import type { Row, RowChanges, SchemaDefinition } from './schema';
import type { KdbTypeClass } from './schema/kdb-type';
import {
  Aggregations,
  Condition,
  Expression,
  Groupings,
  columnType,
  parseConditions,
  type ConditionBuilder,
  type ConditionFunction,
} from './expressions';
import CheetahError from './error/cheetahError';
import * as utils from './utils';

/** Flattens an intersection so that editors show the resulting row. */
type Simplify<T> = { [K in keyof T]: T[K] } & {};

type ExpressionMap = Record<string, Expression<any>>;
type ExpressionRow<E extends ExpressionMap> = {
  [K in keyof E]: E[K]['_out'];
};

/** Columns after an as-of join: a left row may have no match on the right. */
export type Joined<
  C extends SchemaDefinition,
  Right extends SchemaDefinition,
  Keys extends string,
> = Simplify<{
  readonly [K in keyof C | keyof Right]: K extends Keys
    ? K extends keyof C
      ? C[K]
      : never
    : K extends keyof Right
      ? { readonly type: Right[K]['type'] }
      : K extends keyof C
        ? C[K]
        : never;
}>;

/** The arguments of `where`. */
export interface Where<C extends SchemaDefinition, Result>
  extends ConditionFunction<C, Result> {
  (condition: (where: ConditionBuilder<C>) => Condition): Result;
}

/** Runs once, when awaited. */
abstract class Runnable<T> implements PromiseLike<T> {
  abstract execute(): Promise<T>;
  /** The q expression that will be sent, without sending it. */
  abstract toQ(): string;

  then<A = T, B = never>(
    onfulfilled?: ((value: T) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: any) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

interface Join {
  readonly table: string;
  readonly keys: readonly string[];
}

interface SelectState {
  readonly connection: Connection;
  readonly table: string;
  /** The model's own columns, which `where` filters on. */
  readonly own: SchemaDefinition;
  /** The model's own columns and the joined ones. */
  readonly columns: SchemaDefinition;
  readonly joins: readonly Join[];
  readonly conditions: readonly Condition[];
  readonly by?: ExpressionMap;
  readonly names?: readonly string[];
  readonly expressions?: ExpressionMap;
  readonly order: readonly { column: string; direction: 'asc' | 'desc' }[];
  readonly limit?: number;
  readonly offset?: number;
}

function whereClause(conditions: readonly Condition[]): string {
  return conditions.length === 0
    ? ''
    : ` where ${conditions.map(({ q }) => q).join(',')}`;
}

function expressionList(map: ExpressionMap): string {
  return Object.entries(map)
    .map(([name, { q }]) => (name === q ? name : `${name}:${q}`))
    .join(',');
}

function validateExpressions(map: unknown): asserts map is ExpressionMap {
  const entries = utils.isObject(map) ? Object.entries(map) : [];
  if (entries.length === 0) {
    throw new CheetahError('The callback must return at least one expression.');
  }
  for (const [name, expression] of entries) {
    if (!utils.isValidVariableName(name) || utils.isReservedName(name)) {
      throw new CheetahError(
        `Invalid name \`${name}\` for an expression. Must be alphanumeric, have a letter for the first character, and not be a q keyword.`
      );
    }
    if (!(expression instanceof Expression)) {
      throw new CheetahError(`\`${name}\` is not an expression.`);
    }
  }
}

function validateCount(name: string, val: number): void {
  if (!Number.isSafeInteger(val) || val < 0) {
    throw new CheetahError(`\`${name}\` must be a whole number of 0 or more.`);
  }
}

/**
 * A select on a model, built up with chained calls and sent when awaited.
 * Every call returns a new query, so a query can be reused as a starting point.
 *
 * `S` is the model's schema, `C` adds the joined columns, and `R` is the row
 * that comes back.
 */
export class SelectQuery<
  S extends SchemaDefinition,
  C extends SchemaDefinition,
  R,
> extends Runnable<R[]> {
  readonly #state: SelectState;

  /** @internal */
  constructor(state: SelectState) {
    super();
    this.#state = state;
  }

  #with(changes: Partial<SelectState>): SelectQuery<any, any, any> {
    return new SelectQuery({ ...this.#state, ...changes });
  }

  /**
   * Keeps the model's rows that match. Several calls are combined with "and".
   *
   *     Trade.where('price', '>', 100).where({ sym: 'AAPL' })
   *     Trade.where((w) => w.or(w('size', '>', 500), w('sym', 'like', 'A*')))
   */
  where: Where<S, SelectQuery<S, C, R>> = (...args: unknown[]) =>
    this.#with({
      conditions: [
        ...this.#state.conditions,
        ...parseConditions(this.#state.own, args),
      ],
    });

  /**
   * Adds the latest row of another model at or before each row (q's `aj`).
   * The last key is the time, and the ones before it have to be equal. As in
   * q, the other table must be sorted by time within the other keys.
   *
   *     Trade.select().asof(Quote, ['sym', 'time'])
   */
  asof<
    Right extends SchemaDefinition,
    const Keys extends readonly (keyof C & keyof Right & string)[],
  >(
    model: Model<Right>,
    keys: Keys
  ): SelectQuery<
    S,
    Joined<C, Right, Keys[number]>,
    Row<Joined<C, Right, Keys[number]>>
  > {
    const { columns, joins, names, expressions, by, order } = this.#state;
    if (names || expressions || by || order.length > 0) {
      throw new CheetahError(
        '`asof` must come before choosing columns, `by` and `orderBy`.'
      );
    }
    if (keys.length === 0) {
      throw new CheetahError('`asof` needs at least one key.');
    }
    for (const key of keys) {
      const left = columnType(columns, key);
      const right = columnType(model.schema.schema, key);
      if (left !== right) {
        throw new CheetahError(
          `The key \`${key}\` is a ${left.kdbName} on the left of the join and a ${right.kdbName} on the right.`
        );
      }
    }

    const merged: Record<string, { type: KdbTypeClass }> = { ...columns };
    for (const [name, { type }] of Object.entries(model.schema.schema)) {
      if (!(keys as readonly string[]).includes(name)) {
        merged[name] = { type };
      }
    }
    return this.#with({
      columns: merged,
      joins: [...joins, { table: model.tableName, keys }],
    });
  }

  /** Every column. */
  select(): SelectQuery<S, C, Row<C>>;
  /**
   * Aggregates all rows into one.
   *
   *     Trade.select(({ count, max }) => ({ n: count(), high: max('price') }))
   */
  select<E extends ExpressionMap>(
    build: (agg: Aggregations<C>) => E
  ): SelectQuery<S, C, Simplify<ExpressionRow<E>>>;
  /** Only the named columns. */
  select<K extends keyof C & string>(
    ...columns: K[]
  ): SelectQuery<S, C, Simplify<Pick<Row<C>, K>>>;
  select(...args: any[]): SelectQuery<any, any, any> {
    if (typeof args[0] === 'function') {
      const expressions = args[0](new Aggregations(this.#state.columns));
      validateExpressions(expressions);
      return this.#with({ expressions, names: undefined });
    }
    for (const name of args) {
      columnType(this.#state.columns, name);
    }
    return this.#with({
      expressions: undefined,
      names: args.length > 0 ? args : undefined,
    });
  }

  /**
   * Groups the rows. Follow it with `select` to choose the aggregations.
   *
   *     Trade.by('sym').select(({ wavg }) => ({ vwap: wavg('size', 'price') }))
   *     Trade.by(({ xbar }) => ({ time: xbar(60_000, 'time') })).select(...)
   */
  by<K extends keyof C & string>(
    ...columns: [K, ...K[]]
  ): GroupedQuery<S, C, Pick<Row<C>, K>>;
  by<E extends ExpressionMap>(
    build: (group: Groupings<C>) => E
  ): GroupedQuery<S, C, ExpressionRow<E>>;
  by(...args: any[]): GroupedQuery<any, any, any> {
    const group = new Groupings(this.#state.columns);
    const by =
      typeof args[0] === 'function'
        ? args[0](group)
        : Object.fromEntries(
            args.map((name) => [name, group.column(name as never)])
          );
    validateExpressions(by);
    return new GroupedQuery((build) => {
      const expressions = build(new Aggregations(this.#state.columns));
      validateExpressions(expressions);
      return this.#with({ by, expressions, names: undefined });
    });
  }

  /** Call it again to break ties with another column. */
  orderBy(
    column: (keyof R | keyof C) & string,
    direction: 'asc' | 'desc' = 'asc'
  ): SelectQuery<S, C, R> {
    if (direction !== 'asc' && direction !== 'desc') {
      throw new CheetahError('The direction must be `asc` or `desc`.');
    }
    return this.#with({ order: [...this.#state.order, { column, direction }] });
  }

  limit(count: number): SelectQuery<S, C, R> {
    validateCount('limit', count);
    return this.#with({ limit: count });
  }

  offset(count: number): SelectQuery<S, C, R> {
    validateCount('offset', count);
    return this.#with({ offset: count });
  }

  /** The type of every column in the result, in order. */
  #output(): Record<string, KdbTypeClass> {
    const { columns, names, expressions, by } = this.#state;
    if (expressions) {
      return Object.fromEntries(
        Object.entries({ ...by, ...expressions }).map(([name, { type }]) => [
          name,
          type,
        ])
      );
    }
    return Object.fromEntries(
      (names ?? Object.keys(columns)).map((name) => [name, columns[name].type])
    );
  }

  /** The table to select from, with its where clause. */
  #source(): string {
    const { table, joins, conditions } = this.#state;
    const filtered = `${table}${whereClause(conditions)}`;
    if (joins.length === 0) {
      return filtered;
    }
    return joins.reduce(
      (left, { table: right, keys }) =>
        `aj[${utils.symbolList(keys)};${left};${right}]`,
      conditions.length > 0 ? `(select from ${filtered})` : table
    );
  }

  #build(): string {
    const { columns, names, expressions, by, order, limit, offset } =
      this.#state;

    const sortable = expressions ? this.#output() : columns;
    // q evaluates right to left, so the first column is sorted by last and wins
    let arrange = order
      .map(({ column, direction }) => {
        if (!Object.hasOwn(sortable, column)) {
          throw new CheetahError(
            `Cannot order by \`${column}\`, it is not one of the columns: ${Object.keys(sortable).join(', ')}.`
          );
        }
        return `\`${column} x${direction} `;
      })
      .join('');
    if (limit !== undefined) {
      arrange = `${offset ? `${offset} ${limit}` : limit} sublist ${arrange}`;
    } else if (offset) {
      arrange = `${offset} _ ${arrange}`;
    }

    if (expressions) {
      const list = expressionList(expressions);
      return by
        ? `${arrange}0!select ${list} by ${expressionList(by)} from ${this.#source()}`
        : `${arrange}select ${list} from ${this.#source()}`;
    }

    const list = names ? `${names.join(',')} ` : '';
    if (arrange === '') {
      return `select ${list}from ${this.#source()}`;
    }
    const arranged = `${arrange}select from ${this.#source()}`;
    return names ? `select ${list}from (${arranged})` : arranged;
  }

  toQ(): string {
    // JSON.parse would round longs above 2^53, so they travel as strings
    const longs = Object.entries(this.#output())
      .filter(([, Type]) => Type.kdbName === 'long')
      .map(([name]) => `${name}:string ${name}`);
    const query = this.#build();
    return longs.length > 0
      ? `update ${longs.join(',')} from (${query})`
      : query;
  }

  async execute(): Promise<R[]> {
    const rows = await this.#state.connection.query<Record<string, unknown>[]>(
      this.toQ()
    );
    const output = Object.entries(this.#output());
    return rows.map(
      (row) =>
        Object.fromEntries(
          output.map(([name, Type]) => [name, Type.hydrate(row[name])])
        ) as R
    );
  }

  /** The first row, or null when there is none. */
  async first(): Promise<R | null> {
    const limit = Math.min(this.#state.limit ?? 1, 1);
    const [row] = await this.#with({ limit }).execute();
    return row ?? null;
  }

  /** The number of rows this query returns. */
  async count(): Promise<number> {
    return this.#state.connection.query<number>(`count ${this.#build()}`);
  }

  /** The different values in a column of the rows that match. */
  async distinct<K extends keyof C & string>(column: K): Promise<Row<C>[K][]> {
    const Type = columnType(this.#state.columns, column);
    const query = `exec distinct ${column} from ${this.#source()}`;
    const values = await this.#state.connection.query<unknown[] | string>(
      Type.kdbName === 'long' ? `string ${query}` : query
    );
    // a list of chars arrives as one string
    return [...values].map((value) => Type.hydrate(value));
  }
}

/** What `by` returns: a group still needs its aggregations. */
export class GroupedQuery<
  S extends SchemaDefinition,
  C extends SchemaDefinition,
  G,
> {
  readonly #select: (
    build: (agg: Aggregations<any>) => unknown
  ) => SelectQuery<any, any, any>;

  /** @internal */
  constructor(
    select: (
      build: (agg: Aggregations<any>) => unknown
    ) => SelectQuery<any, any, any>
  ) {
    this.#select = select;
  }

  select<E extends ExpressionMap>(
    build: (agg: Aggregations<C>) => E
  ): SelectQuery<S, C, Simplify<G & ExpressionRow<E>>> {
    return this.#select(build);
  }
}

/** Shared by update and delete. Resolves to the number of rows changed. */
abstract class ChangeQuery<S extends SchemaDefinition> extends Runnable<number> {
  protected conditions: readonly Condition[] = [];
  #all = false;

  /** @internal */
  constructor(protected readonly model: Model<S>) {
    super();
  }

  where: Where<S, this> = (...args: unknown[]) => {
    this.conditions = [
      ...this.conditions,
      ...parseConditions(this.model.schema.schema, args),
    ];
    return this;
  };

  /** Confirms that every row should change, when there is no `where`. */
  all(): this {
    this.#all = true;
    return this;
  }

  protected abstract statement(): string;

  toQ(): string {
    if (this.conditions.length === 0 && !this.#all) {
      throw new CheetahError(
        'This would change every row in the table. Add a `where`, or call `all()` if that is the intention.'
      );
    }
    const { tableName } = this.model;
    const where = whereClause(this.conditions);
    return (
      `{[]cheetahN:exec count i from ${tableName}${where};` +
      `${this.statement()} from \`${tableName}${where};cheetahN}[]`
    );
  }

  async execute(): Promise<number> {
    return this.model.connection.query<number>(this.toQ());
  }
}

export class UpdateQuery<
  S extends SchemaDefinition,
> extends ChangeQuery<S> {
  readonly #changes: string;

  /** @internal */
  constructor(model: Model<S>, changes: RowChanges<S>) {
    super(model);
    const columns = model.schema.schema;
    const entries = Object.entries(changes).filter(
      ([, val]) => val !== undefined
    );
    if (entries.length === 0) {
      throw new CheetahError('An update needs at least one column to set.');
    }
    this.#changes = entries
      .map(([name, val]) => {
        const Type = columnType(columns, name);
        if (val === null && columns[name].required) {
          throw new CheetahError(
            `The column \`${name}\` is required and cannot be set to null.`
          );
        }
        return `${name}:${Type.convert(val)}`;
      })
      .join(',');
  }

  protected statement(): string {
    return `update ${this.#changes}`;
  }
}

export class DeleteQuery<
  S extends SchemaDefinition,
> extends ChangeQuery<S> {
  protected statement(): string {
    return 'delete';
  }
}
