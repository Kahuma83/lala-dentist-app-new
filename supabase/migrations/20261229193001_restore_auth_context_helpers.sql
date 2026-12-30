CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS VARCHAR
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role VARCHAR;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT ua.role
  INTO v_role
  FROM public.user_accounts AS ua
  WHERE ua.auth_user_id = auth.uid()
    AND ua.active = true
  ORDER BY ua.updated_at DESC NULLS LAST
  LIMIT 1;

  RETURN v_role;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_branch_id()
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_branch_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT ua.branch_id
  INTO v_branch_id
  FROM public.user_accounts AS ua
  WHERE ua.auth_user_id = auth.uid()
    AND ua.active = true
  ORDER BY ua.updated_at DESC NULLS LAST
  LIMIT 1;

  RETURN v_branch_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_user_branch_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_branch_id() TO authenticated;
