import assert from 'node:assert';
import Decimal from 'decimal.js';
import type { KdbTypeClass } from '../src/schema/kdb-type';

function getDecimal(num: number, decimal: number) {
  const base = Math.log10(num);
  // console.log(base);
  const baseFloor = Math.floor(base);
  // console.log(baseFloor);
  // console.log(baseFloor - decimal);
  // console.log(Math.pow(10, baseFloor - decimal));
  return Math.pow(10, baseFloor - decimal);
}

export function addOneToDecimalPlace(num: number, decimal: number) {
  if (decimal < 0 || !Number.isInteger(decimal))
    throw new Error('Parameter `decimal` must be a positive integer.');
  return num + getDecimal(num, decimal);
};

export function subOneToDecimalPlace(num: number, decimal: number) {
  if (decimal < 0 || !Number.isInteger(decimal))
    throw new Error('Parameter `decimal` must be a positive integer.');
  return num - getDecimal(num, decimal);
};

export function testBelowMaxNegative(
  Type: KdbTypeClass,
  max_negative: number | string,
  amount: number
) {
  // get the max_negative minus the amount
  const max_negative_sub_amount =
    typeof max_negative === 'string'
      ? new Decimal(max_negative).sub(amount).toString()
      : max_negative - amount;

  // change the test string based on if the input is a string or not
  let max_negative_sub_amount_str = max_negative_sub_amount.toString();
  max_negative_sub_amount_str =
    typeof max_negative_sub_amount === 'string'
      ? `\'${max_negative_sub_amount_str}\'`
      : max_negative_sub_amount_str;

  // run the test
  it(`isValid(${max_negative_sub_amount_str}) => false`, () => {
    assert.equal(Type.isValid(max_negative_sub_amount), false);
  });
};

export function testAboveMaxPositive(
  Type: KdbTypeClass,
  max_positive: number | string,
  amount: number
) {
  // get the max_positive minus the amount
  const max_positive_add_amount =
    typeof max_positive === 'string'
      ? new Decimal(max_positive).add(amount).toString()
      : max_positive + amount;

  // change the test string based on if the input is a string or not
  let max_positive_add_amount_str = max_positive_add_amount.toString();
  max_positive_add_amount_str =
    typeof max_positive_add_amount === 'string'
      ? `\'${max_positive_add_amount_str}\'`
      : max_positive_add_amount_str;

  // run the test
  it(`isValid(${max_positive_add_amount_str}) => false`, () => {
    assert.equal(Type.isValid(max_positive_add_amount), false);
  });
};

