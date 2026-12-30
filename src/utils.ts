import Decimal from 'decimal.js';

export function isSameType(A: unknown, B: unknown): boolean {
  return A === B;
}

export function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

export function extendDigits(num: number | string, digits: number): string {
  if (typeof num !== 'number' && typeof num !== 'string') {
    throw new Error('Parameter `num` must be a string or number');
  }
  return num.toString().padStart(digits, '0');
}

export function validateInteger(
  val: unknown,
  min: number | string,
  max: number | string,
  className: string
): void {
  const notInteger = `Could not convert to the type \`${className}\`. The \`val\` parameter must be an integer value in the form of a javascript Number, BigInt or String.`;

  if (
    typeof val !== 'number' &&
    typeof val !== 'string' &&
    typeof val !== 'bigint'
  ) {
    throw new Error(notInteger);
  }
  // only plain digits: the value is written into a q expression
  if (typeof val === 'string' && !/^-?\d+$/.test(val)) {
    throw new Error(notInteger);
  }

  const decimal = new Decimal(val.toString());
  if (!decimal.isInteger()) {
    throw new Error(notInteger);
  }
  if (decimal.lt(min) || decimal.gt(max)) {
    throw new Error(
      `Could not convert to the type \`${className}\`. The \`val\` parameter must be an integer value between ${min} and ${max} (inclusive).`
    );
  }
}

export function validateFloat(val: unknown, className: string): void {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(
      `Could not convert to the type \`${className}\`. The \`val\` parameter must be a finite number value.`
    );
  }
}

/** Reals are 4 bytes wide, so they hold 7 significant digits at most. */
export function validateReal(val: unknown, className: string): void {
  validateFloat(val, className);
  const num = val as number;

  if (new Decimal(num).precision() > 7) {
    throw new Error(
      `Could not convert to the type \`${className}\`. The \`val\` parameter must be a floating point value with 7-digits of precision (6 digits after the decimal point).`
    );
  }

  const min = 1.175495e-38;
  const max = 3.402823e38;
  if (num !== 0 && (Math.abs(num) < min || Math.abs(num) > max)) {
    throw new Error(
      `Could not convert to the type \`${className}\`. The \`val\` parameter must be a floating point value equal to 0 or between -${max} and -${min} (inclusive) or ${min} and ${max} (inclusive).`
    );
  }
}

export function difference<T>(setA: Iterable<T>, setB: Iterable<T>): Set<T> {
  const result = new Set(setA);
  for (const elem of setB) {
    result.delete(elem);
  }
  return result;
}

export function union<T>(setA: Iterable<T>, setB: Iterable<T>): Set<T> {
  return new Set([...setA, ...setB]);
}

export function stringListToString(list: Iterable<string>): string {
  return `[ "${[...list].join('", "')}" ]`;
}

export function isValidVariableName(var_name: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9]*$/.test(var_name);
}

/**
 * q keywords, plus the virtual column `i`. A column with one of these names
 * cannot be used safely inside a q-sql expression.
 */
const RESERVED = new Set(
  (
    'i abs acos aj aj0 ajf ajf0 all and any asc asin asof atan attr avg avgs bin binr by ceiling cols cor cos ' +
    'count cov cross csv cut deltas delete desc dev differ distinct div do dsave each ej ema enlist eval ' +
    'except exec exit exp fby fills first fkeys flip floor from get getenv group gtime hclose hcount hdel ' +
    'hopen hsym iasc idesc if ij ijf in insert inter inv key keys last like lj ljf load log lower lsq ltime ' +
    'ltrim mavg max maxs mcount md5 mdev med meta min mins mmax mmin mmu mod msum neg next not null or over ' +
    'parse peach pj prd prds prev prior rand rank ratios raze read0 read1 reciprocal reval reverse rload ' +
    'rotate rsave rtrim save scan scov sdev select set setenv show signum sin sqrt ss ssr string sublist sum ' +
    'sums sv svar system tables tan til trim type uj ujf ungroup union update upper upsert value var view ' +
    'views vs wavg where while within wj wj1 wsum xasc xbar xcol xcols xdesc xexp xgroup xkey xlog xprev xrank'
  ).split(' ')
);

export function isReservedName(name: string): boolean {
  return RESERVED.has(name);
}

/** Quotes a JavaScript string as a q string literal. */
export function qString(val: string): string {
  const escaped = val.replace(/[\\"\x00-\x1f]/g, (c) => {
    if (c === '\\' || c === '"') return `\\${c}`;
    return `\\${c.charCodeAt(0).toString(8).padStart(3, '0')}`;
  });
  return `"${escaped}"`;
}

/** A list of q symbols built from names that are already known to be valid. */
export function symbolList(names: readonly string[]): string {
  const list = names.map((name) => `\`${name}`).join('');
  return names.length === 1 ? `(enlist ${list})` : list;
}
