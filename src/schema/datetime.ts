import Temporal, { formatDate, formatTime, toMilliseconds } from './temporal';

export default class DateTime extends Temporal {
  static readonly size = 8;
  static override readonly charType = 'z';
  static readonly numType = 15;
  static override readonly nullValue = '0Nz';
  static override readonly kdbName = 'datetime';

  protected static override _text(val: Date): string {
    return `${formatDate(val)}T${formatTime(val)}`;
  }
  protected static override _hydrate(raw: unknown): Date {
    const [y, mo, d, h, m, s] = this._parse(
      raw,
      /^(\d{4})[-.](\d\d)[-.](\d\d)[DT ](\d\d):(\d\d):(\d\d)/
    );
    // the fraction comes after the time, not after a dot in the date
    const fraction = /:\d\d\.(\d+)/.exec(String(raw))?.[1];
    return new Date(y, mo - 1, d, h, m, s, toMilliseconds(fraction));
  }
}
