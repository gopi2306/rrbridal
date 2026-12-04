/**
 * Run: npx ts-node -r reflect-metadata src/modules/document-numbers/bill-number-pattern.selftest.ts
 */
import {
  assertBillNumberPattern,
  billNumberMatches,
  formatBillNumber,
} from './bill-number-pattern';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const pattern = '{prefix}{yyyyMMdd}-{store}-{pos}-{seq}';
const value = formatBillNumber(pattern, {
  prefix: '',
  padLength: 4,
  storeId: 'store-001',
  posCounter: '1',
  seq: 7,
  ymd: '20261110',
});
assert(value === '20261110-001-1-0007', value);

assert(
  billNumberMatches(pattern, '', 4, '20261110-001-1-0007'),
  'default pattern should match',
);
assert(!billNumberMatches(pattern, '', 4, 'HOLD-20261110-001-1-0007'), 'other kinds must not match');

const short = '{prefix}{seq}';
assert(formatBillNumber(short, {
  prefix: 'BILL-',
  padLength: 6,
  storeId: 'store-001',
  posCounter: '1',
  seq: 12,
}) === 'BILL-000012', 'prefix seq');
assert(billNumberMatches(short, 'BILL-', 6, 'BILL-000012'), 'short match');

let rejected = false;
try {
  assertBillNumberPattern('{prefix}{yyyyMMdd}');
} catch {
  rejected = true;
}
assert(rejected, 'pattern without {seq} is rejected');

console.log('bill-number-pattern.selftest: ok');
