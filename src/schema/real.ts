import KdbType from './kdb-type';
import * as utils from '../utils';

export default class Real extends KdbType<number> {
  static readonly size = 4;
  static override readonly charType = 'e';
  static readonly numType = 8;
  static override readonly nullValue = '0Ne';
  static override readonly kdbName = 'real';

  protected static override _text(val: number): string {
    return String(val).replace('+', '');
  }
  protected static override _convert(val: number): string {
    const text = this._text(val);
    return text.includes('e') ? `(\`real$${text})` : `${text}e`;
  }
  protected static override _valid(val: unknown): void {
    utils.validateReal(val, this.name);
  }
  /** Drops the digits that only appear when 4 bytes are widened to 8. */
  protected static override _hydrate(raw: unknown): number {
    return Number(Number(raw).toPrecision(7));
  }
}
