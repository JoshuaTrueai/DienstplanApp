-- ============================================================
-- Migration 005: Schedule Versions (Draft / Publish / Archive)
-- ============================================================

-- ─────────────────────────────────────────────
-- 1) Table: schedule_versions
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.schedule_versions (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid        NOT NULL REFERENCES public.organizations(id)  ON DELETE CASCADE,
    date_from        date        NOT NULL,
    date_to          date        NOT NULL,
    status           text        NOT NULL DEFAULT 'draft',
    name             text        NULL,
    created_by       uuid        NOT NULL REFERENCES auth.users(id),
    published_by     uuid        NULL     REFERENCES auth.users(id),
    published_at     timestamptz NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT schedule_versions_status_check CHECK (status IN ('draft','published','archived'))
);

CREATE INDEX IF NOT EXISTS idx_sv_org        ON public.schedule_versions (organization_id);
CREATE INDEX IF NOT EXISTS idx_sv_org_range  ON public.schedule_versions (organization_id, date_from, date_to);
CREATE INDEX IF NOT EXISTS idx_sv_org_status ON public.schedule_versions (organization_id, status);

CREATE TRIGGER set_schedule_versions_updated_at
    BEFORE UPDATE ON public.schedule_versions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────
-- 2) Add schedule_version_id to shifts
-- ─────────────────────────────────────────────
ALTER TABLE public.shifts
    ADD COLUMN IF NOT EXISTS schedule_version_id uuid NULL
        REFERENCES public.schedule_versions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shifts_sv ON public.shifts (schedule_version_id);

-- ─────────────────────────────────────────────
-- 3) Add schedule_version_id to shift_assignments
-- ─────────────────────────────────────────────
ALTER TABLE public.shift_assignments
    ADD COLUMN IF NOT EXISTS schedule_version_id uuid NULL
        REFERENCES public.schedule_versions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_assignments_sv ON public.shift_assignments (schedule_version_id);

-- ─────────────────────────────────────────────
-- 4) RLS: schedule_versions
-- ─────────────────────────────────────────────
ALTER TABLE public.schedule_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sv_select"
    ON public.schedule_versions FOR SELECT TO authenticated
    USING (organization_id = public.current_org_id());

CREATE POLICY "sv_insert"
    ON public.schedule_versions FOR INSERT TO authenticated
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "sv_update"
    ON public.schedule_versions FOR UPDATE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    )
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "sv_delete"
    ON public.schedule_versions FOR DELETE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );
