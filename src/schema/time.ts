import Temporal, { formatTime, timeOfDay, toMilliseconds } from './temporal';

export default class Time extends Temporal {
  static readonly size = 4;
  static override readonly charType = 't';
  static readonly numType = 19;
  static override readonly nullValue = '0Nt';
  static override readonly kdbName = 'time';

  protected static override _text(val: Date): string {
    return formatTime(val);
  }
  protected static override _hydrate(raw: unknown): Date {
    const [h, m, s] = this._parse(raw, /^(\d\d):(\d\d):(\d\d)/);
    return timeOfDay(h, m, s, toMilliseconds(String(raw).split('.')[1]));
  }
}
