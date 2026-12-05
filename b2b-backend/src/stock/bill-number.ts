/**
 * Bill-number formatting that mirrors central-backend
 * (`modules/document-numbers/bill-number-pattern.ts`) so B2B bills look like POS bills and pass
 * the same pattern validation when central reads them.
 */
export const DEFAULT_BILL_NUMBER_PATTERN = '{prefix}{yyyyMMdd}-{store}-{pos}-{seq}';

const TOKEN = /\{(prefix|yyyyMMdd|store|pos|seq)\}/g;

export type BillNumberParts = {
  prefix: string;
  padLength: number;
  storeId: string;
  posCounter: string;
  seq: number;
  /** yyyyMMdd. Defaults to today in local time. */
  ymd?: string;
};

function storeCodeLast3(storeId: string): string {
  const s = storeId.trim();
  const tail = s.length >= 3 ? s.slice(-3) : s;
  return tail.toUpperCase().padStart(3, '0');
}

function todayYmd(date = new Date()): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

export function formatBillNumber(pattern: string, parts: BillNumberParts): string {
  const template = pattern.trim() || DEFAULT_BILL_NUMBER_PATTERN;
  if (!template.includes('{seq}')) throw new Error('Bill number pattern must include {seq}');
  const ymd = parts.ymd ?? todayYmd();
  const seq = String(parts.seq).padStart(parts.padLength, '0');
  const pos = parts.posCounter.trim() || '1';
  return template.replace(TOKEN, (_match, token: string) => {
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
