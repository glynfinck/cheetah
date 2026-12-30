# Cheetah

Cheetah is a TypeScript ORM for kdb+/q. You describe a table once as a schema, and get typed create, select, update and delete on it, with q-sql features such as `by`, `xbar`, weighted averages and as-of joins.

```ts
import { cheetah, Schema, types } from '@glynfinck/cheetah';

await cheetah.connect('localhost', 5001);

const Trade = await cheetah.model(
  'Trade',
  new Schema({
    time: { type: types.Time, required: true },
    sym: { type: types.Symbol, required: true },
    price: { type: types.Real },
    size: { type: types.Int, default: 100 },
  })
);

await Trade.create({ time: new Date(), sym: 'AAPL', price: 45.99 });

const vwaps = await Trade.by('sym').select(({ count, wavg }) => ({
  trades: count(),
  vwap: wavg('size', 'price'),
}));
// { sym: string; trades: number; vwap: number | null }[]
```

## Installation

```sh
npm install @glynfinck/cheetah
```

Cheetah needs Node.js 20.19 or later, and a kdb+ process that has loaded the server script in this package:

```sh
q node_modules/@glynfinck/cheetah/q/cheetah.q -p 5001
```

**The script evaluates every message it receives as q code.** Only open the port to clients you trust, and start q with `-u` or `-U` to ask for a password.

## Connecting to kdb+

```ts
await cheetah.connect('localhost', 5001, {
  user: 'glyn', // optional
  pass: 'secret', // optional
  timeout: 5000, // optional, in milliseconds
});

await cheetah.close();
```

`cheetah` holds one connection. For a second kdb+ process, create another instance with `new Cheetah()`.

`cheetah.connection.query('til 5')` runs any q expression and returns its value as parsed JSON.

## Defining a model

```ts
const Quote = await cheetah.model('Quote', {
  time: { type: types.Time, required: true },
  sym: { type: types.Symbol, required: true },
  bid: { type: types.Float },
  ask: { type: types.Float },
});
```

A column takes these options:

| Option     | Meaning                                          |
| ---------- | ------------------------------------------------ |
| `type`     | One of the types below                           |
| `required` | Reject a row without a value for this column     |
| `default`  | The value to use when a row has none             |

The table is named after the model, in lowercase with an "s": `Quote` becomes `quotes`. Pass `{ tableName: 'companies' }` as a third argument to choose another name.

`cheetah.model()` creates the table if it does not exist. **If the table does exist, its columns are changed to match the schema.** An empty table can change freely. Once a table has rows you can add columns, but removing a column or changing its type is an error.

Column names must be letters and digits, and cannot be q keywords such as `select` or `type`.

### Types

| Type                                      | Write                      | Read      |
| ----------------------------------------- | -------------------------- | --------- |
| `Bool`                                    | `boolean`                  | `boolean` |
| `Byte`, `Short`, `Int`                    | `number`, `bigint`, `string` | `number`  |
| `Long`                                    | `number`, `bigint`, `string` | `bigint`  |
| `Real` (up to 7 digits), `Float`          | `number`                   | `number`  |
| `Char`, `Symbol`                          | `string`                   | `string`  |
| `KDate`, `Month`, `DateTime`, `Timestamp` | `Date`                     | `Date`    |
| `Time`, `Minute`, `Second`, `Timespan`    | `Date`                     | `Date`    |

- `Long` is read as a `bigint` because a `number` loses digits above 2<sup>53</sup>.
- Dates are written and read in the local time zone of the Node.js process. Set `TZ=UTC` if your tables hold UTC.
- Times without a date are read as a `Date` on 2000-01-01.
- A `Date` holds milliseconds, so the microseconds and nanoseconds of a `Timestamp` or `Timespan` are dropped when read.
- q nulls are read as `null`. In q an empty symbol and a blank char are nulls too. `Bool` and `Byte` have no null, so a missing value is stored as `false` or `0`.

## Creating rows

```ts
const row = await Trade.create({ time: new Date(), sym: 'AAPL' });
const rows = await Trade.create([
  { time: new Date(), sym: 'AAPL', price: 45.99 },
  { time: new Date(), sym: 'MSFT', price: 60.1 },
]);
```

A list is inserted in one query. If any row is invalid, `create` rejects and nothing is inserted.

## Querying rows

A query is sent when you `await` it. Every call returns a new query, so you can build several from the same start.

```ts
await Trade.select(); // every column
await Trade.select('sym', 'price').orderBy('price', 'desc').limit(10);

await Trade.where({ sym: 'AAPL' }).first(); // a row or null
await Trade.where({ sym: 'AAPL' }).count();
await Trade.select().distinct('sym');

Trade.select('sym').toQ(); // 'select sym from trades'
```

### Filtering

```ts
Trade.where({ sym: 'AAPL', price: null });
Trade.where('price', '>', 40).where('sym', 'in', ['AAPL', 'MSFT']);
Trade.where('time', 'within', [open, close]);
Trade.where('sym', 'like', 'A*');
Trade.where((w) => w.or(w('price', '>', 100), w.not(w({ sym: 'AAPL' }))));
```

The operators are `=`, `<>`, `<`, `<=`, `>`, `>=`, `in`, `not in`, `within` and `like`. Values are checked against the schema and escaped.

As in q, conditions run in the order you write them, so put the most selective first.

### Grouping and aggregating

```ts
await Trade.by(({ column, xbar }) => ({
  sym: column('sym'),
  bucket: xbar(5 * 60_000, 'time'), // milliseconds
}))
  .select(({ first, max, min, last, sum }) => ({
    open: first('price'),
    high: max('price'),
    low: min('price'),
    close: last('price'),
    volume: sum('size'),
  }))
  .orderBy('bucket');
```

The aggregations are `count`, `countDistinct`, `sum`, `avg`, `wavg`, `med`, `dev`, `min`, `max`, `first` and `last`. Without `by`, they reduce the whole table to one row.

### As-of joins

`asof` is q's `aj`. It adds the latest row of another model at or before each row:

```ts
await Trade.where({ sym: 'AAPL' })
  .asof(Quote, ['sym', 'time'])
  .select('time', 'price', 'bid', 'ask');
```

The last key is the time, and the others must be equal. As in q, the other table has to be sorted by time within the other keys. `where` filters the model's own rows before the join.

## Updating and deleting rows

Both resolve to the number of rows that matched.

```ts
await Trade.update({ price: 50 }).where({ sym: 'AAPL' });
await Trade.delete().where('price', '<', 1);
```

Without a `where` they are rejected, unless you call `.all()` to confirm that you mean every row.

## Limits

- Cheetah works with in-memory tables. It does not support keyed, splayed or partitioned tables.
- There is no type for string columns (lists of chars) or GUIDs yet.
- Infinities cannot be read, because q writes them as invalid JSON.

## Upgrading from 1.x

Version 2 is a rewrite in TypeScript with a few breaking changes:

- Import the named export: `const { cheetah } = require('@glynfinck/cheetah')`.
- Load `q/cheetah.q` in q, instead of your own `.z.ws` handler.
- `create` returns the stored values instead of q literals, a single row for a single object, and rejects on an invalid row instead of logging it.

## Development

```sh
npm install
npm test
```

The integration tests start a real kdb+ process on port 5001. They run when `q` is on your `PATH`, or when `Q_BIN` points to it, and are reported as pending otherwise.
