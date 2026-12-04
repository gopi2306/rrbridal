export const DEFAULT_BILL_NUMBER_PATTERN = '{prefix}{yyyyMMdd}-{store}-{pos}-{seq}';

const KNOWN = new Set(['prefix', 'yyyyMMdd', 'store', 'pos', 'seq']);
const TOKEN = /\{(prefix|yyyyMMdd|store|pos|seq)\}/g;
const ANY_TOKEN = /\{([^}]+)\}/g;

export type BillNumberParts = {
  prefix: string;
  padLength: number;
  storeId: string;
  posCounter: string;
  seq: number;
  /** yyyyMMdd. Defaults to today in local time. */
  ymd?: string;
};

export function assertBillNumberPattern(pattern: string): void {
  const value = pattern.trim();
  if (!value.includes('{seq}')) {
    throw new Error('Bill number pattern must include {seq}');
  }
  for (const match of value.matchAll(ANY_TOKEN)) {
    const name = match[1] ?? '';
    if (!KNOWN.has(name)) {
      throw new Error(`Unknown bill number pattern token {${name}}`);
    }
  }
}

export function storeCodeLast3(storeId: string): string {
  const s = storeId.trim();
  const tail = s.length >= 3 ? s.slice(-3) : s;
  return tail.toUpperCase().padStart(3, '0');
}

function todayYmd(date = new Date()): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

export function formatBillNumber(pattern: string, parts: BillNumberParts): string {
  const template = (pattern.trim() || DEFAULT_BILL_NUMBER_PATTERN);
  assertBillNumberPattern(template);
  const ymd = parts.ymd ?? todayYmd();
  const seq = String(parts.seq).padStart(parts.padLength, '0');
  const pos = parts.posCounter.trim() || '1';
  return template.replace(TOKEN, (_m, token: string) => {
    switch (token) {
      case 'prefix':
        return parts.prefix;
      case 'yyyyMMdd':
        return ymd;
      case 'store':
        return storeCodeLast3(parts.storeId);
      case 'pos':
        return pos;
      case 'seq':
        return seq;
      default:
        return '';
    }
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function billNumberMatches(pattern: string, prefix: string, padLength: number, billNo: string): boolean {
  const template = pattern.trim() || DEFAULT_BILL_NUMBER_PATTERN;
  try {
    assertBillNumberPattern(template);
  } catch {
    return false;
  }
  let source = '';
  let last = 0;
  const re = new RegExp(TOKEN.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(template)) !== null) {
    source += escapeRegExp(template.slice(last, match.index));
    switch (match[1]) {
      case 'prefix':
        source += escapeRegExp(prefix);
        break;
      case 'yyyyMMdd':
        source += '\\d{8}';
        break;
      case 'store':
        source += '[A-Za-z0-9]{3}';
        break;
      case 'pos':
        source += '(?:[1-9]|[1-9]\\d)';
        break;
      case 'seq':
        source += `\\d{${padLength}}`;
        break;
      default:
        return false;
    }
    last = match.index + match[0].length;
  }
  source += escapeRegExp(template.slice(last));
  return new RegExp(`^${source}$`).test(billNo.trim());
}
