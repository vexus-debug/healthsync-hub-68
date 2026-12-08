export const CLIENT_TYPES = ["HMO", "Partner Clinic", "Hospital", "Corporate Wellness"] as const;

export interface CorporateClient {
  id: string; name: string; client_type: string; contact_person: string | null; phone: string | null; email: string | null;
  credit_limit: number; payment_terms_days: number; active: boolean;
}
export interface ReferringDoctor {
  id: string; name: string; hospital: string | null; phone: string | null; bank_details: string | null;
  commission_type: "percent" | "fixed" | string; commission_value: number; active: boolean;
}

/** Split a bill between patient (co-pay, collected at desk) and the client account. */
export function splitCoverage(total: number, coverage: "Full" | "Co-pay", copay: number) {
  const t = Math.max(Number(total) || 0, 0);
  const patient = coverage === "Full" ? 0 : Math.min(Math.max(Number(copay) || 0, 0), t);
  return { patient, client: t - patient };
}

/** Commission: percent of the bill total, or a fixed amount per bill (never above the total). */
export function commissionFor(doc: Pick<ReferringDoctor, "commission_type" | "commission_value"> | null | undefined, total: number) {
  if (!doc) return 0;
  const v = Math.max(Number(doc.commission_value) || 0, 0);
  const t = Math.max(Number(total) || 0, 0);
  const c = doc.commission_type === "fixed" ? v : (t * v) / 100;
  return Math.round(Math.min(c, t) * 100) / 100;
}

/** Spread a lump-sum payment across open bills, oldest first. Returns per-bill allocations and any unused amount. */
export function allocateBatch(open: { id: string; created_at: string; balance: number }[], amount: number) {
  let left = Math.max(Number(amount) || 0, 0);
  const allocations: { id: string; amount: number }[] = [];
  for (const b of [...open].sort((a, z) => a.created_at.localeCompare(z.created_at))) {
    if (left <= 0) break;
    const a = Math.min(left, Math.max(b.balance, 0));
    if (a > 0) { allocations.push({ id: b.id, amount: a }); left -= a; }
  }
  return { allocations, unallocated: left };
}

/** Credit check: outstanding + new amount must not exceed the limit (0 = no limit). */
export const exceedsCredit = (limit: number, outstanding: number, add: number) => Number(limit) > 0 && Number(outstanding) + Number(add) > Number(limit);
