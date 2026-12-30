import Temporal, { formatMinute, timeOfDay } from './temporal';

export default class Minute extends Temporal {
  static readonly size = 4;
  static override readonly charType = 'u';
  static readonly numType = 17;
  static override readonly nullValue = '0Nu';
  static override readonly kdbName = 'minute';

  protected static override _text(val: Date): string {
    return formatMinute(val);
  }
  protected static override _hydrate(raw: unknown): Date {
    const [h, m] = this._parse(raw, /^(\d\d):(\d\d)/);
    return timeOfDay(h, m);
  }
}
