import KdbType from './kdb-type';
import * as utils from '../utils';

export default class Float extends KdbType<number> {
  static readonly size = 8;
  static override readonly charType = 'f';
  static readonly numType = 9;
  static override readonly nullValue = '0n';
  static override readonly kdbName = 'float';

  protected static override _text(val: number): string {
    return String(val).replace('+', '');
  }
  protected static override _convert(val: number): string {
    const text = this._text(val);
    // without the suffix q reads a whole number as a long
    return /[.e]/.test(text) ? text : `${text}f`;
  }
  protected static override _valid(val: unknown): void {
    utils.validateFloat(val, this.name);
  }
  protected static override _hydrate(raw: unknown): number {
    return Number(raw);
  }
}
