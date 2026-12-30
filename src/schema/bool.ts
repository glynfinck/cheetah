import KdbType from './kdb-type';
import KdbTypeCastError from '../error/kdbTypeCastError';

export default class Bool extends KdbType<boolean> {
  static readonly size = 1;
  static override readonly charType = 'b';
  static readonly numType = 1;
  static override readonly nullValue = '0b';
  static override readonly kdbName = 'boolean';
  static override readonly hasNull = false;

  protected static override _text(val: boolean): string {
    return val ? '1' : '0';
  }
  protected static override _convert(val: boolean): string {
    return `${this._text(val)}b`;
  }
  protected static override _valid(val: unknown): void {
    if (typeof val !== 'boolean') {
      throw new KdbTypeCastError(Bool, Boolean);
    }
  }
  protected static override _hydrate(raw: unknown): boolean {
    return typeof raw === 'string' ? raw.startsWith('1') : Boolean(raw);
  }
}
