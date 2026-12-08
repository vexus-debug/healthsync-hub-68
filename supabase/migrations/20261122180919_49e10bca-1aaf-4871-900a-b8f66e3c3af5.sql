CREATE TABLE public.corporate_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  client_type text NOT NULL DEFAULT 'HMO',
  contact_person text, phone text, email text,
  credit_limit numeric NOT NULL DEFAULT 0,
  payment_terms_days integer NOT NULL DEFAULT 30,
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.corporate_clients TO authenticated;
GRANT ALL ON public.corporate_clients TO service_role;
ALTER TABLE public.corporate_clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view clients" ON public.corporate_clients FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Seniors manage clients" ON public.corporate_clients FOR ALL TO authenticated USING (public.is_senior_scientist(auth.uid())) WITH CHECK (public.is_senior_scientist(auth.uid()));
CREATE TRIGGER trg_corporate_clients_updated BEFORE UPDATE ON public.corporate_clients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.referring_doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  hospital text, phone text, bank_details text,
  commission_type text NOT NULL DEFAULT 'percent',
  commission_value numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.referring_doctors TO authenticated;
GRANT ALL ON public.referring_doctors TO service_role;
ALTER TABLE public.referring_doctors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view doctors" ON public.referring_doctors FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Seniors manage doctors" ON public.referring_doctors FOR ALL TO authenticated USING (public.is_senior_scientist(auth.uid())) WITH CHECK (public.is_senior_scientist(auth.uid()));
CREATE TRIGGER trg_referring_doctors_updated BEFORE UPDATE ON public.referring_doctors FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.batch_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.corporate_clients(id),
  amount numeric NOT NULL,
  method text NOT NULL DEFAULT 'Transfer',
  reference text, notes text,
  received_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.batch_payments TO authenticated;
GRANT ALL ON public.batch_payments TO service_role;
ALTER TABLE public.batch_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view batches" ON public.batch_payments FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Seniors record batches" ON public.batch_payments FOR INSERT TO authenticated WITH CHECK (public.is_senior_scientist(auth.uid()));

CREATE TABLE public.commission_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.referring_doctors(id),
  period text NOT NULL,
  amount numeric NOT NULL,
  method text NOT NULL DEFAULT 'Transfer',
  reference text,
  paid_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.commission_payouts TO authenticated;
GRANT ALL ON public.commission_payouts TO service_role;
ALTER TABLE public.commission_payouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff view payouts" ON public.commission_payouts FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Seniors record payouts" ON public.commission_payouts FOR INSERT TO authenticated WITH CHECK (public.is_senior_scientist(auth.uid()));

ALTER TABLE public.invoices
  ADD COLUMN client_id uuid REFERENCES public.corporate_clients(id),
  ADD COLUMN coverage_type text,
  ADD COLUMN copay_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN enrollee_id text,
  ADD COLUMN authorization_code text,
  ADD COLUMN referring_doctor_id uuid REFERENCES public.referring_doctors(id),
  ADD COLUMN commission_amount numeric NOT NULL DEFAULT 0;
CREATE INDEX idx_invoices_client ON public.invoices(client_id);
CREATE INDEX idx_invoices_doctor ON public.invoices(referring_doctor_id);

ALTER TABLE public.payments ADD COLUMN batch_id uuid REFERENCES public.batch_payments(id);
CREATE INDEX idx_payments_batch ON public.payments(batch_id);