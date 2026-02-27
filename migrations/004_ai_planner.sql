-- ============================================================
-- Migration 004: AI Planner
-- Tables: planning_presets, planning_runs
-- RLS: org-scoped, admin/manager write, all authenticated read
-- ============================================================

-- ─────────────────────────────────────────────
-- 1) Table: planning_presets
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_presets (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name             text        NOT NULL,
    constraints_json jsonb       NOT NULL DEFAULT '{}',
    is_default       boolean     NOT NULL DEFAULT false,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_planning_presets_org ON public.planning_presets (organization_id);

CREATE TRIGGER set_planning_presets_updated_at
    BEFORE UPDATE ON public.planning_presets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────
-- 2) Table: planning_runs
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.planning_runs (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  uuid        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    created_by       uuid        NOT NULL REFERENCES auth.users(id),
    preset_id        uuid        NULL REFERENCES public.planning_presets(id) ON DELETE SET NULL,
    prompt           text        NOT NULL,
    date_from        date        NOT NULL,
    date_to          date        NOT NULL,
    status           text        NOT NULL DEFAULT 'queued',
    result_json      jsonb       NULL,
    explanation      text        NULL,
    error            text        NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT planning_runs_status_check CHECK (status IN ('queued','running','done','failed'))
);

CREATE INDEX IF NOT EXISTS idx_planning_runs_org        ON public.planning_runs (organization_id);
CREATE INDEX IF NOT EXISTS idx_planning_runs_created_by ON public.planning_runs (created_by);
CREATE INDEX IF NOT EXISTS idx_planning_runs_status     ON public.planning_runs (status);

CREATE TRIGGER set_planning_runs_updated_at
    BEFORE UPDATE ON public.planning_runs
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────
-- 3) RLS: planning_presets
-- ─────────────────────────────────────────────
ALTER TABLE public.planning_presets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "planning_presets_select"
    ON public.planning_presets FOR SELECT TO authenticated
    USING (organization_id = public.current_org_id());

CREATE POLICY "planning_presets_insert"
    ON public.planning_presets FOR INSERT TO authenticated
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "planning_presets_update"
    ON public.planning_presets FOR UPDATE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    )
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "planning_presets_delete"
    ON public.planning_presets FOR DELETE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

-- ─────────────────────────────────────────────
-- 4) RLS: planning_runs
-- ─────────────────────────────────────────────
ALTER TABLE public.planning_runs ENABLE ROW LEVEL SECURITY;

-- All org members can see runs
CREATE POLICY "planning_runs_select"
    ON public.planning_runs FOR SELECT TO authenticated
    USING (organization_id = public.current_org_id());

-- Any authenticated org member can queue a run (execute requires admin/manager at API level)
CREATE POLICY "planning_runs_insert"
    ON public.planning_runs FOR INSERT TO authenticated
    WITH CHECK (organization_id = public.current_org_id());

-- Only admin/manager can update runs (execute, fail, etc.)
CREATE POLICY "planning_runs_update"
    ON public.planning_runs FOR UPDATE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    )
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "planning_runs_delete"
    ON public.planning_runs FOR DELETE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );
