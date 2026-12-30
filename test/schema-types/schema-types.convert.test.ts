import assert from 'node:assert';
import { types } from '../../src';
import type { KdbTypeClass } from '../../src/schema/kdb-type';

// 2021-12-31 is a Friday, and no two parts are equal, so mixing them up shows
const moment = new Date(2021, 11, 31, 13, 5, 59, 7);
const at = (...rest: number[]) => new Date(2000, 0, 1, ...rest);

const cases: [KdbTypeClass, unknown, string, unknown, unknown][] = [
  // type, input, q literal, JSON from q, value read back
  [types.Bool, false, '0b', false, false],
  [types.Byte, 10, '0x0a', '0a', 10],
  [types.Short, 5, '5h', 5, 5],
  [types.Int, -5, '-5i', -5, -5],
  [types.Long, 1e18, '1000000000000000000j', '1000000000000000000', 10n ** 18n],
  [types.Real, 45.99, '45.99e', 45.990001678466797, 45.99],
  [types.Real, 1e-7, '(`real$1e-7)', 1.0000000116860974e-7, 1e-7],
  [types.Float, 45, '45f', 45, 45],
  [types.Float, 0.1 + 0.2, '0.30000000000000004', 0.30000000000000004, 0.1 + 0.2],
  [types.Float, 1e21, '1e21', 1e21, 1e21],
  [types.Char, '"', '"\\""', '"', '"'],
  [types.Symbol, 'BRK.B', '`BRK.B', 'BRK.B', 'BRK.B'],
  [types.Symbol, 'a b', '(`$"a b")', 'a b', 'a b'],
  [types.Symbol, '0N', '(`$"0N")', '0N', '0N'],
  [types.Timestamp, moment, '2021.12.31D13:05:59.007000000', '2021-12-31T13:05:59.007000000', moment],
  [types.Month, moment, '2021.12m', '2021-12', new Date(2021, 11, 1)],
  [types.KDate, moment, '2021.12.31d', '2021-12-31', new Date(2021, 11, 31)],
  [types.DateTime, moment, '2021.12.31T13:05:59.007', '2021-12-31T13:05:59.007', moment],
  [types.Timespan, moment, '0D13:05:59.007000000', '0D13:05:59.007000000', at(13, 5, 59, 7)],
  [types.Minute, moment, '13:05', '13:05', at(13, 5)],
  [types.Second, moment, '13:05:59', '13:05:59', at(13, 5, 59)],
  [types.Time, moment, '13:05:59.007', '13:05:59.007', at(13, 5, 59, 7)],
];

describe('Test converting values to q and back', function () {
  for (const [Type, input, literal, json, output] of cases) {
    it(`${Type.name}: ${literal}`, function () {
      assert.equal(Type.convert(input), literal);
      assert.equal(new Type(input).getValue(), literal);
      assert.deepEqual(Type.hydrate(json), output);
      assert.deepEqual(Type.fromInput(input), output);
    });
  }
  for (const Type of types.typeList) {
    it(`${Type.name}: null`, function () {
      assert.equal(Type.convert(null), Type.nullValue);
      assert.equal(Type.hydrate(null), null);
      assert.equal(types.convertFromNumType(Type.numType), Type);
    });
  }
  it('rejects values that do not fit', function () {
    assert.equal(types.Time.isValid(new Date(NaN)), false);
    assert.equal(types.Float.isValid(Infinity), false);
    assert.equal(types.Long.isValid('1;exit 0'), false);
    assert.equal(types.Char.isValid('ab'), false);
  });
});
