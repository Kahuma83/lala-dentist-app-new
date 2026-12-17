CREATE TABLE IF NOT EXISTS public.branch_finance_review_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.dental_branches(id) ON DELETE RESTRICT,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  submitted_by_name TEXT NOT NULL CHECK (length(trim(submitted_by_name)) BETWEEN 1 AND 120),
  category TEXT NOT NULL CHECK (category IN ('INVOICE', 'PAYMENT', 'EXPENSE', 'OTHER')),
  transaction_date DATE,
  reference TEXT CHECK (reference IS NULL OR length(reference) <= 120),
  difference_amount BIGINT CHECK (difference_amount IS NULL OR difference_amount >= 0),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 5 AND 2000),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_REVIEW', 'RESOLVED')),
  owner_response TEXT CHECK (owner_response IS NULL OR length(owner_response) <= 2000),
  reviewed_by_name TEXT CHECK (reviewed_by_name IS NULL OR length(reviewed_by_name) <= 120),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_branch_finance_review_requests_branch_created
  ON public.branch_finance_review_requests(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_branch_finance_review_requests_status_created
  ON public.branch_finance_review_requests(status, created_at DESC);

ALTER TABLE public.branch_finance_review_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.branch_finance_review_requests FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.branch_finance_review_requests TO authenticated;

DROP POLICY IF EXISTS "Branch finance review requests read by branch or super admin"
  ON public.branch_finance_review_requests;
CREATE POLICY "Branch finance review requests read by branch or super admin"
  ON public.branch_finance_review_requests
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (
      public.get_user_role() = 'BRANCH_ADMIN'
      AND public.user_can_access_branch(branch_id)
    )
  );

DROP POLICY IF EXISTS "Branch admins submit finance review requests"
  ON public.branch_finance_review_requests;
CREATE POLICY "Branch admins submit finance review requests"
  ON public.branch_finance_review_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.get_user_role() = 'BRANCH_ADMIN'
    AND public.user_can_access_branch(branch_id)
    AND created_by = auth.uid()
    AND status = 'PENDING'
  );

DROP POLICY IF EXISTS "Super admins update finance review requests"
  ON public.branch_finance_review_requests;
CREATE POLICY "Super admins update finance review requests"
  ON public.branch_finance_review_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());
