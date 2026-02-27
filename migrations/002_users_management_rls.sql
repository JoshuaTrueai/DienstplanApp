-- Users Management RLS Policies
-- Allow admins to view and update user roles in their organization

-- Drop old policy if exists
DROP POLICY IF EXISTS "Admins can update users in organization" ON public.users;

-- Allow admins to view all users in organization
CREATE POLICY "Users can view users in organization"
  ON public.users
  FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users WHERE id = auth.uid()
    )
  );

-- Allow admins to update user roles in their organization
CREATE POLICY "Admins can update user roles"
  ON public.users
  FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  )
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  );
