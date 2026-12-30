import KdbType from './kdb-type';
import * as utils from '../utils';

export default class Short extends KdbType<number | bigint | string, number> {
  static readonly size = 2;
  static override readonly charType = 'h';
  static readonly numType = 5;
  static override readonly nullValue = '0Nh';
  static override readonly kdbName = 'short';

  protected static override _convert(val: number | bigint | string): string {
    return `${val}h`;
  }
  protected static override _valid(val: unknown): void {
    utils.validateInteger(val, -32767, 32767, this.name);
  }
  protected static override _hydrate(raw: unknown): number {
    return Number(raw);
  }
}
