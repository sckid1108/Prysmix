/**
 * Base64 for file bytes crossing tinyjs's bridge.
 *
 * The bridge carries JSON only (tinyjs v0.78.0: "The result must be JSON too"),
 * so an ArrayBuffer can't cross it. A base64 string is a third larger than the
 * bytes and is one JSON string: no per-byte number to format, parse or box, as a
 * JSON array of numbers needs.
 *
 * `encodeBase64` runs in the backend (txiki.js), `decodeBase64` in the WebView.
 * Both work in either, and in Node for tests.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const PAD = 61; // '='

/** Char code of each 6-bit value. */
const ENCODE = Uint8Array.from(ALPHABET, (c) => c.charCodeAt(0));

/** 6-bit value of each char code below 128, or 255 for a character outside the alphabet. */
const DECODE = new Uint8Array(128).fill(255);
ENCODE.forEach((code, value) => {
  DECODE[code] = value;
});

/** Bytes converted per `String.fromCharCode` call when there's no TextDecoder, under engines' argument limits. */
const CHUNK = 0x8000;

/** ASCII bytes as a string. */
function asciiToString(ascii: Uint8Array): string {
  if (typeof TextDecoder === 'function') return new TextDecoder().decode(ascii);
  let out = '';
  for (let at = 0; at < ascii.length; at += CHUNK) {
    out += String.fromCharCode(...ascii.subarray(at, at + CHUNK));
  }
  return out;
}

/** The bytes as standard, padded base64. */
export function encodeBase64(bytes: Uint8Array): string {
  const out = new Uint8Array(Math.ceil(bytes.length / 3) * 4);
  const whole = bytes.length - (bytes.length % 3);
  let o = 0;
  for (let i = 0; i < whole; i += 3) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number);
    out[o++] = ENCODE[n >>> 18] as number;
    out[o++] = ENCODE[(n >>> 12) & 63] as number;
    out[o++] = ENCODE[(n >>> 6) & 63] as number;
    out[o++] = ENCODE[n & 63] as number;
  }
  const left = bytes.length - whole;
  if (left) {
    const n = ((bytes[whole] as number) << 16) | (left === 2 ? (bytes[whole + 1] as number) << 8 : 0);
    out[o++] = ENCODE[n >>> 18] as number;
    out[o++] = ENCODE[(n >>> 12) & 63] as number;
    out[o++] = left === 2 ? (ENCODE[(n >>> 6) & 63] as number) : PAD;
    out[o] = PAD;
  }
  return asciiToString(out);
}

type FromBase64 = (text: string) => Uint8Array;

/** The engine's own decoder (Uint8Array.fromBase64), where it has one. */
const nativeFromBase64 = (Uint8Array as unknown as { fromBase64?: FromBase64 }).fromBase64;

function sextet(text: string, at: number): number {
  const value = DECODE[text.charCodeAt(at)] ?? 255;
  if (value === 255) throw new SyntaxError(`Not base64: character ${String(at)}.`);
  return value;
}

/**
 * Decodes standard, padded base64, as `encodeBase64` writes it. Throws on anything else.
 * Uses the engine's decoder where it has one; `useNative = false` forces the portable one.
 */
export function decodeBase64(text: string, useNative = true): Uint8Array {
  if (useNative && nativeFromBase64) return nativeFromBase64(text);
  if (text.length % 4) throw new SyntaxError('Not base64: length is not a multiple of 4.');
  const pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - pad);
  const whole = pad ? text.length - 4 : text.length;
  let o = 0;
  for (let i = 0; i < whole; i += 4) {
    const n = (sextet(text, i) << 18) | (sextet(text, i + 1) << 12) | (sextet(text, i + 2) << 6) | sextet(text, i + 3);
    out[o++] = n >>> 16;
    out[o++] = (n >>> 8) & 255;
    out[o++] = n & 255;
  }
  if (pad) {
    const n = (sextet(text, whole) << 18) | (sextet(text, whole + 1) << 12) | (pad === 1 ? sextet(text, whole + 2) << 6 : 0);
    out[o++] = n >>> 16;
    if (pad === 1) out[o] = (n >>> 8) & 255;
  }
  return out;
}
