import assert from 'node:assert';
import { cheetah } from '../../src';
import Schema from '../../src/schema';
const types = cheetah.types;


describe("Test Schema static class method '_validateSchemaUpdate'", function () {
  it('Test merge identical type_schema and new_schema_obj objects', function () {
    // choose inputs
    const name = 'Trade';
    const table_name = 'trades';
    const table_size = 0;
    const current_type_scema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };
    const new_schema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };

    // construct input vector
    const inputs: Parameters<typeof Schema._validateSchemaUpdate> = [
      name,
      table_name,
      table_size,
      current_type_scema_obj,
      new_schema_obj,
    ];

    Schema._validateSchemaUpdate(...inputs);
  });
  it('Test merge identical type_schema and new_schema_obj with identical "type" keys but different other keys for each column', function () {
    // choose inputs
    const name = 'Trade';
    const table_name = 'trades';
    const table_size = 0;
    const current_type_scema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };
    const new_schema_obj = {
      symbol: { type: types.Symbol, default: 'APPL' },
      price: { type: types.Real },
    };

    // construct input vector
    const inputs: Parameters<typeof Schema._validateSchemaUpdate> = [
      name,
      table_name,
      table_size,
      current_type_scema_obj,
      new_schema_obj,
    ];

    Schema._validateSchemaUpdate(...inputs);
  });
  it('Test merge identical type_schema and new_schema_obj with identical "type" keys but different other keys for each column', function () {
    // choose inputs
    const name = 'Trade';
    const table_name = 'trades';
    const table_size = 0;
    const current_type_scema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };
    const new_schema_obj = {
      symbol: { type: types.Symbol, default: 'APPL', required: true },
      price: { type: types.Real, required: true },
    };

    // construct input vector
    const inputs: Parameters<typeof Schema._validateSchemaUpdate> = [
      name,
      table_name,
      table_size,
      current_type_scema_obj,
      new_schema_obj,
    ];

    Schema._validateSchemaUpdate(...inputs);
  });
  it('Test merge with a type change in one of the schema parameters for a table that is empty.', function () {
    // choose inputs
    const name = 'Trade';
    const table_name = 'trades';
    const table_size = 0;
    const current_type_scema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };
    const new_schema_obj = {
      symbol: { type: types.Symbol, default: 'APPL', required: true },
      price: { type: types.Float, required: true },
    };

    // construct input vector
    const inputs: Parameters<typeof Schema._validateSchemaUpdate> = [
      name,
      table_name,
      table_size,
      current_type_scema_obj,
      new_schema_obj,
    ];

    Schema._validateSchemaUpdate(...inputs);
  });
  it('Test merge with the addition of a new column for a table that is empty.', function () {
    // choose inputs
    const name = 'Trade';
    const table_name = 'trades';
    const table_size = 0;
    const current_type_scema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };
    const new_schema_obj = {
      symbol: { type: types.Symbol, default: 'APPL', required: true },
      price: { type: types.Float, required: true },
      amount: { type: types.Int, required: true },
    };

    // construct input vector
    const inputs: Parameters<typeof Schema._validateSchemaUpdate> = [
      name,
      table_name,
      table_size,
      current_type_scema_obj,
      new_schema_obj,
    ];

    Schema._validateSchemaUpdate(...inputs);
  });

  it('Test merge with the removal of a column for a table that is empty.', function () {
    // choose inputs
    const name = 'Trade';
    const table_name = 'trades';
    const table_size = 0;
    const current_type_scema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
      amount: { type: types.Int },
    };
    const new_schema_obj = {
      symbol: { type: types.Symbol },
      price: { type: types.Real },
    };

    // construct input vector
    const inputs: Parameters<typeof Schema._validateSchemaUpdate> = [
      name,
      table_name,
      table_size,
      current_type_scema_obj,
      new_schema_obj,
    ];

    Schema._validateSchemaUpdate(...inputs);
  });
  const update = (size: number, current: object, next: object) => () =>
    Schema._validateSchemaUpdate('Trade', 'trades', size, current as {}, next as {});

  it('rejects changing the type of a column when the table has rows', function () {
    assert.throws(
      update(1, { price: { type: types.Real } }, { price: { type: types.Float } }),
      /has a current type of 'Real'/
    );
  });
  it('rejects removing a column when the table has rows', function () {
    assert.throws(
      update(1, { price: { type: types.Real } }, {}),
      /Tried to remove the column "price"/
    );
  });
  it('needs a default for a new required column when the table has rows', function () {
    assert.throws(
      update(1, {}, { size: { type: types.Int, required: true } }),
      /Must provide a default/
    );
    update(1, {}, { size: { type: types.Int, required: true, default: 0 } })();
    update(1, {}, { size: { type: types.Int } })();
  });
});

describe('Test Schema definitions', function () {
  const build = (definition: unknown) => () => new Schema(definition as {});

  it('rejects definitions that are not valid', function () {
    assert.throws(build(5), /must be of type Object/);
    assert.throws(build({ price: 5 }), { name: 'SchemaColumnError' });
    assert.throws(build({ price: {} }), { name: 'SchemaColumnMissingKey' });
    assert.throws(build({ price: { type: Number } }), {
      name: 'SchemaColumnTypeError',
    });
    assert.throws(build({ price: { type: types.Real, min: 0 } }), {
      name: 'SchemaColumnInvalidKeys',
    });
  });
  it('rejects names q cannot use as a column', function () {
    assert.throws(build({ 'a b': { type: types.Int } }), /Invalid column name/);
    assert.throws(build({ select: { type: types.Int } }), /Invalid column name/);
  });
  it('rejects a default that does not fit the type', function () {
    assert.throws(
      build({ size: { type: types.Int, default: 'ten' } }),
      /Invalid default for the column `size`/
    );
  });
});
