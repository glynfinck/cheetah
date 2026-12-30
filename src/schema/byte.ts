import KdbType from './kdb-type';
import * as utils from '../utils';

export default class Byte extends KdbType<number | bigint | string, number> {
  static readonly size = 1;
  static override readonly charType = 'x';
  static readonly numType = 4;
  static override readonly nullValue = '0x00';
  static override readonly kdbName = 'byte';
  static override readonly hasNull = false;

  protected static override _text(val: number | bigint | string): string {
    return utils.extendDigits(Number(val).toString(16), 2);
  }
  protected static override _convert(val: number | bigint | string): string {
    return `0x${this._text(val)}`;
  }
  protected static override _valid(val: unknown): void {
    utils.validateInteger(val, 0, 255, this.name);
  }
  protected static override _hydrate(raw: unknown): number {
    return typeof raw === 'string'
      ? parseInt(raw.replace(/^0x/, ''), 16)
      : Number(raw);
  }
}
