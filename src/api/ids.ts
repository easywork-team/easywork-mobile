/**
 * Random identifiers for Idempotency-Key headers and clock `deviceEventId`s.
 * They only need to be unique per user, so a non-cryptographic fallback is
 * acceptable where the runtime has no `crypto.getRandomValues`.
 */
/* eslint-disable no-bitwise -- byte arithmetic for RFC 4122 version and variant bits */
let counter = 0;

function randomBytes(length: number): number[] {
  const cryptoApi = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoApi?.getRandomValues) return Array.from(cryptoApi.getRandomValues(new Uint8Array(length)));
  counter = (counter + 1) % 0xffff;
  const seed = Date.now() ^ (counter << 8);
  return Array.from({ length }, (_, index) => (Math.floor(Math.random() * 256) ^ (seed >> (index % 4) * 8)) & 0xff);
}

/** RFC 4122 version-4 UUID string. */
export function randomId(): string {
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
