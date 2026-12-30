import Temporal, { formatTime, timeOfDay, toMilliseconds } from './temporal';

/** Stored in nanoseconds, but a Date only carries milliseconds. */
export default class Timespan extends Temporal {
  static readonly size = 8;
  static override readonly charType = 'n';
  static readonly numType = 16;
  static override readonly nullValue = '0Nn';
  static override readonly kdbName = 'timespan';

  protected static override _text(val: Date): string {
    return `0D${formatTime(val)}000000`;
  }
  protected static override _hydrate(raw: unknown): Date {
    const [days, h, m, s] = this._parse(
      raw,
      /^(?:(\d+)D)?(\d\d):(\d\d):(\d\d)/
    );
    return timeOfDay(
      days * 24 + h,
      m,
      s,
      toMilliseconds(String(raw).split('.')[1])
    );
  }
}
