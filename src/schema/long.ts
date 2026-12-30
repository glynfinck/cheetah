import KdbType from './kdb-type';
import * as utils from '../utils';

/** 64-bit integers come back as BigInt, because Number loses digits above 2^53. */
export default class Long extends KdbType<number | bigint | string, bigint> {
  static readonly size = 8;
  static override readonly charType = 'j';
  static readonly numType = 7;
  static override readonly nullValue = '0Nj';
  static override readonly kdbName = 'long';

  // BigInt() writes out every digit, where String(1e21) would use an exponent
  protected static override _text(val: number | bigint | string): string {
    return BigInt(val).toString();
  }
  protected static override _convert(val: number | bigint | string): string {
    return `${this._text(val)}j`;
  }
  protected static override _valid(val: unknown): void {
    utils.validateInteger(
      val,
      '-9223372036854775806',
      '9223372036854775806',
      this.name
    );
  }
  protected static override _hydrate(raw: any): bigint {
    return BigInt(raw);
  }
}
