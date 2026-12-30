import KdbType from './kdb-type';
import { qString } from '../utils';

export default class Symbol extends KdbType<string> {
  static readonly size = '*';
  static override readonly charType = 's';
  static readonly numType = 11;
  static override readonly nullValue = '`';
  static override readonly kdbName = 'symbol';

  protected static override _convert(val: string): string {
    // anything q could read as more than one name has to be cast from a string
    return /^([a-zA-Z][a-zA-Z0-9.]*)?$/.test(val)
      ? `\`${val}`
      : `(\`$${qString(val)})`;
  }
  protected static override _valid(val: unknown): void {
    if (typeof val !== 'string') {
      throw new Error('The `val` parameter must be a string.');
    }
  }
  protected static override _isNullText(raw: string): boolean {
    return raw === '';
  }
}
