export const DEPARTMENTS = ["Haematology", "Chemical Pathology", "Microbiology", "Urinalysis", "Serology", "Imaging & Scans", "Pharmacy", "Shop", "Consultation", "Other"] as const;
export const PAYMENT_METHODS = ["Cash", "POS", "Transfer", "HMO"] as const;
export const EXPENSE_CATEGORIES = [
  "Direct Lab Consumables", "Equipment & Maintenance", "Utilities & Facility", "Staff & Logistics", "Other",
] as const;
export const EXPENSE_CATEGORY_HINTS: Record<string, string> = {
  "Direct Lab Consumables": "Reagents, vacutainer tubes, rapid test strips",
  "Equipment & Maintenance": "Analyzer repairs, calibration runs",
  "Utilities & Facility": "Generator fuel, electricity, biohazard waste disposal",
  "Staff & Logistics": "Locum fees, specimen couriers, office items",
  "Other": "Anything else",
};
/** Categories counted as direct cost of tests (COGS) in the P&L ("Reagents & Consumables" kept for older entries). */
export const COGS_CATEGORIES = ["Direct Lab Consumables", "Reagents & Consumables"];

/** Day-end till: expected cash in drawer = cash taken − cash expenses paid out. Variance > 0 is overage, < 0 shortage. */
export function tillVariance(cashCollected: number, cashExpenses: number, counted: number) {
  const expected = Number(cashCollected || 0) - Number(cashExpenses || 0);
  const variance = Number(counted || 0) - expected;
  return { expected, variance, status: variance === 0 ? "Balanced" : variance > 0 ? "Overage" : "Shortage" } as const;
}

export interface Invoice {
  id: string; invoice_number: string; patient_name: string; patient_phone: string | null;
  source: string; reference: string | null; subtotal: number; discount: number; total: number;
  amount_paid: number; status: string; notes: string | null; created_at: string;
  client_id?: string | null; coverage_type?: string | null; copay_amount?: number; enrollee_id?: string | null;
  authorization_code?: string | null; referring_doctor_id?: string | null; commission_amount?: number;
  invoice_items?: InvoiceItem[]; payments?: Payment[];
}
export interface InvoiceItem { id?: string; description: string; department: string; quantity: number; unit_price: number }
export interface Payment { id: string; invoice_id: string; amount: number; method: string; reference: string | null; created_at: string; batch_id?: string | null }
export interface Expense { id: string; expense_number: string; category: string; vendor: string | null; description: string | null; amount: number; method: string; expense_date: string; receipt_url?: string | null }

export const naira = (n: number) => "₦" + Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function invoiceTotals(items: Pick<InvoiceItem, "quantity" | "unit_price">[], discount: number) {
  const subtotal = items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);
  const d = Math.min(Math.max(Number(discount || 0), 0), subtotal);
  return { subtotal, discount: d, total: subtotal - d };
}

export const balanceDue = (inv: Pick<Invoice, "total" | "amount_paid" | "status">) =>
  inv.status === "Void" ? 0 : Math.max(Number(inv.total) - Number(inv.amount_paid), 0);

export function agingBucket(createdAt: string, now = new Date()): "0-30" | "31-60" | "61-90" | "90+" {
  const days = Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86400000);
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

export function profitAndLoss(invoices: Invoice[], payments: Payment[], expenses: Expense[]) {
  const live = invoices.filter((i) => i.status !== "Void");
  const gross = live.reduce((s, i) => s + Number(i.subtotal), 0);
  const discounts = live.reduce((s, i) => s + Number(i.discount), 0);
  const netBilled = gross - discounts;
  const collected = payments.reduce((s, p) => s + Number(p.amount), 0);
  const cogs = expenses.filter((e) => COGS_CATEGORIES.includes(e.category)).reduce((s, e) => s + Number(e.amount), 0);
  const opex = expenses.filter((e) => !COGS_CATEGORIES.includes(e.category)).reduce((s, e) => s + Number(e.amount), 0);
  const grossMargin = netBilled - cogs;
  const netProfit = grossMargin - opex;
  return { gross, discounts, netBilled, collected, cogs, opex, grossMargin, netProfit };
}

export function sumBy<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const m: Record<string, number> = {};
  for (const r of rows) m[key(r)] = (m[key(r)] ?? 0) + val(r);
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const start = new Date(Date.UTC(y!, m! - 1, 1));
  const end = new Date(Date.UTC(y!, m!, 1));
  return { start: start.toISOString(), end: end.toISOString(), startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
}

/** Month-over-month % change; null when previous is 0. */
export const pctChange = (cur: number, prev: number) => (prev ? ((cur - prev) / Math.abs(prev)) * 100 : null);

/** Phase 3 debtor groups: Current 0–30, Overdue 31–60, Delinquent 60+. */
export function debtorGroup(createdAt: string, now = new Date()): "Current" | "Overdue" | "Delinquent" {
  const days = Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86400000);
  return days <= 30 ? "Current" : days <= 60 ? "Overdue" : "Delinquent";
}

export function topTests(invoices: Invoice[], limit = 10) {
  const m: Record<string, { name: string; department: string; volume: number; revenue: number }> = {};
  for (const i of invoices) if (i.status !== "Void") for (const it of i.invoice_items ?? []) {
    const k = it.description.trim().toLowerCase();
    m[k] ??= { name: it.description.trim(), department: it.department, volume: 0, revenue: 0 };
    m[k].volume += Number(it.quantity); m[k].revenue += Number(it.quantity) * Number(it.unit_price);
  }
  return Object.values(m).sort((a, b) => b.volume - a.volume || b.revenue - a.revenue).slice(0, limit);
}

export function prevMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y!, m! - 2, 1));
  return d.toISOString().slice(0, 7);
}
