/**
 * Self-test: bulk GST validation decisions (no Nest / Mongo / GST API).
 * Run: npx ts-node -r reflect-metadata src/modules/customers/customer-gst-validation.selftest.ts
 */
import {
  decideGstValidation,
  GstLookupStatus,
  runGstValidationBatch,
} from './customer-gst-validation.util';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  // Decision rules
  assert(decideGstValidation({ isActive: true, status: 'Active' }).outcome === 'validated', 'active validates');
  assert(
    decideGstValidation({ isActive: false, status: 'Cancelled' }).outcome === 'not_active',
    'cancelled is not validated',
  );
  assert(
    decideGstValidation({ isActive: false, status: 'Cancelled' }).reason === 'GSTIN status: Cancelled',
    'reason carries status',
  );

  const lookups: Record<string, GstLookupStatus | Error> = {
    '06AACCG0527D1Z8': { isActive: true, status: 'Active' },
    '29AAACI1681G1Z0': { isActive: false, status: 'Suspended' },
    '33AAAAA0000A1Z5': new Error('GSTIN not found'),
  };
  const calls: string[] = [];
  const lookup = async (gstin: string): Promise<GstLookupStatus> => {
    calls.push(gstin);
    const v = lookups[gstin];
    if (!v) throw new Error('unexpected gstin');
    if (v instanceof Error) throw v;
    return v;
  };

  const results = await runGstValidationBatch(
    [
      { _id: 'c1', customerCode: 'CUST-1', name: 'Alpha', gstin: '06AACCG0527D1Z8' },
      { _id: 'c2', customerCode: 'CUST-2', name: 'Beta', gstin: '29aaacI1681g1z0' },
      { _id: 'c3', customerCode: 'CUST-3', name: 'Gamma', gstin: '33AAAAA0000A1Z5' },
      // Same GSTIN as c1: must reuse the lookup, not call again.
      { _id: 'c4', customerCode: 'CUST-4', name: 'Delta', gstin: '06AACCG0527D1Z8' },
    ],
    lookup,
  );

  assert(calls.length === 3, `lookups made=${calls.length} (one per distinct GSTIN)`);
  assert(results.length === 4, `results=${results.length}`);

  const byId = new Map(results.map((r) => [r.customerId, r]));
  assert(byId.get('c1')?.outcome === 'validated', 'c1 validated');
  assert(byId.get('c1')?.customerCode === 'CUST-1', 'customerCode carried');
  assert(byId.get('c2')?.outcome === 'not_active', 'c2 suspended stays not validated');
  assert(byId.get('c2')?.gstin === '29AAACI1681G1Z0', 'gstin normalised to uppercase');
  assert(byId.get('c3')?.outcome === 'lookup_failed', 'c3 lookup failure');
  assert(byId.get('c3')?.reason === 'GSTIN not found', 'c3 reason is provider message');
  assert(byId.get('c4')?.outcome === 'validated', 'c4 shares validated GSTIN');

  // Empty GSTIN and a thrown non-Error both fall back to a generic reason.
  const edge = await runGstValidationBatch(
    [{ _id: 'c5', gstin: '' }],
    async () => {
      throw 'boom';
    },
  );
  assert(edge[0]?.outcome === 'lookup_failed', 'non-Error throw is lookup_failed');
  assert(edge[0]?.reason === 'GST lookup failed', 'generic reason for non-Error');

  console.log('customer-gst-validation.selftest: ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
