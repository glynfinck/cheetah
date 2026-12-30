import Temporal, { formatDate } from './temporal';

export default class Month extends Temporal {
  static readonly size = 4;
  static override readonly charType = 'm';
  static readonly numType = 13;
  static override readonly nullValue = '0Nm';
  static override readonly kdbName = 'month';

  protected static override _text(val: Date): string {
    return formatDate(val).slice(0, -3);
  }
  protected static override _convert(val: Date): string {
    return `${this._text(val)}m`;
  }
  protected static override _hydrate(raw: unknown): Date {
    const [y, m] = this._parse(raw, /^(\d{4})[-.](\d\d)/);
    return new Date(y, m - 1, 1);
  }
}
