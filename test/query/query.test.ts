import assert from 'node:assert';
import { Cheetah, Connection, Model, Schema, types } from '../../src';
import { HOST, PORT, describeWithQ } from '../connection-server/connection-server';

const tradeSchema = new Schema({
  time: { type: types.Time, required: true },
  sym: { type: types.Symbol, required: true },
  price: { type: types.Real },
  size: { type: types.Long },
});
const quoteSchema = new Schema({
  time: { type: types.Time, required: true },
  sym: { type: types.Symbol, required: true },
  bid: { type: types.Float },
});

const offline = new Connection();
const Trade = new Model('Trade', tradeSchema, offline);
const Quote = new Model('Quote', quoteSchema, offline);
const at = (h: number, m: number, s = 0) => new Date(2000, 0, 1, h, m, s);

function check(query: { toQ(): string }, expected: string) {
  assert.equal(query.toQ(), expected);
}

describe('Test the q of a select', function () {
  it('selects columns', function () {
    check(Trade.select(), 'update size:string size from (select from trades)');
    check(Trade.select('sym', 'price'), 'select sym,price from trades');
  });
  it('filters', function () {
    const s = Trade.select('sym');
    check(s.where({ sym: 'AAPL', price: 45.5 }), 'select sym from trades where sym=`AAPL,price=45.5e');
    check(s.where('price', '>=', -1).where('size', '<>', 5), 'select sym from trades where price>=-1e,size<>5j');
    check(s.where('price', '=', null), 'select sym from trades where null price');
    check(s.where('price', '<>', null), 'select sym from trades where not null price');
    check(s.where('sym', 'in', ['A']), 'select sym from trades where sym in (enlist `A)');
    check(s.where('sym', 'in', []), 'select sym from trades where sym in (`symbol$())');
    check(s.where('size', 'not in', [1, 2n]), 'select sym from trades where not size in ("J"$"\\001" vs "1\\0012")');
    check(s.where('time', 'within', [at(9, 30), at(16, 0)]), 'select sym from trades where time within (09:30:00.000;16:00:00.000)');
    check(s.where('sym', 'like', 'A*'), 'select sym from trades where sym like "A*"');
    check(s.where('sym', 'like', '*'), 'select sym from trades where sym like enlist "*"');
  });
  it('combines conditions', function () {
    check(
      Trade.select('sym').where((w) =>
        w.or(w('price', '>', 5), w.not(w({ sym: 'A', size: 1 })))
      ),
      'select sym from trades where ((price>5e)|(not (((sym=`A)&(size=1j)))))'
    );
  });
  it('escapes values so they cannot change the query', function () {
    check(
      Trade.select('sym').where({ sym: '`A;exit 0;"\\' }),
      'select sym from trades where sym=(`$"`A;exit 0;\\"\\\\")'
    );
    assert.throws(() => Trade.where({ size: '1;exit 0' }));
  });
  it('orders and pages', function () {
    check(
      Trade.select('sym').orderBy('price', 'desc').orderBy('sym').limit(5),
      'select sym from (5 sublist `price xdesc `sym xasc select from trades)'
    );
    check(Trade.select('sym').limit(5).offset(10), 'select sym from (10 5 sublist select from trades)');
    check(Trade.select('sym').offset(10), 'select sym from (10 _ select from trades)');
  });
  it('aggregates', function () {
    check(
      Trade.select(({ count, max, sum }) => ({ n: count(), high: max('price'), total: sum('price') })),
      'update n:string n from (select n:count i,high:max price,total:sum `float$price from trades)'
    );
    check(
      Trade.by('sym')
        .select(({ wavg }) => ({ vwap: wavg('size', 'price') }))
        .where('size', '>', 0)
        .orderBy('vwap', 'desc')
        .limit(3),
      '3 sublist `vwap xdesc 0!select vwap:size wavg price by sym from trades where size>0j'
    );
    check(
      Trade.by(({ column, xbar }) => ({ sym: column('sym'), bucket: xbar(300_000, 'time') })).select(
        ({ last }) => ({ close: last('price') })
      ),
      '0!select close:last price by sym,bucket:`time$300000 xbar time from trades'
    );
  });
  it('joins as of a time, after filtering the left side', function () {
    check(
      Trade.where({ sym: 'A' }).asof(Quote, ['sym', 'time']).select('price', 'bid'),
      'select price,bid from aj[`sym`time;(select from trades where sym=`A);quotes]'
    );
    check(
      Trade.select().asof(Quote, ['time']).select('bid'),
      'select bid from aj[(enlist `time);trades;quotes]'
    );
  });
  it('does not change a query that others were built from', function () {
    const base = Trade.select('sym');
    base.where({ sym: 'A' }).limit(1);
    check(base, 'select sym from trades');
  });
  it('rejects mistakes', function () {
    const untyped = Trade as any;
    assert.throws(() => untyped.select('nope'), /Unknown column `nope`/);
    assert.throws(() => untyped.where({ sym: undefined }), /is undefined/);
    assert.throws(() => untyped.where('sym', '~', 'A'), /Unknown operator/);
    assert.throws(() => untyped.where('price', '>', null), /cannot take the value/);
    assert.throws(() => untyped.select().orderBy('nope').toQ(), /Cannot order by/);
    assert.throws(() => untyped.select().limit(-1), /whole number/);
    assert.throws(() => untyped.select((a: any) => ({ x: a.avg('sym') })), /needs a number/);
    assert.throws(() => untyped.select('sym').asof(Quote, ['time']), /must come before/);
  });
});

describe('Test the q of an update and a delete', function () {
  it('updates', function () {
    check(
      Trade.update({ price: 5, size: null }).where({ sym: 'A' }),
      '{[]cheetahN:exec count i from trades where sym=`A;update price:5e,size:0Nj from `trades where sym=`A;cheetahN}[]'
    );
    assert.throws(() => Trade.update({}), /at least one column/);
    assert.throws(() => Trade.update({ sym: null as never }), /is required/);
  });
  it('deletes', function () {
    check(
      Trade.delete().where('price', '<', 1),
      '{[]cheetahN:exec count i from trades where price<1e;delete from `trades where price<1e;cheetahN}[]'
    );
  });
  it('needs a where or all()', function () {
    assert.throws(() => Trade.delete().toQ(), /every row/);
    assert.throws(() => Trade.update({ price: 1 }).where({}).toQ(), /every row/);
    check(Trade.delete().all(), '{[]cheetahN:exec count i from trades;delete from `trades;cheetahN}[]');
  });
});

/** Compiles only when both types are the same. */
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type RowOf<Q> = Q extends PromiseLike<(infer R)[]> ? R : never;
function expectType<_T extends true>() {}

describe('Test the types inferred from a schema (checked by tsc)', function () {
  it('infers rows', function () {
    const all = Trade.select();
    expectType<Equal<RowOf<typeof all>, { time: Date; sym: string; price: number | null; size: bigint | null }>>();

    const some = Trade.select('sym', 'price').where({ sym: 'A' });
    expectType<Equal<RowOf<typeof some>, { sym: string; price: number | null }>>();

    const grouped = Trade.by('sym').select(({ count, sum, wavg }) => ({
      n: count(),
      total: sum('size'),
      vwap: wavg('size', 'price'),
    }));
    expectType<Equal<RowOf<typeof grouped>, { sym: string; n: number; total: bigint; vwap: number | null }>>();

    const joined = Trade.select().asof(Quote, ['sym', 'time']).select('sym', 'bid');
    expectType<Equal<RowOf<typeof joined>, { sym: string; bid: number | null }>>();
  });
  it('rejects wrong columns and values', function () {
    // never called, only compiled
    void (() => {
      // @ts-expect-error unknown column
      Trade.select('nope');
      // @ts-expect-error wrong value type
      Trade.where({ price: 'high' });
      // @ts-expect-error like is for symbols
      Trade.where('price', 'like', 'A*');
      // @ts-expect-error not a number
      Trade.select(({ avg }) => ({ x: avg('sym') }));
      // @ts-expect-error sym is required
      Trade.create({ time: new Date() });
      // @ts-expect-error a required column cannot be null
      Trade.update({ sym: null });
    });
  });
});

describeWithQ('Test queries with q', function () {
  const cheetah = new Cheetah();
  let T: typeof Trade;
  let Q: typeof Quote;

  before(async function () {
    await cheetah.connect(HOST, PORT);
  });
  after(() => cheetah.close());

  beforeEach(async function () {
    T = await cheetah.model('Trade', tradeSchema);
    Q = await cheetah.model('Quote', quoteSchema);
    await T.delete().all();
    await Q.delete().all();
    await T.create([
      { time: at(9, 30), sym: 'AAPL', price: 10, size: 100 },
      { time: at(9, 31), sym: 'MSFT', price: 20, size: 200 },
      { time: at(9, 36), sym: 'AAPL', price: 13, size: 200 },
      { time: at(9, 37), sym: 'IBM' },
    ]);
    await Q.create([
      { time: at(9, 29), sym: 'AAPL', bid: 9.5 },
      { time: at(9, 35), sym: 'AAPL', bid: 12.5 },
      { time: at(9, 32), sym: 'MSFT', bid: 19.5 },
    ]);
  });

  it('filters', async function () {
    const syms = async (query: PromiseLike<{ sym: string }[]>) =>
      (await query).map(({ sym }) => sym);
    const s = T.select('sym');
    assert.deepEqual(await syms(s.where({ price: 20 })), ['MSFT']);
    assert.deepEqual(await syms(s.where('price', '=', null)), ['IBM']);
    assert.deepEqual(await syms(s.where('price', '<>', null)), ['AAPL', 'MSFT', 'AAPL']);
    assert.deepEqual(await syms(s.where('sym', 'in', ['IBM'])), ['IBM']);
    assert.deepEqual(await syms(s.where('sym', 'in', [])), []);
    assert.deepEqual(await syms(s.where('sym', 'not in', ['AAPL', 'IBM'])), ['MSFT']);
    assert.deepEqual(await syms(s.where('sym', 'like', 'A*')), ['AAPL', 'AAPL']);
    assert.deepEqual(await syms(s.where('time', 'within', [at(9, 31), at(9, 36)])), ['MSFT', 'AAPL']);
    assert.deepEqual(
      await syms(s.where((w) => w.or(w('sym', '=', 'IBM'), w.not(w({ sym: 'AAPL' }))))),
      ['MSFT', 'IBM']
    );
  });
  it('orders, pages, counts', async function () {
    const ordered = T.select('sym', 'size').orderBy('sym').orderBy('size', 'desc');
    assert.deepEqual(await ordered.limit(2), [
      { sym: 'AAPL', size: 200n },
      { sym: 'AAPL', size: 100n },
    ]);
    assert.deepEqual(await ordered.offset(3), [{ sym: 'MSFT', size: 200n }]);
    assert.deepEqual(await ordered.offset(2).limit(1), [{ sym: 'IBM', size: null }]);
    assert.deepEqual(await ordered.first(), { sym: 'AAPL', size: 200n });
    assert.equal(await T.where({ sym: 'AAPL' }).count(), 2);
    assert.deepEqual(await T.select().distinct('sym'), ['AAPL', 'MSFT', 'IBM']);
    assert.deepEqual(await T.select().distinct('size'), [100n, 200n, null]);
  });
  it('aggregates', async function () {
    assert.deepEqual(
      await T.by('sym')
        .select(({ count, sum, wavg, first }) => ({
          n: count(),
          total: sum('size'),
          vwap: wavg('size', 'price'),
          open: first('price'),
        }))
        .where('size', '>', 0),
      [
        { sym: 'AAPL', n: 2, total: 300n, vwap: 12, open: 10 },
        { sym: 'MSFT', n: 1, total: 200n, vwap: 20, open: 20 },
      ]
    );
    assert.deepEqual(
      await T.by(({ xbar }) => ({ bucket: xbar(300_000, 'time') })).select(({ count }) => ({ n: count() })),
      [
        { bucket: at(9, 30), n: 2 },
        { bucket: at(9, 35), n: 2 },
      ]
    );
  });
  it('joins as of a time', async function () {
    assert.deepEqual(await T.select().asof(Q, ['sym', 'time']).select('sym', 'bid'), [
      { sym: 'AAPL', bid: 9.5 },
      { sym: 'MSFT', bid: null },
      { sym: 'AAPL', bid: 12.5 },
      { sym: 'IBM', bid: null },
    ]);
  });
  it('updates and deletes', async function () {
    assert.equal(await T.update({ price: 11, size: null }).where({ sym: 'AAPL' }), 2);
    assert.equal(await T.where({ price: 11, size: null }).count(), 2);
    assert.equal(await T.delete().where({ sym: 'AAPL' }), 2);
    assert.equal(await T.delete().where({ sym: 'AAPL' }), 0);
    assert.equal(await T.select().count(), 2);
  });
});
