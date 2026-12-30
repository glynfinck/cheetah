import KdbType from './kdb-type';
import * as utils from '../utils';

export default class Int extends KdbType<number | bigint | string, number> {
  static readonly size = 4;
  static override readonly charType = 'i';
  static readonly numType = 6;
  static override readonly nullValue = '0Ni';
  static override readonly kdbName = 'int';

  protected static override _convert(val: number | bigint | string): string {
    return `${val}i`;
  }
  protected static override _valid(val: unknown): void {
    utils.validateInteger(val, -2147483646, 2147483646, this.name);
  }
  protected static override _hydrate(raw: unknown): number {
    return Number(raw);
  }
}
