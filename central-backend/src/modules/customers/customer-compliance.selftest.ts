/**
 * Self-test: customer type / GSTIN / KYC rules (no Nest bootstrap, no Mongo).
 * Run: npx ts-node -r reflect-metadata src/modules/customers/customer-compliance.selftest.ts
 */
import { BadRequestException } from '@nestjs/common';
import {
  deriveCustomerType,
  isMaskedKyc,
  maskKycNumber,
  presentCustomer,
  resolveCompliance,
} from './customer-compliance.util';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function expectBadRequest(fn: () => unknown, msg: string) {
  try {
    fn();
  } catch (err) {
    assert(err instanceof BadRequestException, `${msg}: expected BadRequestException`);
    return;
  }
  throw new Error(`${msg}: expected throw`);
}

const GSTIN = '06AACCG0527D1Z8';

function main() {
  // Registered, validated by the client.
  const reg = resolveCompliance({ customerType: 'registered', gstin: GSTIN.toLowerCase(), gstinValidated: true });
  assert(reg.set.customerType === 'registered', 'registered type');
  assert(reg.set.gstin === GSTIN, 'gstin upper-cased');
  assert(reg.set.gstinValidated === true, 'validated flag kept');
  assert(reg.set.gstinValidatedAt instanceof Date, 'validated timestamp set');

  // Registered but not validated (lookup offline) is allowed; flag stays false.
  const regNoCheck = resolveCompliance({ customerType: 'registered', gstin: GSTIN });
  assert(regNoCheck.set.gstinValidated === false, 'unvalidated registered customer');
  assert(regNoCheck.unset.includes('gstinValidatedAt'), 'no timestamp when unvalidated');

  // Type is derived from GSTIN when omitted (old clients / imports).
  assert(resolveCompliance({ gstin: GSTIN }).set.customerType === 'registered', 'derived registered');
  assert(resolveCompliance({ name: undefined } as never).set.customerType === 'unregistered', 'derived unregistered');
  assert(deriveCustomerType({ gstin: GSTIN }) === 'registered', 'legacy row with gstin');
  assert(deriveCustomerType({}) === 'unregistered', 'legacy row without gstin');

  // Registered needs a well-formed GSTIN.
  expectBadRequest(() => resolveCompliance({ customerType: 'registered' }), 'registered without gstin');
  expectBadRequest(() => resolveCompliance({ customerType: 'registered', gstin: 'BAD' }), 'bad gstin');

  // Unregistered cannot carry a GSTIN and clears an existing one.
  expectBadRequest(() => resolveCompliance({ customerType: 'unregistered', gstin: GSTIN }), 'unregistered + gstin');
  const toUnreg = resolveCompliance(
    { customerType: 'unregistered' },
    { customerType: 'registered', gstin: GSTIN, gstinValidated: true },
  );
  assert(toUnreg.unset.includes('gstin'), 'gstin cleared when switching to unregistered');
  assert(toUnreg.set.gstinValidated === false, 'flag reset when unregistered');

  // Changing the GSTIN without a fresh validation resets the flag.
  const changed = resolveCompliance(
    { gstin: '33AAACC1206D1ZN' },
    { customerType: 'registered', gstin: GSTIN, gstinValidated: true },
  );
  assert(changed.set.gstinValidated === false, 'flag reset on gstin change');
  const changedValidated = resolveCompliance(
    { gstin: '33AAACC1206D1ZN', gstinValidated: true },
    { customerType: 'registered', gstin: GSTIN, gstinValidated: true },
  );
  assert(changedValidated.set.gstinValidated === true, 'flag kept when re-validated');

  // Unchanged GSTIN keeps the stored flag.
  const kept = resolveCompliance({ name: undefined } as never, {
    customerType: 'registered',
    gstin: GSTIN,
    gstinValidated: true,
  });
  assert(kept.set.gstinValidated === true, 'flag kept when gstin untouched');

  // KYC formats.
  const aadhaar = resolveCompliance({ kycType: 'aadhaar', kycNumber: '1234 5678 9012' });
  assert(aadhaar.set.kycNumber === '123456789012', 'aadhaar normalised');
  const pan = resolveCompliance({ kycNumber: 'abcde1234f' });
  assert(pan.set.kycType === 'pan' && pan.set.kycNumber === 'ABCDE1234F', 'pan inferred and upper-cased');
  expectBadRequest(() => resolveCompliance({ kycType: 'aadhaar', kycNumber: '12345' }), 'short aadhaar');
  expectBadRequest(() => resolveCompliance({ kycType: 'pan', kycNumber: '123456789012' }), 'aadhaar as pan');
  expectBadRequest(() => resolveCompliance({ kycNumber: 'nonsense' }), 'unknown kyc');

  // KYC optional: empty clears, masked echo is ignored.
  const cleared = resolveCompliance({ kycType: '', kycNumber: '' }, { kycType: 'pan', kycNumber: 'ABCDE1234F' });
  assert(cleared.unset.includes('kycNumber') && cleared.unset.includes('kycType'), 'kyc cleared');
  const echo = resolveCompliance({ kycType: 'pan', kycNumber: '******234F' }, { kycType: 'pan', kycNumber: 'ABCDE1234F' });
  assert(echo.set.kycNumber === undefined && !echo.unset.includes('kycNumber'), 'masked echo ignored');

  // Masking.
  assert(maskKycNumber('123456789012') === '********9012', 'mask aadhaar');
  assert(maskKycNumber('ABCDE1234F') === '******234F', 'mask pan');
  assert(isMaskedKyc('********9012') && !isMaskedKyc('123456789012'), 'masked detection');
  const listed = presentCustomer({ gstin: GSTIN, kycNumber: '123456789012' }, { maskKyc: true });
  assert(listed.kycNumber === '********9012' && listed.customerType === 'registered', 'list masks kyc');
  const detail = presentCustomer({ kycNumber: '123456789012' }, { maskKyc: false });
  assert(detail.kycNumber === '123456789012' && detail.customerType === 'unregistered', 'detail unmasked');

  console.log('customer-compliance.selftest: ok');
}

main();
