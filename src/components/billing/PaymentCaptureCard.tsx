import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { invoiceTotals, naira, PAYMENT_METHODS, type InvoiceItem } from "@/lib/accounting";
import { amountToCollect, type PaymentCapture } from "@/lib/billing";
import { commissionFor, splitCoverage, type CorporateClient, type ReferringDoctor } from "@/lib/corporate";

const db = supabase as any;
const NONE = "__none";

export function useCorporateLists() {
  return useQuery({
    queryKey: ["corporate-lists"],
    queryFn: async () => {
      const [c, d] = await Promise.all([
        db.from("corporate_clients").select("*").eq("active", true).order("name"),
        db.from("referring_doctors").select("*").eq("active", true).order("name"),
      ]);
      return { clients: (c.data ?? []) as CorporateClient[], doctors: (d.data ?? []) as ReferringDoctor[] };
    },
  });
}

export function PaymentCaptureCard({ items, value, onChange }: { items: InvoiceItem[]; value: PaymentCapture; onChange: (c: PaymentCapture) => void }) {
  const t = invoiceTotals(items, value.discount);
  const set = <K extends keyof PaymentCapture>(k: K, v: PaymentCapture[K]) => onChange({ ...value, [k]: v });
  const now = amountToCollect(value, t.total);
  const { data: lists } = useCorporateLists();
  const doctor = lists?.doctors.find((d) => d.id === value.doctorId);
  const commission = commissionFor(doctor, t.total);
  useEffect(() => { if ((value.commission ?? 0) !== commission) onChange({ ...value, commission }); }, [commission]); // eslint-disable-line react-hooks/exhaustive-deps
  const hmo = value.mode === "hmo";
  const split = splitCoverage(t.total, value.coverage ?? "Full", value.copay ?? 0);
  const showMethod = value.mode === "full" || value.mode === "partial" || (hmo && split.patient > 0);

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">Bill & payment</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="max-h-40 overflow-auto divide-y divide-border">
          {items.length === 0 && <p className="text-muted-foreground text-xs">No items yet.</p>}
          {items.map((i, n) => (
            <div key={n} className="flex justify-between py-1"><span className="truncate pr-2">{i.description}</span><span>{naira(i.unit_price * i.quantity)}</span></div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Discount (₦)</Label><Input type="number" min={0} value={value.discount || ""} onChange={(e) => set("discount", Number(e.target.value) || 0)} /></div>
          <div><Label>Payment</Label>
            <Select value={value.mode} onValueChange={(v) => onChange({ ...value, mode: v as PaymentCapture["mode"], method: v === "hmo" ? "Cash" : value.method })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="full">Full payment</SelectItem><SelectItem value="partial">Part payment</SelectItem><SelectItem value="unpaid">Unpaid</SelectItem><SelectItem value="hmo">HMO / Corporate</SelectItem></SelectContent>
            </Select>
          </div>
          {hmo && <>
            <div className="col-span-2"><Label>Client / HMO</Label>
              <Select value={value.clientId ?? ""} onValueChange={(v) => set("clientId", v)}>
                <SelectTrigger><SelectValue placeholder={lists?.clients.length ? "Choose client" : "No clients yet — add in Accounting"} /></SelectTrigger>
                <SelectContent>{lists?.clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name} ({c.client_type})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Enrollee ID</Label><Input value={value.enrolleeId ?? ""} onChange={(e) => set("enrolleeId", e.target.value)} /></div>
            <div><Label>Authorization code</Label><Input value={value.authCode ?? ""} onChange={(e) => set("authCode", e.target.value)} /></div>
            <div><Label>Cover</Label>
              <Select value={value.coverage ?? "Full"} onValueChange={(v) => set("coverage", v as "Full" | "Co-pay")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="Full">100% covered</SelectItem><SelectItem value="Co-pay">Co-pay</SelectItem></SelectContent>
              </Select>
            </div>
            {value.coverage === "Co-pay" && <div><Label>Patient co-pay (₦)</Label><Input type="number" min={0} value={value.copay || ""} onChange={(e) => set("copay", Number(e.target.value) || 0)} /></div>}
          </>}
          {value.mode === "partial" && <div><Label>Amount paid (₦)</Label><Input type="number" min={0} value={value.amount || ""} onChange={(e) => set("amount", Number(e.target.value) || 0)} /></div>}
          {showMethod && <>
            <div><Label>Method</Label>
              <Select value={value.method} onValueChange={(v) => set("method", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{PAYMENT_METHODS.filter((m) => !hmo || m !== "HMO").map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Reference</Label><Input value={value.reference} onChange={(e) => set("reference", e.target.value)} placeholder="Optional" /></div>
          </>}
          <div className="col-span-2"><Label>Referring doctor</Label>
            <Select value={value.doctorId ?? NONE} onValueChange={(v) => set("doctorId", v === NONE ? undefined : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={NONE}>None</SelectItem>{lists?.doctors.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}{d.hospital ? ` — ${d.hospital}` : ""}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="border-t border-border pt-2 space-y-1">
          <div className="flex justify-between"><span>Total</span><b>{naira(t.total)}</b></div>
          <div className="flex justify-between"><span>{hmo ? "Patient pays now" : "Paying now"}</span><span>{naira(now)}</span></div>
          {hmo ? <div className="flex justify-between text-primary"><span>Billed to client</span><span>{naira(split.client)}</span></div>
            : <div className="flex justify-between text-destructive"><span>Balance</span><span>{naira(t.total - now)}</span></div>}
          {doctor && <div className="flex justify-between text-muted-foreground"><span>Doctor commission</span><span>{naira(commission)}</span></div>}
        </div>
      </CardContent>
    </Card>
  );
}
