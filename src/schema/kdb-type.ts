import CheetahError from '../error/cheetahError';
import { qString } from '../utils';

/**
 * The static side of a schema type, such as `types.Int`.
 *
 * `In` is what JavaScript code may pass for a value and `Out` is what comes
 * back from a query.
 */
export interface KdbTypeClass<In = any, Out = any> {
  new (...args: any[]): KdbType<In, Out>;
  readonly name: string;
  readonly size: number | '*';
  readonly charType: string;
  readonly numType: number;
  readonly nullValue: string;
  readonly kdbName: string;
  /** false for types without a null in kdb+ (boolean and byte) */
  readonly hasNull: boolean;
  valid(val: unknown): Error | null;
  isValid(val: unknown): boolean;
  /** JavaScript value to a q literal */
  convert(val: unknown): string;
  /** JavaScript values to a q vector */
  vector(vals: readonly unknown[]): string;
  /** JSON value from the server to a JavaScript value */
  hydrate(raw: unknown): Out | null;
  /** The value a query returns after `val` was stored */
  fromInput(val: unknown): Out | null;
}

export type InputOf<T extends KdbTypeClass> =
  InstanceType<T> extends KdbType<infer In, any> ? In : never;
export type OutputOf<T extends KdbTypeClass> =
  InstanceType<T> extends KdbType<any, infer Out> ? Out : never;

const SEPARATOR = '\x01';

export default abstract class KdbType<In = unknown, Out = In> {
  static readonly nullValue: string;
  static readonly charType: string;
  static readonly kdbName: string;
  static readonly hasNull: boolean = true;

  /** Type-level only, never set. */
  declare readonly _in: In;
  declare readonly _out: Out;

  readonly value: string;

  constructor(val: In | null = null) {
    this.value = (this.constructor as unknown as KdbTypeClass).convert(val);
  }

  toString(): string {
    return this.value;
  }

  getValue(): string {
    return this.value;
  }

  /** Throws when `val` cannot be stored as this type. */
  protected static _valid(_val: any): void {}

  /** Writes a valid, non-null value as a q literal. */
  protected static _convert(val: any): string {
    return this._text(val);
  }

  /** Writes a valid, non-null value as text that q can parse with Tok (`"J"$"42"`). */
  protected static _text(val: any): string {
    return String(val);
  }

  protected static _hydrate(raw: any): unknown {
    return raw;
  }

  static valid(val: unknown): Error | null {
    try {
      if (val !== null) {
        this._valid(val);
      }
      return null;
    } catch (err) {
      return err as Error;
    }
  }

  static isValid(val: unknown): boolean {
    return this.valid(val) === null;
  }

  static convert(val: unknown): string {
    const err = this.valid(val);
    if (err !== null) {
      throw err;
    }
    return val === null ? this.nullValue : this._convert(val);
  }

  static vector(vals: readonly unknown[]): string {
    if (vals.length === 0) {
      return `(\`${this.kdbName}$())`;
    }
    if (vals.length === 1) {
      return `(enlist ${this.convert(vals[0])})`;
    }
    // One string constant per vector, so that long lists stay clear of q's
    // limit on the number of constants in an expression.
    const texts = vals.map((val) => {
      const err = this.valid(val);
      if (err !== null) {
        throw err;
      }
      return val === null ? '' : this._text(val);
    });
    if (texts.some((text) => text.includes(SEPARATOR))) {
      throw new CheetahError('Values must not contain the character \\x01.');
    }
    const tok = this.charType.toUpperCase();
    return `("${tok}"$"\\001" vs ${qString(texts.join(SEPARATOR))})`;
  }

  static hydrate(raw: unknown): any {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string' && this._isNullText(raw)) return null;
    return this._hydrate(raw);
  }

  protected static _isNullText(raw: string): boolean {
    return /^(0N[a-z]?)?$/.test(raw);
  }

  static fromInput(val: unknown): any {
    if (val === null) {
      return this.hasNull ? null : this._hydrate(this.nullValue);
    }
    return this.hydrate(this._text(val));
  }
}
