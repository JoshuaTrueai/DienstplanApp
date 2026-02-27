-- ============================================================
-- Migration 003: Revenue Metrics
-- Tables: shift_metrics, employee_shift_metrics
-- Columns added to: employees (avg_shift_revenue, last_shift_revenue, last_shift_date)
-- Triggers: auto-recalc employee KPIs on metric change
-- RLS: org-scoped, admin/manager write, all read
-- ============================================================

-- ─────────────────────────────────────────────
-- 1) Table: shift_metrics
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.shift_metrics (
    id              uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid            NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    shift_id        uuid            NOT NULL REFERENCES public.shifts(id)        ON DELETE CASCADE,
    revenue         numeric(12,2)   NOT NULL DEFAULT 0,
    guests          integer         NULL,
    notes           text            NULL,
    created_at      timestamptz     NOT NULL DEFAULT now(),
    updated_at      timestamptz     NOT NULL DEFAULT now(),
    CONSTRAINT shift_metrics_shift_unique UNIQUE (shift_id)
);

CREATE INDEX IF NOT EXISTS idx_shift_metrics_org      ON public.shift_metrics (organization_id);
CREATE INDEX IF NOT EXISTS idx_shift_metrics_shift_id ON public.shift_metrics (shift_id);

CREATE TRIGGER set_shift_metrics_updated_at
    BEFORE UPDATE ON public.shift_metrics
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────
-- 2) Table: employee_shift_metrics
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.employee_shift_metrics (
    id              uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid            NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    shift_id        uuid            NOT NULL REFERENCES public.shifts(id)        ON DELETE CASCADE,
    employee_id     uuid            NOT NULL REFERENCES public.employees(id)     ON DELETE CASCADE,
    revenue         numeric(12,2)   NOT NULL DEFAULT 0,
    notes           text            NULL,
    created_at      timestamptz     NOT NULL DEFAULT now(),
    updated_at      timestamptz     NOT NULL DEFAULT now(),
    CONSTRAINT emp_shift_metrics_unique UNIQUE (shift_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_emp_shift_metrics_org      ON public.employee_shift_metrics (organization_id);
CREATE INDEX IF NOT EXISTS idx_emp_shift_metrics_shift_id ON public.employee_shift_metrics (shift_id);
CREATE INDEX IF NOT EXISTS idx_emp_shift_metrics_emp_id   ON public.employee_shift_metrics (employee_id);

CREATE TRIGGER set_emp_shift_metrics_updated_at
    BEFORE UPDATE ON public.employee_shift_metrics
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────
-- 3) KPI columns on employees
-- ─────────────────────────────────────────────
ALTER TABLE public.employees
    ADD COLUMN IF NOT EXISTS avg_shift_revenue  numeric(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_shift_revenue numeric(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_shift_date    date          NULL;

-- ─────────────────────────────────────────────
-- 4) KPI Recalculation Function
-- Recalculates avg_shift_revenue, last_shift_revenue, last_shift_date
-- for one employee.
--
-- Revenue source priority per shift:
--   1) employee_shift_metrics.revenue  (individual contribution)
--   2) shift_metrics.revenue / count(assigned employees)  (pro-rata fallback)
--
-- Averages last 30 shifts that have any revenue data.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.recalculate_employee_revenue_kpis(
    p_employee_id uuid,
    p_org_id      uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_last_revenue  numeric(12,2);
    v_last_date     date;
    v_avg_revenue   numeric(12,2);
BEGIN
    WITH per_shift AS (
        SELECT
            s.shift_date,
            COALESCE(
                esm.revenue,
                CASE
                    WHEN sm.revenue IS NOT NULL AND ac.cnt > 0
                    THEN ROUND(sm.revenue / ac.cnt, 2)
                    ELSE NULL
                END
            ) AS rev
        FROM shift_assignments sa
        JOIN shifts s
            ON s.id = sa.shift_id
        LEFT JOIN employee_shift_metrics esm
            ON esm.shift_id    = sa.shift_id
           AND esm.employee_id = sa.employee_id
        LEFT JOIN shift_metrics sm
            ON sm.shift_id = sa.shift_id
        LEFT JOIN (
            SELECT shift_id, COUNT(*) AS cnt
            FROM   shift_assignments
            GROUP  BY shift_id
        ) ac ON ac.shift_id = sa.shift_id
        WHERE sa.employee_id     = p_employee_id
          AND sa.organization_id = p_org_id
          AND (esm.revenue IS NOT NULL OR sm.revenue IS NOT NULL)
        ORDER BY s.shift_date DESC
        LIMIT 30
    )
    SELECT
        (SELECT rev        FROM per_shift ORDER BY shift_date DESC LIMIT 1),
        (SELECT shift_date FROM per_shift ORDER BY shift_date DESC LIMIT 1),
        (SELECT ROUND(AVG(rev), 2) FROM per_shift)
    INTO v_last_revenue, v_last_date, v_avg_revenue;

    UPDATE public.employees
    SET
        last_shift_revenue = COALESCE(v_last_revenue, 0),
        last_shift_date    = v_last_date,
        avg_shift_revenue  = COALESCE(v_avg_revenue,  0),
        updated_at         = NOW()
    WHERE id              = p_employee_id
      AND organization_id = p_org_id;
END;
$$;

-- ─────────────────────────────────────────────
-- 5) Trigger: shift_metrics → recalc all assigned employees
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trigger_recalc_on_shift_metrics()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_shift_id uuid;
    emp_rec    RECORD;
BEGIN
    v_shift_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.shift_id ELSE NEW.shift_id END;

    FOR emp_rec IN
        SELECT employee_id, organization_id
          FROM shift_assignments
         WHERE shift_id = v_shift_id
    LOOP
        PERFORM public.recalculate_employee_revenue_kpis(
            emp_rec.employee_id,
            emp_rec.organization_id
        );
    END LOOP;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER on_shift_metrics_change
    AFTER INSERT OR UPDATE OR DELETE ON public.shift_metrics
    FOR EACH ROW EXECUTE FUNCTION public.trigger_recalc_on_shift_metrics();

-- ─────────────────────────────────────────────
-- 6) Trigger: employee_shift_metrics → recalc that employee
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.trigger_recalc_on_emp_shift_metrics()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_emp_id uuid;
    v_org_id uuid;
BEGIN
    v_emp_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.employee_id ELSE NEW.employee_id END;
    v_org_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.organization_id ELSE NEW.organization_id END;

    PERFORM public.recalculate_employee_revenue_kpis(v_emp_id, v_org_id);

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER on_emp_shift_metrics_change
    AFTER INSERT OR UPDATE OR DELETE ON public.employee_shift_metrics
    FOR EACH ROW EXECUTE FUNCTION public.trigger_recalc_on_emp_shift_metrics();

-- ─────────────────────────────────────────────
-- 7) RLS: shift_metrics
-- ─────────────────────────────────────────────
ALTER TABLE public.shift_metrics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shift_metrics_select"
    ON public.shift_metrics FOR SELECT TO authenticated
    USING (organization_id = public.current_org_id());

CREATE POLICY "shift_metrics_insert"
    ON public.shift_metrics FOR INSERT TO authenticated
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "shift_metrics_update"
    ON public.shift_metrics FOR UPDATE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "shift_metrics_delete"
    ON public.shift_metrics FOR DELETE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

-- ─────────────────────────────────────────────
-- 8) RLS: employee_shift_metrics
-- ─────────────────────────────────────────────
ALTER TABLE public.employee_shift_metrics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "emp_shift_metrics_select"
    ON public.employee_shift_metrics FOR SELECT TO authenticated
    USING (organization_id = public.current_org_id());

CREATE POLICY "emp_shift_metrics_insert"
    ON public.employee_shift_metrics FOR INSERT TO authenticated
    WITH CHECK (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "emp_shift_metrics_update"
    ON public.employee_shift_metrics FOR UPDATE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );

CREATE POLICY "emp_shift_metrics_delete"
    ON public.employee_shift_metrics FOR DELETE TO authenticated
    USING (
        organization_id = public.current_org_id()
        AND public.current_user_role() IN ('admin', 'manager')
    );
