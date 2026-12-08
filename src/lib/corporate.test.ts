import { describe, it, expect } from "vitest";
import { splitCoverage, commissionFor, allocateBatch, exceedsCredit } from "./corporate";
import { isReleaseBlocked } from "./billing";

describe("corporate / HMO", () => {
  it("full cover: patient pays nothing", () => expect(splitCoverage(20000, "Full", 5000)).toEqual({ patient: 0, client: 20000 }));
  it("co-pay: patient pays co-pay, client the rest", () => expect(splitCoverage(20000, "Co-pay", 2000)).toEqual({ patient: 2000, client: 18000 }));
  it("percent commission", () => expect(commissionFor({ commission_type: "percent", commission_value: 10 }, 15000)).toBe(1500));
  it("fixed commission", () => expect(commissionFor({ commission_type: "fixed", commission_value: 1000 }, 15000)).toBe(1000));
  it("batch pays oldest bills first", () => {
    const r = allocateBatch([{ id: "b", created_at: "2026-02-01", balance: 5000 }, { id: "a", created_at: "2026-01-01", balance: 3000 }], 6000);
    expect(r).toEqual({ allocations: [{ id: "a", amount: 3000 }, { id: "b", amount: 3000 }], unallocated: 0 });
  });
  it("credit limit", () => { expect(exceedsCredit(100000, 90000, 20000)).toBe(true); expect(exceedsCredit(0, 1e9, 1)).toBe(false); });
  it("HMO bill releases once co-pay is paid", () => {
    const inv = { total: 20000, amount_paid: 2000, status: "Partial", client_id: "c", copay_amount: 2000 };
    expect(isReleaseBlocked(inv, false)).toBe(false);
    expect(isReleaseBlocked({ ...inv, amount_paid: 0, status: "Unpaid" }, false)).toBe(true);
  });
});
