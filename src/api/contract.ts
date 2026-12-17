import { ApiError, isRecord } from './client';

/** Small runtime checks for response bodies: a contract drift fails loudly instead of rendering garbage. */
export const fail = (): never => { throw new ApiError('contract'); };

export function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : fail();
}

export function str(value: unknown): string {
  return typeof value === 'string' ? value : fail();
}

export function optStr(value: unknown): string | null {
  return value === null || value === undefined ? null : str(value);
}

export function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fail();
}

export function optNum(value: unknown): number | null {
  return value === null || value === undefined ? null : num(value);
}

export function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : fail();
}

export function oneOf<T extends string>(value: unknown, allowed: ReadonlyArray<T>): T {
  return typeof value === 'string' && (allowed as ReadonlyArray<string>).includes(value) ? value as T : fail();
}

export function list<T>(value: unknown, parse: (item: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(parse) : fail();
}

/** `{ items: [...] }`, the collection shape of every list endpoint. */
export function items<T>(value: unknown, parse: (item: unknown) => T): T[] {
  return list(record(value).items, parse);
}

export function day(value: unknown): string {
  const text = str(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : fail();
}

export function clock(value: unknown): string {
  const text = str(value);
  return /^\d{2}:\d{2}$/.test(text) ? text : fail();
}

export function optClock(value: unknown): string | null {
  return value === null || value === undefined ? null : clock(value);
}

export function instant(value: unknown): string {
  const text = str(value);
  return Number.isFinite(Date.parse(text)) ? text : fail();
}

export function optInstant(value: unknown): string | null {
  return value === null || value === undefined ? null : instant(value);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
export function uuid(value: unknown): string {
  return isUuid(value) ? value : fail();
}
