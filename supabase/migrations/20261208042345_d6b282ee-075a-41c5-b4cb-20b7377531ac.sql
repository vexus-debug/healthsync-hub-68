GRANT SELECT ON TABLE public.lab_tests TO anon;
GRANT SELECT ON TABLE public.lab_tests TO authenticated;

DROP POLICY IF EXISTS "Public can view lab tests" ON public.lab_tests;
CREATE POLICY "Public can view lab tests"
ON public.lab_tests
FOR SELECT
TO anon, authenticated
USING (true);