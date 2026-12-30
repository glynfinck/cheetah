import KdbType from './kdb-type';
import { qString } from '../utils';

export default class Char extends KdbType<string> {
  static readonly size = 1;
  static override readonly charType = 'c';
  static readonly numType = 10;
  static override readonly nullValue = '" "';
  static override readonly kdbName = 'char';

  protected static override _convert(val: string): string {
    return qString(val);
  }
  protected static override _valid(val: unknown): void {
    if (typeof val !== 'string') {
      throw new Error('The `val` parameter must be a string.');
    }
    if (val.length !== 1 || val.charCodeAt(0) > 0x7f) {
      throw new Error(
        'The `val` parameter must be one ASCII character long.'
      );
    }
  }
  /** A q string already is a vector of chars. */
  static override vector(vals: readonly unknown[]): string {
    if (vals.length < 2) {
      return super.vector(vals);
    }
    for (const val of vals) {
      const err = this.valid(val);
      if (err !== null) {
        throw err;
      }
    }
    return qString(vals.map((val) => val ?? ' ').join(''));
  }
  protected static override _hydrate(raw: string): string | null {
    return raw === ' ' ? null : raw;
  }
}
