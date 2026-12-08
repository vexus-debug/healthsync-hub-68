DROP POLICY IF EXISTS "Admins manage lab tests" ON public.lab_tests;
DROP POLICY IF EXISTS "Staff view lab tests" ON public.lab_tests;

CREATE POLICY "Admins insert lab tests"
ON public.lab_tests
FOR INSERT
TO authenticated
WITH CHECK (public.is_lab_admin(auth.uid()));

CREATE POLICY "Admins update lab tests"
ON public.lab_tests
FOR UPDATE
TO authenticated
USING (public.is_lab_admin(auth.uid()))
WITH CHECK (public.is_lab_admin(auth.uid()));

CREATE POLICY "Admins delete lab tests"
ON public.lab_tests
FOR DELETE
TO authenticated
USING (public.is_lab_admin(auth.uid()));