/**
 * Bulk GST validation for registered customers whose GSTIN is not yet validated.
 * Pure logic: the lookup is injected, so this runs without Mongo or the GST API.
 */

export type GstValidationOutcome = 'validated' | 'not_active' | 'lookup_failed';

export type GstLookupStatus = {
  status?: string | null;
  isActive?: boolean | null;
};

export type GstValidationSource = {
  _id: unknown;
  customerCode?: string | null | undefined;
  name?: string | null | undefined;
  gstin?: string | null | undefined;
};

export type GstValidationItemResult = {
  customerId: string;
  customerCode?: string;
  name?: string;
  gstin: string;
  outcome: GstValidationOutcome;
  reason: string;
};

export function decideGstValidation(lookup: GstLookupStatus): {
  outcome: GstValidationOutcome;
  reason: string;
} {
  if (lookup.isActive === true) return { outcome: 'validated', reason: 'GSTIN active' };
  const status = (lookup.status ?? '').trim();
  return { outcome: 'not_active', reason: `GSTIN status: ${status || 'unknown'}` };
}

export function describeLookupError(err: unknown): string {
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  return 'GST lookup failed';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Looks up each distinct GSTIN once (customers can share a GSTIN) and reports the outcome per customer.
 * Lookups run one after another with `delayMs` between them to stay under provider rate limits.
 */
export async function runGstValidationBatch(
  sources: GstValidationSource[],
  lookup: (gstin: string) => Promise<GstLookupStatus>,
  opts: { delayMs?: number } = {},
): Promise<GstValidationItemResult[]> {
  const delayMs = opts.delayMs ?? 0;
  const cache = new Map<
    string,
    { decision?: { outcome: GstValidationOutcome; reason: string }; error?: string }
  >();
  const results: GstValidationItemResult[] = [];
  let lookupsMade = 0;

  for (const src of sources) {
    const gstin = (src.gstin ?? '').trim().toUpperCase();
    let entry = cache.get(gstin);
    if (!entry) {
      if (lookupsMade > 0 && delayMs > 0) await sleep(delayMs);
      lookupsMade += 1;
      try {
        entry = { decision: decideGstValidation(await lookup(gstin)) };
      } catch (err) {
        entry = { error: describeLookupError(err) };
      }
      cache.set(gstin, entry);
    }

    results.push({
      customerId: String(src._id),
      ...(src.customerCode ? { customerCode: src.customerCode } : {}),
      ...(src.name ? { name: src.name } : {}),
      gstin,
      outcome: entry.decision?.outcome ?? 'lookup_failed',
      reason: entry.decision?.reason ?? entry.error ?? 'GST lookup failed',
    });
  }

  return results;
}
