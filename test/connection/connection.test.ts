import assert from 'node:assert';
import { Cheetah, Connection, types } from '../../src';
import FakeServer from '../connection-server/fake-server';
import { HOST, PORT, describeWithQ } from '../connection-server/connection-server';

describe('Test Connection over a WebSocket', function () {
  let server: FakeServer;
  let port: number;
  const cheetah = new Cheetah();

  beforeEach(async function () {
    server = new FakeServer();
    port = await server.start();
  });
  afterEach(async function () {
    await cheetah.close();
    await server.stop();
  });

  it('connects and closes', async function () {
    const conn = await cheetah.connect(HOST, port);
    assert.equal(conn.readyState, Connection.STATES.connected);
    await conn.close();
    assert.equal(conn.readyState, Connection.STATES.disconnected);
    await assert.rejects(conn.query('1+1'), /not connected/);
  });
  it('rejects an invalid host or port', async function () {
    await assert.rejects(cheetah.connect('', 5001), { name: 'CheetahError' });
    await assert.rejects(cheetah.connect(HOST, 1.5), { name: 'CheetahError' });
  });
  it('can be used again after connecting fails', async function () {
    const conn = new Connection();
    await assert.rejects(conn.connect(HOST, 1));
    assert.equal(conn.readyState, Connection.STATES.disconnected);
    await conn.connect(HOST, port);
    await conn.close();
  });
  it('matches answers to queries that run at the same time', async function () {
    server.answer = (query) => ({ result: `answer to ${query}` });
    const conn = await cheetah.connect(HOST, port);
    assert.deepEqual(
      await Promise.all(['a', 'b', 'c'].map((query) => conn.query(query))),
      ['answer to a', 'answer to b', 'answer to c']
    );
  });
  it('rejects with the error q reports', async function () {
    server.answer = () => ({ error: 'type' });
    const conn = await cheetah.connect(HOST, port);
    await assert.rejects(conn.query('1+`a'), {
      name: 'QueryError',
      qError: 'type',
      query: '1+`a',
    });
  });
  it('rejects waiting queries when the connection drops', async function () {
    server.answer = () => {
      setImmediate(() => server.dropClients());
      return null;
    };
    const conn = await cheetah.connect(HOST, port);
    await assert.rejects(conn.query('1+1'), /connection to kdb\+ was closed/);
  });
  it('rejects when the answer is not JSON', async function () {
    server.answer = () => ({ raw: '{"id":"x","result":inf}' });
    const conn = await cheetah.connect(HOST, port);
    await assert.rejects(conn.query('0w'), /not valid JSON/);
  });
  it('rejects after the timeout', async function () {
    server.answer = () => null;
    const conn = await cheetah.connect(HOST, port, { timeout: 20 });
    await assert.rejects(conn.query('1+1'), /No answer from kdb\+ after 20ms/);
  });
  it('checks variable names and values', async function () {
    const conn = await cheetah.connect(HOST, port);
    await conn.createVariable('x', new types.Int(5));
    assert.deepEqual(server.queries, ['x:5i']);
    await assert.rejects(conn.createVariable('x;y', new types.Int(5)));
    await assert.rejects(conn.createVariable('x', 5 as never));
    await assert.rejects(conn.getVariable(5 as never), {
      name: 'ParamTypeError',
    });
  });
});

describeWithQ('Test Connection with q', function () {
  let conn: Connection;
  before(async function () {
    conn = await new Connection().connect(HOST, PORT);
  });
  after(() => conn.close());

  it('creates and reads variables', async function () {
    await conn.createVariable('limit1', new types.Int(5));
    assert.deepEqual(await conn.getVariable('limit1'), { value: 5, type: -6 });
    assert.equal(await conn.variableExists('nothere'), false);
    await assert.rejects(conn.getVariable('nothere'), /does not exist/);
  });
  it('reports errors and keeps working', async function () {
    await assert.rejects(conn.query('1+`a'), { qError: 'type' });
    assert.equal(await conn.query('1+1'), 2);
  });
  it('keeps the precision of floats, and the setting of the process', async function () {
    const before = await conn.query('system"P"');
    assert.equal(await conn.query('0.1+0.2'), 0.1 + 0.2);
    assert.equal(await conn.query('system"P"'), before);
  });
});
