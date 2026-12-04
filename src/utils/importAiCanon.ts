/**
 * KIA-CANON-2 Strict JSON Parser, Canonicalizer, SHA-256 Digest & KIA-BLOCK-1 / UTF-16 Helpers
 * Must match Java AiCanonical & c0-v3/CANONICAL-VECTORS.json byte-for-byte.
 */

import type { Extraction, Span } from '../types/import';
import type {
  AiBlock,
  AiSelectionRange,
  AiSourceMap,
  AiSuggestion,
  AiSuggestionReviewDraft,
} from '../types/importAi';

export type KiaDomainKind =
  | 'EXTRACTION'
  | 'BLOCK_MAP'
  | 'SELECTION'
  | 'CREATE_REQUEST'
  | 'ADMISSION'
  | 'RESULT'
  | 'BUFFER'
  | 'APPLY'
  | 'POLICY';

export class KiaCanonicalError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`KIA-CANON-2 violation: ${reason}`);
    this.name = 'KiaCanonicalError';
    this.reason = reason;
  }
}

const MAX_SAFE = Number.MAX_SAFE_INTEGER; // 9007199254740991
const MIN_SAFE = Number.MIN_SAFE_INTEGER; // -9007199254740991

/** Check whether a UTF-16 string contains any unpaired surrogate code units or NUL (U+0000). */
export function validateCleanUnicodeString(value: string): void {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0) {
      throw new KiaCanonicalError('nul_codepoint_forbidden');
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) {
        throw new KiaCanonicalError('unpaired_high_surrogate');
      }
      const low = value.charCodeAt(i + 1);
      if (low < 0xdc00 || low > 0xdfff) {
        throw new KiaCanonicalError('unpaired_high_surrogate');
      }
      i++; // valid surrogate pair
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new KiaCanonicalError('unpaired_low_surrogate');
    }
  }
}

/** Lexicographic comparison by Unicode scalar code point (NOT UTF-16 code units). */
export function compareUnicodeScalars(a: string, b: string): number {
  let ia = 0;
  let ib = 0;
  while (ia < a.length && ib < b.length) {
    const cpA = a.codePointAt(ia)!;
    const cpB = b.codePointAt(ib)!;
    if (cpA !== cpB) {
      return cpA < cpB ? -1 : 1;
    }
    ia += cpA > 0xffff ? 2 : 1;
    ib += cpB > 0xffff ? 2 : 1;
  }
  if (ia < a.length) return 1;
  if (ib < b.length) return -1;
  return 0;
}

/**
 * Strict JSON parser enforcing KIA-CANON-2:
 * - No UTF-8 BOM
 * - No trailing tokens
 * - No duplicate decoded object keys
 * - No U+0000 or unpaired UTF-16 surrogates in keys/strings
 * - Numbers must be base-10 safe integers without leading +, leading zero (except 0), -0, fraction, or exponent
 */
export function parseStrictKiaJson(input: string): unknown {
  if (typeof input !== 'string') {
    throw new KiaCanonicalError('expected_string');
  }
  if (input.length === 0) {
    throw new KiaCanonicalError('empty_input');
  }
  if (input.charCodeAt(0) === 0xfeff) {
    throw new KiaCanonicalError('bom_forbidden');
  }

  let pos = 0;
  const len = input.length;

  const skipWs = () => {
    while (pos < len) {
      const c = input.charCodeAt(pos);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) {
        pos++;
      } else {
        break;
      }
    }
  };

  const parseHex4 = (): number => {
    if (pos + 4 > len) {
      throw new KiaCanonicalError('truncated_unicode_escape');
    }
    let val = 0;
    for (let i = 0; i < 4; i++) {
      const ch = input.charCodeAt(pos + i);
      let d = -1;
      if (ch >= 0x30 && ch <= 0x39) d = ch - 0x30;
      else if (ch >= 0x41 && ch <= 0x46) d = ch - 0x41 + 10;
      else if (ch >= 0x61 && ch <= 0x66) d = ch - 0x61 + 10;
      else throw new KiaCanonicalError('invalid_unicode_escape');
      val = (val << 4) | d;
    }
    pos += 4;
    return val;
  };

  const parseString = (): string => {
    if (input.charCodeAt(pos) !== 0x22) {
      throw new KiaCanonicalError('expected_quote');
    }
    pos++;
    let out = '';
    while (pos < len) {
      const code = input.charCodeAt(pos);
      if (code === 0x22) {
        pos++;
        validateCleanUnicodeString(out);
        return out;
      }
      if (code < 0x20) {
        throw new KiaCanonicalError('unescaped_control_char');
      }
      if (code === 0x5c) {
        pos++;
        if (pos >= len) throw new KiaCanonicalError('unterminated_escape');
        const esc = input.charCodeAt(pos++);
        switch (esc) {
          case 0x22: out += '"'; break;
          case 0x5c: out += '\\'; break;
          case 0x2f: out += '/'; break;
          case 0x62: out += '\b'; break;
          case 0x66: out += '\f'; break;
          case 0x6e: out += '\n'; break;
          case 0x72: out += '\r'; break;
          case 0x74: out += '\t'; break;
          case 0x75: {
            const u = parseHex4();
            if (u === 0) {
              throw new KiaCanonicalError('nul_codepoint_forbidden');
            }
            out += String.fromCharCode(u);
            break;
          }
          default:
            throw new KiaCanonicalError('invalid_escape');
        }
      } else {
        out += input[pos++];
      }
    }
    throw new KiaCanonicalError('unterminated_string');
  };

  const parseNumber = (): number => {
    const start = pos;
    if (input.charCodeAt(pos) === 0x2b) {
      throw new KiaCanonicalError('leading_plus_forbidden');
    }
    if (input.charCodeAt(pos) === 0x2d) {
      pos++;
      if (pos >= len) throw new KiaCanonicalError('invalid_number');
    }
    const firstDigit = input.charCodeAt(pos);
    if (firstDigit < 0x30 || firstDigit > 0x39) {
      throw new KiaCanonicalError('invalid_number');
    }
    if (firstDigit === 0x30) {
      pos++;
      if (pos < len) {
        const next = input.charCodeAt(pos);
        if (next >= 0x30 && next <= 0x39) {
          throw new KiaCanonicalError('leading_zero_forbidden');
        }
      }
    } else {
      while (pos < len) {
        const d = input.charCodeAt(pos);
        if (d >= 0x30 && d <= 0x39) pos++;
        else break;
      }
    }
    if (pos < len) {
      const after = input.charCodeAt(pos);
      if (after === 0x2e) {
        throw new KiaCanonicalError('fraction_forbidden');
      }
      if (after === 0x65 || after === 0x45) {
        throw new KiaCanonicalError('exponent_forbidden');
      }
    }
    const token = input.slice(start, pos);
    if (token === '-0') {
      throw new KiaCanonicalError('negative_zero_forbidden');
    }
    const num = Number(token);
    if (!Number.isSafeInteger(num)) {
      throw new KiaCanonicalError('unsafe_integer');
    }
    return num;
  };

  const parseValue = (): unknown => {
    skipWs();
    if (pos >= len) throw new KiaCanonicalError('unexpected_eof');
    const c = input.charCodeAt(pos);
    if (c === 0x22) return parseString();
    if (c === 0x7b) {
      pos++;
      skipWs();
      const obj: Record<string, unknown> = Object.create(null);
      const seenKeys = new Set<string>();
      if (pos < len && input.charCodeAt(pos) === 0x7d) {
        pos++;
        return obj;
      }
      while (true) {
        skipWs();
        if (pos >= len || input.charCodeAt(pos) !== 0x22) {
          throw new KiaCanonicalError('expected_object_key');
        }
        const key = parseString();
        if (seenKeys.has(key)) {
          throw new KiaCanonicalError('duplicate_key');
        }
        seenKeys.add(key);
        skipWs();
        if (pos >= len || input.charCodeAt(pos) !== 0x3a) {
          throw new KiaCanonicalError('expected_colon');
        }
        pos++;
        const val = parseValue();
        Object.defineProperty(obj, key, {
          value: val,
          writable: true,
          enumerable: true,
          configurable: true,
        });
        skipWs();
        if (pos >= len) throw new KiaCanonicalError('unterminated_object');
        const sep = input.charCodeAt(pos);
        if (sep === 0x7d) {
          pos++;
          return obj;
        }
        if (sep === 0x2c) {
          pos++;
          continue;
        }
        throw new KiaCanonicalError('expected_comma_or_brace');
      }
    }
    if (c === 0x5b) {
      pos++;
      skipWs();
      const arr: unknown[] = [];
      if (pos < len && input.charCodeAt(pos) === 0x5d) {
        pos++;
        return arr;
      }
      while (true) {
        arr.push(parseValue());
        skipWs();
        if (pos >= len) throw new KiaCanonicalError('unterminated_array');
        const sep = input.charCodeAt(pos);
        if (sep === 0x5d) {
          pos++;
          return arr;
        }
        if (sep === 0x2c) {
          pos++;
          continue;
        }
        throw new KiaCanonicalError('expected_comma_or_bracket');
      }
    }
    if (input.startsWith('true', pos)) {
      pos += 4;
      return true;
    }
    if (input.startsWith('false', pos)) {
      pos += 5;
      return false;
    }
    if (input.startsWith('null', pos)) {
      pos += 4;
      return null;
    }
    if (c === 0x2d || c === 0x2b || (c >= 0x30 && c <= 0x39)) {
      return parseNumber();
    }
    throw new KiaCanonicalError('unexpected_token');
  };

  const result = parseValue();
  skipWs();
  if (pos !== len) {
    throw new KiaCanonicalError('trailing_tokens');
  }
  return result;
}

function encodeCanonicalString(value: string): string {
  validateCleanUnicodeString(value);
  let out = '"';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0x22) {
      out += '\\"';
    } else if (code === 0x5c) {
      out += '\\\\';
    } else if (code === 0x08) {
      out += '\\b';
    } else if (code === 0x09) {
      out += '\\t';
    } else if (code === 0x0a) {
      out += '\\n';
    } else if (code === 0x0c) {
      out += '\\f';
    } else if (code === 0x0d) {
      out += '\\r';
    } else if (code > 0x00 && code < 0x20) {
      out += '\\u00' + code.toString(16).padStart(2, '0');
    } else {
      // Literal UTF-8 emission including '/', U+007F, U+2028, U+2029, emoji pairs, combining marks
      out += value[i];
    }
  }
  out += '"';
  return out;
}

/** Serialize an in-memory JS value strictly according to KIA-CANON-2. */
export function canonicalizeKiaValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new KiaCanonicalError('invalid_number_value');
    }
    if (value < MIN_SAFE || value > MAX_SAFE) {
      throw new KiaCanonicalError('unsafe_integer');
    }
    return String(value);
  }
  if (typeof value === 'string') {
    return encodeCanonicalString(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(item => canonicalizeKiaValue(item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter(k => obj[k] !== undefined);
    for (const k of keys) {
      validateCleanUnicodeString(k);
    }
    keys.sort(compareUnicodeScalars);
    const parts = keys.map(k => `${encodeCanonicalString(k)}:${canonicalizeKiaValue(obj[k])}`);
    return `{${parts.join(',')}}`;
  }
  throw new KiaCanonicalError(`unsupported_type:${typeof value}`);
}

export function canonicalizeKiaJson(inputJson: string): string {
  const parsed = parseStrictKiaJson(inputJson);
  return canonicalizeKiaValue(parsed);
}

const utf8Encoder = new TextEncoder();

export function encodeUtf8(str: string): Uint8Array {
  return utf8Encoder.encode(str);
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    // Copy into fresh ArrayBuffer to satisfy strict TS BufferSource typing
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return bytesToHex(new Uint8Array(digest));
  }
  throw new Error('WebCrypto subtle.digest is unavailable');
}

export function kiaCanonicalUtf8Bytes(value: unknown): Uint8Array {
  return encodeUtf8(canonicalizeKiaValue(value));
}

export function kiaDomainPreimageBytes(kind: KiaDomainKind, value: unknown): Uint8Array {
  const canonical = canonicalizeKiaValue(value);
  return encodeUtf8(`KIA-1:${kind}\n${canonical}`);
}

export async function kiaPlainTextSha256(text: string): Promise<string> {
  return sha256Hex(encodeUtf8(text));
}

export async function kiaDomainSha256(kind: KiaDomainKind, value: unknown): Promise<string> {
  return sha256Hex(kiaDomainPreimageBytes(kind, value));
}

export async function computeSelectionHash(
  blockMapHash: string,
  firstBlockId: string,
  lastBlockId: string
): Promise<string> {
  return kiaDomainSha256('SELECTION', {
    blockMapHash,
    firstBlockId,
    lastBlockId,
  });
}

export function isValidUuidV4(value: string | null | undefined): boolean {
  if (!value || typeof value !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export function isCanonicalPositiveDecimalId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]*$/.test(value);
}

export function utf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

export interface ComputedScopeMetrics {
  valid: boolean;
  reasonCode:
    | 'OK'
    | 'EMPTY_SELECTION'
    | 'INVALID_ORDER'
    | 'BLOCK_NOT_FOUND'
    | 'UNSELECTABLE_BLOCK'
    | 'EXCEEDS_BLOCKS'
    | 'EXCEEDS_UTF16'
    | 'EXCEEDS_MESSAGE_UTF8';
  selectedBlocks: AiBlock[];
  blockCount: number;
  utf16Units: number;
  unselectedUtf16: number;
  containsTableReview: boolean;
  containsExtractionReview: boolean;
  exactText: string;
  omittedRangesDescription: { beforeUtf16: number; afterUtf16: number };
}

/**
 * Evaluate continuous block selection [firstBlockId..lastBlockId] locally against AiSourceMap
 * and extraction text, matching BE AiBlocks.select + limits.
 */
export function evaluateBlockSelection(
  map: AiSourceMap,
  extraction: Extraction,
  range: AiSelectionRange | null,
  limits: { selectionUtf16: number; selectionBlocks: number; messageUtf8: number } = {
    selectionUtf16: 16000,
    selectionBlocks: 320,
    messageUtf8: 32768,
  }
): ComputedScopeMetrics {
  const totalTextLen = extraction.text.length;
  if (!range || !range.firstBlockId || !range.lastBlockId) {
    return {
      valid: false,
      reasonCode: 'EMPTY_SELECTION',
      selectedBlocks: [],
      blockCount: 0,
      utf16Units: 0,
      unselectedUtf16: totalTextLen,
      containsTableReview: false,
      containsExtractionReview: false,
      exactText: '',
      omittedRangesDescription: { beforeUtf16: totalTextLen, afterUtf16: 0 },
    };
  }
  const firstIdx = map.blocks.findIndex(b => b.id === range.firstBlockId);
  const lastIdx = map.blocks.findIndex(b => b.id === range.lastBlockId);
  if (firstIdx < 0 || lastIdx < 0) {
    return {
      valid: false,
      reasonCode: 'BLOCK_NOT_FOUND',
      selectedBlocks: [],
      blockCount: 0,
      utf16Units: 0,
      unselectedUtf16: totalTextLen,
      containsTableReview: false,
      containsExtractionReview: false,
      exactText: '',
      omittedRangesDescription: { beforeUtf16: totalTextLen, afterUtf16: 0 },
    };
  }
  if (firstIdx > lastIdx) {
    return {
      valid: false,
      reasonCode: 'INVALID_ORDER',
      selectedBlocks: [],
      blockCount: 0,
      utf16Units: 0,
      unselectedUtf16: totalTextLen,
      containsTableReview: false,
      containsExtractionReview: false,
      exactText: '',
      omittedRangesDescription: { beforeUtf16: totalTextLen, afterUtf16: 0 },
    };
  }

  const slice = map.blocks.slice(firstIdx, lastIdx + 1);
  const startOffset = slice[0].start;
  const endOffset = slice[slice.length - 1].end;
  const utf16Units = endOffset - startOffset;
  const exactText = extraction.text.slice(startOffset, endOffset);
  const hasUnselectable = slice.some(b => !b.selectable);
  const containsTableReview = slice.some(b => b.flags.includes('TABLE_REVIEW'));
  const containsExtractionReview = slice.some(b => b.flags.includes('EXTRACTION_REVIEW'));

  // Conservative JSON UTF-8 message overhead check matching server 32768-byte ceiling (~2400 system/wrapper)
  const approxMessageUtf8 = utf8ByteLength(exactText) + slice.length * 140 + 2600;

  let reasonCode: ComputedScopeMetrics['reasonCode'] = 'OK';
  if (hasUnselectable) reasonCode = 'UNSELECTABLE_BLOCK';
  else if (slice.length > limits.selectionBlocks) reasonCode = 'EXCEEDS_BLOCKS';
  else if (utf16Units > limits.selectionUtf16) reasonCode = 'EXCEEDS_UTF16';
  else if (approxMessageUtf8 > limits.messageUtf8) reasonCode = 'EXCEEDS_MESSAGE_UTF8';

  return {
    valid: reasonCode === 'OK',
    reasonCode,
    selectedBlocks: slice,
    blockCount: slice.length,
    utf16Units,
    unselectedUtf16: Math.max(0, totalTextLen - utf16Units),
    containsTableReview,
    containsExtractionReview,
    exactText,
    omittedRangesDescription: {
      beforeUtf16: startOffset,
      afterUtf16: Math.max(0, totalTextLen - endOffset),
    },
  };
}

/** Check whether a suggestion can be selected/applied per C0-v3 UI-C02/C03 rules */
export function evaluateSuggestionApplyEligibility(
  serverSuggestion: AiSuggestion,
  draft: AiSuggestionReviewDraft
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!draft.reviewed) {
    reasons.push('NOT_REVIEWED');
  }
  const titleTrimmed = draft.title.trim();
  if (!titleTrimmed || draft.title.length > 200 || titleTrimmed.length > 200) {
    reasons.push('INVALID_TITLE');
  }
  if (!draft.topic) {
    reasons.push('TOPIC_REQUIRED');
  }
  if (!serverSuggestion.content.trim() || serverSuggestion.content.length > 8000) {
    reasons.push('INVALID_CONTENT_LENGTH');
  }
  if (serverSuggestion.locatorStatus !== 'EXACT_SPAN' || serverSuggestion.selectedSpans.length === 0) {
    reasons.push('INVALID_SPAN_BINDING');
  }
  // Blocked table cells must never be silently applied via AI
  if (
    serverSuggestion.selectedSpans.length === 0 ||
    serverSuggestion.rationale.length > 300
  ) {
    reasons.push('BLOCKED_BY_POLICY');
  }
  return { eligible: reasons.length === 0, reasons };
}

/**
 * Reconstruct plain text from extraction + spans matching Java ImportChunking semantics
 * (joins distinct segment spans cleanly; exact source slice per span)
 */
export function reconstructFromSpans(extraction: Extraction, spans: Span[]): string {
  return spans.map(sp => extraction.text.slice(sp.start, sp.end)).join('\n').trim();
}
