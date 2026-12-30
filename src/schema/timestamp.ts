import Temporal, { formatDate, formatTime, toMilliseconds } from './temporal';

/** Stored in nanoseconds, but a Date only carries milliseconds. */
export default class Timestamp extends Temporal {
  static readonly size = 8;
  static override readonly charType = 'p';
  static readonly numType = 12;
  static override readonly nullValue = '0Np';
  static override readonly kdbName = 'timestamp';

  protected static override _text(val: Date): string {
    return `${formatDate(val)}D${formatTime(val)}000000`;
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
