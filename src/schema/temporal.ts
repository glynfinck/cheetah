import CheetahError from '../error/cheetahError';
import { extendDigits } from '../utils';
import KdbType from './kdb-type';

/** Base for the types that take a JavaScript Date and use its local time. */
export default abstract class Temporal extends KdbType<Date> {
  protected static override _valid(val: unknown): void {
    if (!(val instanceof Date) || Number.isNaN(val.getTime())) {
      throw new Error('The `val` parameter must be a valid Date.');
    }
  }

  protected static _parse(raw: unknown, pattern: RegExp): number[] {
    const match = pattern.exec(String(raw));
    if (!match) {
      throw new CheetahError(
        `Could not read "${raw}" from kdb+ as a \`${this.kdbName}\`.`
      );
    }
    return match.slice(1).map((part) => Number(part ?? 0));
  }
}

export function formatDate(val: Date): string {
  return `${extendDigits(val.getFullYear(), 4)}.${extendDigits(val.getMonth() + 1, 2)}.${extendDigits(val.getDate(), 2)}`;
}

export function formatMinute(val: Date): string {
  return `${extendDigits(val.getHours(), 2)}:${extendDigits(val.getMinutes(), 2)}`;
}

export function formatSecond(val: Date): string {
  return `${formatMinute(val)}:${extendDigits(val.getSeconds(), 2)}`;
}

export function formatTime(val: Date): string {
  return `${formatSecond(val)}.${extendDigits(val.getMilliseconds(), 3)}`;
}

/** Digits after the decimal point to whole milliseconds. */
export function toMilliseconds(fraction: string | undefined): number {
  return Number((fraction ?? '').padEnd(3, '0').slice(0, 3));
}

/** Times of day come back as a Date on 2000-01-01, the kdb+ epoch. */
export function timeOfDay(h: number, m: number, s = 0, ms = 0): Date {
  return new Date(2000, 0, 1, h, m, s, ms);
}
