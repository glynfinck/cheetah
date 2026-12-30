import assert from 'node:assert';
import { Cheetah, Model, Schema, types } from '../../src';
import FakeServer from '../connection-server/fake-server';
import { HOST, PORT, describeWithQ } from '../connection-server/connection-server';

describe('Test Model static function `Model.validateName()`', function () {
  it('Test for a valid input name', function () {
    Model.validateName('Test');
    Model.validateName('Test1');
    Model.validateName('Test45345');
    Model.validateName('a1');
  });
});

const tradeSchema = new Schema({
  date: { type: types.KDate },
  time: { type: types.Time },
  sym: { type: types.Symbol, required: true },
  price: { type: types.Real },
  size: { type: types.Int, default: 10 },
  cond: { type: types.Char, default: 'N' },
});
const date = new Date(2020, 0, 1);
const time = new Date(2000, 0, 1, 13, 5, 59, 1);

describe('Test Model queries sent to the server', function () {
  let server: FakeServer;
  const cheetah = new Cheetah();

  beforeEach(async function () {
    server = new FakeServer();
    await cheetah.connect(HOST, await server.start());
  });
  afterEach(async function () {
    await cheetah.close();
    await server.stop();
  });

  /** A model of a table that does not exist yet. */
  async function createTrade() {
    server.answer = () => ({ result: false });
    const Trade = await cheetah.model('Trade', tradeSchema);
    server.answer = (query) => ({
      result: query.startsWith('cols')
        ? ['date', 'time', 'sym', 'price', 'size', 'cond']
        : null,
    });
    return Trade;
  }

  it('creates a table and registers the model', async function () {
    const Trade = await createTrade();
    assert.equal(
      server.queries.at(-1),
      'trades:([]date:`date$();time:`time$();sym:`symbol$();price:`real$();size:`int$();cond:`char$())'
    );
    assert.equal(await cheetah.model('Trade'), Trade);
  });
  it('uses a table name of your choice', async function () {
    server.answer = () => ({ result: false });
    await cheetah.model('Company', { flag: { type: types.Bool } }, { tableName: 'companies' });
    assert.equal(server.queries.at(-1), 'companies:([]flag:`boolean$())');
    await assert.rejects(
      cheetah.model('X', { a: { type: types.Int } }, { tableName: 'select' }),
      /q keyword/
    );
  });
  it('does not overwrite a variable that is not a table', async function () {
    server.answer = (query) => ({ result: query.startsWith('type') ? 7 : true });
    await assert.rejects(cheetah.model('Trade', tradeSchema), /not a plain table/);
  });
  it('inserts a row and returns it with defaults and nulls', async function () {
    const Trade = await createTrade();
    const row = await Trade.create({ date, time, sym: 'AAPL', size: 0 });
    assert.equal(
      server.queries.at(-1),
      '`trades insert (2020.01.01d;13:05:59.001;`AAPL;0Ne;0i;"N")'
    );
    assert.deepEqual(row, { date, time, sym: 'AAPL', price: null, size: 0, cond: 'N' });
  });
  it('inserts many rows in one query', async function () {
    const Trade = await createTrade();
    const before = server.queries.length;
    await Trade.create([
      { date, sym: 'AAPL', price: 45.99 },
      { date, sym: 'BRK B', cond: 'Y' },
    ]);
    assert.deepEqual(server.queries.slice(before), [
      'cols trades',
      '`trades insert (("D"$"\\001" vs "2020.01.01\\0012020.01.01");' +
        '("T"$"\\001" vs "\\001");' +
        '("S"$"\\001" vs "AAPL\\001BRK B");' +
        '("E"$"\\001" vs "45.99\\001");' +
        '("I"$"\\001" vs "10\\00110");' +
        '"NY")',
    ]);
  });
  it('inserts nothing when a row is invalid', async function () {
    const Trade = await createTrade();
    const before = server.queries.length;
    await assert.rejects(Trade.create([{ sym: 'A' }, {} as never]), /`sym` is required/);
    await assert.rejects(Trade.create({ sym: 'A', price: 'x' as never }), /column `price`/);
    await assert.rejects(Trade.create({ sym: 'A', foo: 1 } as never), /not in the schema/);
    assert.equal(server.queries.length, before);
    assert.deepEqual(await Trade.create([]), []);
  });
  it('reads rows back through the schema', async function () {
    const Trade = await createTrade();
    server.answer = () => ({
      result: [
        { date: '2020-01-01', time: '13:05:59.001', sym: 'AAPL', price: 45.990001678466797, size: 50, cond: 'Y' },
        { date: null, time: '', sym: '', price: null, size: null, cond: ' ' },
      ],
    });
    assert.deepEqual(await Trade.select(), [
      { date, time, sym: 'AAPL', price: 45.99, size: 50, cond: 'Y' },
      { date: null, time: null, sym: null, price: null, size: null, cond: null },
    ]);
  });
  it('returns the first row or null', async function () {
    const Trade = await createTrade();
    server.answer = () => ({ result: [{ sym: 'AAPL' }] });
    assert.deepEqual(await Trade.select('sym').first(), { sym: 'AAPL' });
    server.answer = () => ({ result: [] });
    assert.equal(await Trade.select('sym').first(), null);
  });
  it('splits the distinct values of a char column', async function () {
    const Trade = await createTrade();
    server.answer = () => ({ result: 'NY' });
    assert.deepEqual(await Trade.select().distinct('cond'), ['N', 'Y']);
  });
});

describeWithQ('Test Model with q', function () {
  const cheetah = new Cheetah();
  const everything = {
    bool: { type: types.Bool },
    byte: { type: types.Byte },
    short: { type: types.Short },
    int: { type: types.Int },
    long: { type: types.Long },
    real: { type: types.Real },
    float: { type: types.Float },
    char: { type: types.Char },
    symbol: { type: types.Symbol },
    timestamp: { type: types.Timestamp },
    month: { type: types.Month },
    date: { type: types.KDate },
    datetime: { type: types.DateTime },
    timespan: { type: types.Timespan },
    minute: { type: types.Minute },
    second: { type: types.Second },
    time: { type: types.Time },
  } as const;
  const at = (...rest: number[]) => new Date(2000, 0, 1, ...rest);
  const full = {
    bool: true,
    byte: 255,
    short: -5,
    int: 7,
    long: 9007199254740993n,
    real: 1.5e-7,
    float: 0.1 + 0.2,
    char: '"',
    symbol: 'BRK B\\"',
    timestamp: new Date(2021, 11, 31, 23, 59, 58, 7),
    month: new Date(2021, 11, 1),
    date: new Date(2021, 11, 31),
    datetime: new Date(2021, 11, 31, 23, 59, 58, 7),
    timespan: at(23, 59, 58, 7),
    minute: at(23, 59),
    second: at(23, 59, 58),
    time: at(23, 59, 58, 7),
  };

  before(async function () {
    await cheetah.connect(HOST, PORT);
  });
  after(() => cheetah.close());

  it('stores and reads every type, in one row and in many', async function () {
    const Every = await cheetah.model('Every', everything);
    const stored = [
      await Every.create(full),
      await Every.create({}),
      ...(await Every.create([full, {}, full])),
    ];
    assert.deepEqual(stored[0], full);
    assert.deepEqual(await Every.select(), stored);
    // every value can be used to find its row again
    for (const [name, value] of Object.entries(full)) {
      assert.equal(await Every.where({ [name]: value }).count(), 3, name);
      assert.equal(await Every.where(name as 'int', 'in', [value, null] as never).count(), 5, name);
    }
  });
  it('changes the columns of an empty table', async function () {
    const conn = cheetah.connection!;
    await cheetah.model('Trade', { sym: { type: types.Symbol }, price: { type: types.Real } });
    const next = { price: { type: types.Float }, cond: { type: types.Char } };
    await cheetah.model('Trade', next);
    assert.deepEqual(await conn.getCurrentTableTypeSchema('trades'), [next, 0]);
  });
  it('adds a column to a table with rows', async function () {
    const Order = await cheetah.model('Order', { sym: { type: types.Symbol } });
    await Order.create([{ sym: 'A' }, { sym: 'B' }]);
    const Wider = await cheetah.model('Order', {
      sym: { type: types.Symbol },
      venue: { type: types.Symbol, default: 'NYSE' },
      size: { type: types.Long },
    });
    assert.deepEqual(await Wider.select(), [
      { sym: 'A', venue: 'NYSE', size: null },
      { sym: 'B', venue: 'NYSE', size: null },
    ]);
    await assert.rejects(
      cheetah.model('Order', { sym: { type: types.Symbol } }),
      /Tried to remove the column/
    );
  });
});
