import Bool from './schema/bool';
import Byte from './schema/byte';
import Short from './schema/short';
import Int from './schema/int';
import Long from './schema/long';
import Real from './schema/real';
import Float from './schema/float';
import Char from './schema/char';
import Symbol from './schema/symbol';
import Timestamp from './schema/timestamp';
import Month from './schema/month';
import KDate from './schema/kdate';
import DateTime from './schema/datetime';
import Timespan from './schema/timespan';
import Minute from './schema/minute';
import Second from './schema/second';
import Time from './schema/time';
import type { KdbTypeClass } from './schema/kdb-type';

export {
  Bool,
  Byte,
  Short,
  Int,
  Long,
  Real,
  Float,
  Char,
  Symbol,
  Timestamp,
  Month,
  KDate,
  DateTime,
  Timespan,
  Minute,
  Second,
  Time,
};

export const typeDict = {
  Bool,
  Byte,
  Short,
  Int,
  Long,
  Real,
  Float,
  Char,
  Symbol,
  Timestamp,
  Month,
  KDate,
  DateTime,
  Timespan,
  Minute,
  Second,
  Time,
};

export const typeList: KdbTypeClass[] = Object.values(typeDict);

const byNumType = new Map(typeList.map((Type) => [Type.numType, Type]));

export function isKdbType(val: unknown): val is KdbTypeClass {
  return typeList.includes(val as KdbTypeClass);
}

export function convertFromNumType(numType: number): KdbTypeClass {
  if (typeof numType !== 'number' || !Number.isInteger(numType)) {
    throw new Error(
      `The parameter numType must be an integer. The type '${typeof numType}' was given.`
    );
  }

  const Type = byNumType.get(numType);
  if (!Type) {
    throw new Error(`The numType '${numType}' does not exist!`);
  }

  return Type;
}
