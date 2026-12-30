import Temporal, { formatDate } from './temporal';

export default class KDate extends Temporal {
  static readonly size = 4;
  static override readonly charType = 'd';
  static readonly numType = 14;
  static override readonly nullValue = '0Nd';
  static override readonly kdbName = 'date';

  /** Takes a Date, or a year, a zero-based month and a day like `new Date()`. */
  constructor(year?: Date | number | null, month?: number, day?: number) {
    super(KDate.toDate(year, month, day));
  }

  private static toDate(
    year?: Date | number | null,
    month?: number,
    day?: number
  ): Date | null {
    if (year === undefined || year === null) {
      return null;
    }
    if (year instanceof Date) {
      return year;
    }
    if (month === undefined || day === undefined) {
      throw new Error(
        `Must provide a year, month, and day for "KDate" constructor`
      );
    }
    if ([year, month, day].some((part) => typeof part !== 'number')) {
      throw new Error(
        `The constructor parameters year, month, and day must be of type Number for class "KDate".`
      );
    }
    return new Date(year, month, day);
  }

  protected static override _text(val: Date): string {
    return formatDate(val);
  }
  protected static override _convert(val: Date): string {
    return `${formatDate(val)}d`;
  }
  protected static override _hydrate(raw: unknown): Date {
    const [y, m, d] = this._parse(raw, /^(\d{4})[-.](\d\d)[-.](\d\d)/);
    return new Date(y, m - 1, d);
  }
}
