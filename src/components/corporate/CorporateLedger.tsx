import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Printer, Wallet, Download, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { SITE } from "@/lib/site";
import { downloadCsv } from "@/lib/csvExport";
import { naira, balanceDue, monthRange, type Invoice } from "@/lib/accounting";
import { CLIENT_TYPES, allocateBatch, exceedsCredit, type CorporateClient, type ReferringDoctor } from "@/lib/corporate";

const db = supabase as any;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function printDoc(title: string, body: string) {
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) return;
  w.document.write(`<html><head><title>${esc(title)}</title><style>body{font-family:sans-serif;font-size:12px;padding:24px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:4px;text-align:left}.r{text-align:right}h1{margin:0;font-size:18px}</style></head><body>
  <h1>${esc((SITE as any).name ?? "")}</h1><div>${esc((SITE as any).address ?? "")}</div><hr/>${body}<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

function useCorporate(ym: string) {
  const r = monthRange(ym);
  return useQuery({
    queryKey: ["corporate", ym],
    queryFn: async () => {
      const [c, d, open, month, payouts] = await Promise.all([
        db.from("corporate_clients").select("*").order("name"),
        db.from("referring_doctors").select("*").order("name"),
        db.from("invoices").select("*").not("client_id", "is", null).in("status", ["Unpaid", "Partial"]).order("created_at"),
        db.from("invoices").select("*, invoice_items(*)").gte("created_at", r.start).lt("created_at", r.end).neq("status", "Void").order("created_at"),
        db.from("commission_payouts").select("*").eq("period", ym),
      ]);
      for (const x of [c, d, open, month, payouts]) if (x.error) throw x.error;
      return { clients: c.data as CorporateClient[], doctors: d.data as ReferringDoctor[], open: open.data as Invoice[], month: month.data as Invoice[], payouts: payouts.data as { doctor_id: string; amount: number }[] };
    },
  });
}

/* ---------------- Corporate & HMO ---------------- */
export function CorporateLedger({ ym, isSenior }: { ym: string; isSenior: boolean }) {
  const { data, error } = useCorporate(ym);
  const [edit, setEdit] = useState<Partial<CorporateClient> | null>(null);
  const [batchFor, setBatchFor] = useState<CorporateClient | null>(null);
  const rows = useMemo(() => (data?.clients ?? []).map((c) => {
    const open = data!.open.filter((i) => i.client_id === c.id);
    const outstanding = open.reduce((s, i) => s + balanceDue(i), 0);
    const overdue = open.filter((i) => (Date.now() - new Date(i.created_at).getTime()) / 86400000 > c.payment_terms_days).reduce((s, i) => s + balanceDue(i), 0);
    const billed = data!.month.filter((i) => i.client_id === c.id).reduce((s, i) => s + Number(i.total) - Number(i.copay_amount || 0), 0);
    return { c, open, outstanding, overdue, billed };
  }), [data]);

  const statement = (c: CorporateClient) => {
    const inv = data!.month.filter((i) => i.client_id === c.id);
    const lines = inv.map((i) => `<tr><td>${i.created_at.slice(0, 10)}</td><td>${esc(i.invoice_number)}</td><td>${esc(i.patient_name)}</td><td>${esc(i.enrollee_id)}</td><td>${esc(i.authorization_code)}</td><td>${esc((i.invoice_items ?? []).map((x) => x.description).join(", "))}</td><td class="r">${naira(Number(i.total) - Number(i.copay_amount || 0))}</td><td class="r">${naira(balanceDue(i))}</td></tr>`).join("");
    const total = inv.reduce((s, i) => s + Number(i.total) - Number(i.copay_amount || 0), 0);
    printDoc(`Statement ${c.name} ${ym}`, `<h2>Statement of account — ${esc(c.name)}</h2><div>Period: ${ym} · Terms: ${c.payment_terms_days} days</div><br/>
      <table><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Enrollee ID</th><th>Auth code</th><th>Tests</th><th class="r">Claim</th><th class="r">Outstanding</th></tr>${lines}
      <tr><td colspan="6"><b>Total claim</b></td><td class="r"><b>${naira(total)}</b></td><td></td></tr></table>`);
  };
  const csv = (c: CorporateClient) => downloadCsv(`statement-${c.name}-${ym}.csv`, data!.month.filter((i) => i.client_id === c.id).map((i) => ({
    Date: i.created_at.slice(0, 10), Invoice: i.invoice_number, Patient: i.patient_name, EnrolleeID: i.enrollee_id ?? "", AuthCode: i.authorization_code ?? "",
    Tests: (i.invoice_items ?? []).map((x) => x.description).join("; "), Claim: Number(i.total) - Number(i.copay_amount || 0), Outstanding: balanceDue(i),
  })));

  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!data) return <p>Loading…</p>;
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center"><p className="text-sm text-muted-foreground">HMOs, partner clinics, hospitals and corporate accounts billed on credit.</p>
        {isSenior && <Button onClick={() => setEdit({ client_type: "HMO", payment_terms_days: 30, credit_limit: 0, active: true })}><Plus className="h-4 w-4 mr-1" />Add client</Button>}</div>
      <div className="overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Client</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Billed {ym}</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead className="text-right">Overdue</TableHead><TableHead className="text-right">Credit limit</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>
          {rows.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground">No clients yet.</TableCell></TableRow>}
          {rows.map(({ c, outstanding, overdue, billed, open }) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">{c.name}{!c.active && <Badge variant="outline" className="ml-2">Inactive</Badge>}</TableCell>
              <TableCell>{c.client_type}</TableCell>
              <TableCell className="text-right">{naira(billed)}</TableCell>
              <TableCell className="text-right">{naira(outstanding)}</TableCell>
              <TableCell className={`text-right ${overdue > 0 ? "text-destructive" : ""}`}>{naira(overdue)}</TableCell>
              <TableCell className="text-right">{c.credit_limit > 0 ? naira(c.credit_limit) : "—"}{exceedsCredit(c.credit_limit, outstanding, 0) && <Badge variant="destructive" className="ml-2">Over limit</Badge>}</TableCell>
              <TableCell className="whitespace-nowrap text-right">
                <Button size="icon" variant="ghost" aria-label="Print statement" onClick={() => statement(c)}><Printer className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label="Download statement" onClick={() => csv(c)}><Download className="h-4 w-4" /></Button>
                {isSenior && <Button size="icon" variant="ghost" aria-label="Record batch payment" disabled={!open.length} onClick={() => setBatchFor(c)}><Wallet className="h-4 w-4" /></Button>}
                {isSenior && <Button size="icon" variant="ghost" aria-label="Edit client" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table></div>
      {edit && <ClientDialog value={edit} onClose={() => setEdit(null)} />}
      {batchFor && <BatchDialog client={batchFor} open={data.open.filter((i) => i.client_id === batchFor.id)} onClose={() => setBatchFor(null)} />}
    </div>
  );
}

function ClientDialog({ value, onClose }: { value: Partial<CorporateClient>; onClose: () => void }) {
  const qc = useQueryClient(); const { user } = useAuth();
  const [f, setF] = useState<Partial<CorporateClient>>(value);
  const save = useMutation({
    mutationFn: async () => {
      if (!f.name?.trim()) throw new Error("Enter a name");
      const row = { name: f.name.trim(), client_type: f.client_type, contact_person: f.contact_person || null, phone: f.phone || null, email: f.email || null,
        credit_limit: Number(f.credit_limit) || 0, payment_terms_days: Number(f.payment_terms_days) || 30, active: f.active ?? true };
      const r = f.id ? await db.from("corporate_clients").update(row).eq("id", f.id) : await db.from("corporate_clients").insert({ ...row, created_by: user?.id });
      if (r.error) throw r.error;
    },
    onSuccess: () => { toast({ title: "Client saved" }); qc.invalidateQueries({ queryKey: ["corporate"] }); qc.invalidateQueries({ queryKey: ["corporate-lists"] }); onClose(); },
    onError: (e: any) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent><DialogHeader><DialogTitle>{f.id ? "Edit client" : "New client"}</DialogTitle></DialogHeader>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label>Name</Label><Input value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><Label>Type</Label><Select value={f.client_type} onValueChange={(v) => setF({ ...f, client_type: v })}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{CLIENT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Contact person</Label><Input value={f.contact_person ?? ""} onChange={(e) => setF({ ...f, contact_person: e.target.value })} /></div>
          <div><Label>Phone</Label><Input value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div><Label>Email</Label><Input value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div><Label>Credit limit (₦, 0 = none)</Label><Input type="number" min={0} value={f.credit_limit ?? 0} onChange={(e) => setF({ ...f, credit_limit: Number(e.target.value) })} /></div>
          <div><Label>Payment terms (days)</Label><Input type="number" min={0} value={f.payment_terms_days ?? 30} onChange={(e) => setF({ ...f, payment_terms_days: Number(e.target.value) })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active ?? true} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</label>
        </div>
        <DialogFooter><Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BatchDialog({ client, open, onClose }: { client: CorporateClient; open: Invoice[]; onClose: () => void }) {
  const qc = useQueryClient(); const { user } = useAuth();
  const [amount, setAmount] = useState(""); const [method, setMethod] = useState("Transfer"); const [ref, setRef] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set(open.map((i) => i.id)));
  const plan = allocateBatch(open.filter((i) => picked.has(i.id)).map((i) => ({ id: i.id, created_at: i.created_at, balance: balanceDue(i) })), Number(amount));
  const save = useMutation({
    mutationFn: async () => {
      if (!plan.allocations.length) throw new Error("Enter an amount and select bills");
      const { data: b, error } = await db.from("batch_payments").insert({ client_id: client.id, amount: Number(amount) - plan.unallocated, method, reference: ref || null, received_by: user?.id }).select().single();
      if (error) throw error;
      const pe = await db.from("payments").insert(plan.allocations.map((a) => ({ invoice_id: a.id, amount: a.amount, method: "HMO", reference: ref || `Batch ${client.name}`, received_by: user?.id, batch_id: b.id })));
      if (pe.error) throw pe.error;
    },
    onSuccess: () => { toast({ title: `Settled ${plan.allocations.length} bill(s)` }); qc.invalidateQueries({ queryKey: ["corporate"] }); qc.invalidateQueries({ queryKey: ["accounting"] }); onClose(); },
    onError: (e: any) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const alloc = new Map(plan.allocations.map((a) => [a.id, a.amount]));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Batch payment — {client.name}</DialogTitle></DialogHeader>
        <div className="grid sm:grid-cols-3 gap-3">
          <div><Label>Amount received (₦)</Label><Input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div><Label>Method</Label><Select value={method} onValueChange={setMethod}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{["Transfer", "Cheque", "Cash", "POS"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent></Select></div>
          <div><Label>Bank / wire reference</Label><Input value={ref} onChange={(e) => setRef(e.target.value)} /></div>
        </div>
        <p className="text-xs text-muted-foreground">Payment is applied to the oldest selected bills first.</p>
        <Table><TableHeader><TableRow><TableHead /><TableHead>Date</TableHead><TableHead>Invoice</TableHead><TableHead>Patient</TableHead><TableHead className="text-right">Balance</TableHead><TableHead className="text-right">Applied</TableHead></TableRow></TableHeader>
          <TableBody>{open.map((i) => (
            <TableRow key={i.id}>
              <TableCell><input type="checkbox" aria-label={`Select ${i.invoice_number}`} checked={picked.has(i.id)} onChange={(e) => { const n = new Set(picked); e.target.checked ? n.add(i.id) : n.delete(i.id); setPicked(n); }} /></TableCell>
              <TableCell>{i.created_at.slice(0, 10)}</TableCell><TableCell>{i.invoice_number}</TableCell><TableCell>{i.patient_name}</TableCell>
              <TableCell className="text-right">{naira(balanceDue(i))}</TableCell><TableCell className="text-right">{alloc.has(i.id) ? naira(alloc.get(i.id)!) : "—"}</TableCell>
            </TableRow>))}</TableBody></Table>
        {plan.unallocated > 0 && <p className="text-sm text-destructive">{naira(plan.unallocated)} exceeds the selected balances and will not be recorded.</p>}
        <DialogFooter><Button onClick={() => save.mutate()} disabled={save.isPending}>Record payment</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Referral commissions ---------------- */
export function ReferralCommissions({ ym, isSenior }: { ym: string; isSenior: boolean }) {
  const { data, error } = useCorporate(ym);
  const qc = useQueryClient(); const { user } = useAuth();
  const [edit, setEdit] = useState<Partial<ReferringDoctor> | null>(null);
  const rows = useMemo(() => (data?.doctors ?? []).map((d) => {
    const inv = data!.month.filter((i) => i.referring_doctor_id === d.id);
    const accrued = inv.reduce((s, i) => s + Number(i.commission_amount || 0), 0);
    const paid = data!.payouts.filter((p) => p.doctor_id === d.id).reduce((s, p) => s + Number(p.amount), 0);
    return { d, inv, revenue: inv.reduce((s, i) => s + Number(i.total), 0), accrued, paid, due: Math.max(accrued - paid, 0) };
  }), [data]);
  const payout = useMutation({
    mutationFn: async (r: { d: ReferringDoctor; due: number }) => {
      const reference = window.prompt(`Pay ${naira(r.due)} to ${r.d.name}. Transfer reference (optional):`, "");
      if (reference === null) throw new Error("cancelled");
      const { error } = await db.from("commission_payouts").insert({ doctor_id: r.d.id, period: ym, amount: r.due, reference: reference || null, paid_by: user?.id });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: "Payout recorded" }); qc.invalidateQueries({ queryKey: ["corporate"] }); },
    onError: (e: any) => e.message !== "cancelled" && toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const statement = (r: (typeof rows)[number]) => printDoc(`Referral ${r.d.name} ${ym}`, `<h2>Referral statement — ${esc(r.d.name)}</h2><div>${esc(r.d.hospital)} · Period ${ym}</div><br/>
    <table><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Tests</th><th class="r">Bill</th><th class="r">Commission</th></tr>
    ${r.inv.map((i) => `<tr><td>${i.created_at.slice(0, 10)}</td><td>${esc(i.invoice_number)}</td><td>${esc(i.patient_name)}</td><td>${esc((i.invoice_items ?? []).map((x) => x.description).join(", "))}</td><td class="r">${naira(i.total)}</td><td class="r">${naira(Number(i.commission_amount || 0))}</td></tr>`).join("")}
    <tr><td colspan="4"><b>Totals</b> (${r.inv.length} referrals)</td><td class="r"><b>${naira(r.revenue)}</b></td><td class="r"><b>${naira(r.accrued)}</b></td></tr></table>
    <p>Paid: ${naira(r.paid)} · Due: ${naira(r.due)}</p>`);

  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!data) return <p>Loading…</p>;
  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center"><p className="text-sm text-muted-foreground">Referral volume and commissions for {ym}.</p>
        {isSenior && <Button onClick={() => setEdit({ commission_type: "percent", commission_value: 10, active: true })}><Plus className="h-4 w-4 mr-1" />Add doctor</Button>}</div>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">Commissions due this month: {naira(rows.reduce((s, r) => s + r.due, 0))}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0"><Table>
          <TableHeader><TableRow><TableHead>Doctor</TableHead><TableHead>Rate</TableHead><TableHead className="text-right">Referrals</TableHead><TableHead className="text-right">Revenue</TableHead><TableHead className="text-right">Commission</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Due</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">No referring doctors yet.</TableCell></TableRow>}
            {rows.map((r) => (
              <TableRow key={r.d.id}>
                <TableCell className="font-medium">{r.d.name}<div className="text-xs text-muted-foreground">{r.d.hospital}</div></TableCell>
                <TableCell>{r.d.commission_type === "fixed" ? `${naira(r.d.commission_value)}/bill` : `${r.d.commission_value}%`}</TableCell>
                <TableCell className="text-right">{r.inv.length}</TableCell><TableCell className="text-right">{naira(r.revenue)}</TableCell>
                <TableCell className="text-right">{naira(r.accrued)}</TableCell><TableCell className="text-right">{naira(r.paid)}</TableCell>
                <TableCell className="text-right font-semibold">{naira(r.due)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  <Button size="icon" variant="ghost" aria-label="Print referral statement" onClick={() => statement(r)}><Printer className="h-4 w-4" /></Button>
                  {isSenior && <Button size="icon" variant="ghost" aria-label="Record payout" disabled={r.due <= 0} onClick={() => payout.mutate(r)}><Wallet className="h-4 w-4" /></Button>}
                  {isSenior && <Button size="icon" variant="ghost" aria-label="Edit doctor" onClick={() => setEdit(r.d)}><Pencil className="h-4 w-4" /></Button>}
                </TableCell>
              </TableRow>))}
          </TableBody></Table></CardContent></Card>
      {edit && <DoctorDialog value={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function DoctorDialog({ value, onClose }: { value: Partial<ReferringDoctor>; onClose: () => void }) {
  const qc = useQueryClient(); const { user } = useAuth();
  const [f, setF] = useState<Partial<ReferringDoctor>>(value);
  const save = useMutation({
    mutationFn: async () => {
      if (!f.name?.trim()) throw new Error("Enter a name");
      const row = { name: f.name.trim(), hospital: f.hospital || null, phone: f.phone || null, bank_details: f.bank_details || null,
        commission_type: f.commission_type, commission_value: Number(f.commission_value) || 0, active: f.active ?? true };
      const r = f.id ? await db.from("referring_doctors").update(row).eq("id", f.id) : await db.from("referring_doctors").insert({ ...row, created_by: user?.id });
      if (r.error) throw r.error;
    },
    onSuccess: () => { toast({ title: "Doctor saved" }); qc.invalidateQueries({ queryKey: ["corporate"] }); qc.invalidateQueries({ queryKey: ["corporate-lists"] }); onClose(); },
    onError: (e: any) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent><DialogHeader><DialogTitle>{f.id ? "Edit doctor" : "New referring doctor"}</DialogTitle></DialogHeader>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><Label>Name</Label><Input value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><Label>Hospital / clinic</Label><Input value={f.hospital ?? ""} onChange={(e) => setF({ ...f, hospital: e.target.value })} /></div>
          <div><Label>Phone</Label><Input value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div><Label>Commission type</Label><Select value={f.commission_type} onValueChange={(v) => setF({ ...f, commission_type: v })}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="percent">Percent of bill</SelectItem><SelectItem value="fixed">Fixed per bill</SelectItem></SelectContent></Select></div>
          <div><Label>{f.commission_type === "fixed" ? "Amount (₦)" : "Percent (%)"}</Label><Input type="number" min={0} value={f.commission_value ?? 0} onChange={(e) => setF({ ...f, commission_value: Number(e.target.value) })} /></div>
          <div className="sm:col-span-2"><Label>Bank details</Label><Input value={f.bank_details ?? ""} onChange={(e) => setF({ ...f, bank_details: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active ?? true} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</label>
        </div>
        <DialogFooter><Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
