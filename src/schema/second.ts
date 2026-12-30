import Temporal, { formatSecond, timeOfDay } from './temporal';

export default class Second extends Temporal {
  static readonly size = 4;
  static override readonly charType = 'v';
  static readonly numType = 18;
  static override readonly nullValue = '0Nv';
  static override readonly kdbName = 'second';

  protected static override _text(val: Date): string {
    return formatSecond(val);
  }
  protected static override _hydrate(raw: unknown): Date {
    const [h, m, s] = this._parse(raw, /^(\d\d):(\d\d):(\d\d)/);
    return timeOfDay(h, m, s);
  }
}
