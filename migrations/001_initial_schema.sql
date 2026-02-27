-- ============================================================================
-- PPM Planner - Initial Database Schema
-- Multi-Tenant Dienstplan-Software
-- Version: 1.0.0
-- ============================================================================

-- Cleanup (nur für Development - NICHT in Production ausführen!)
-- DROP POLICY IF EXISTS "Users can view own organization" ON public.users;
-- DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
-- DROP TABLE IF EXISTS public.shift_assignments CASCADE;
-- DROP TABLE IF EXISTS public.shifts CASCADE;
-- DROP TABLE IF EXISTS public.employees CASCADE;
-- DROP TABLE IF EXISTS public.users CASCADE;
-- DROP TABLE IF EXISTS public.organizations CASCADE;
-- DROP TYPE IF EXISTS user_role;

-- ============================================================================
-- ENUMS
-- ============================================================================

-- User Roles für Berechtigungen
CREATE TYPE user_role AS ENUM ('admin', 'manager', 'employee');

-- ============================================================================
-- TABLE: organizations
-- Organisationen/Firmen (Multi-Tenant Root)
-- ============================================================================

CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL, -- URL-freundlicher Name
  email TEXT,
  phone TEXT,
  address TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  CONSTRAINT organizations_name_length CHECK (char_length(name) >= 2),
  CONSTRAINT organizations_slug_format CHECK (slug ~ '^[a-z0-9-]+$')
);

-- Index für schnelle Suche
CREATE INDEX idx_organizations_slug ON public.organizations(slug);

COMMENT ON TABLE public.organizations IS 'Organisationen/Firmen - Multi-Tenant Root Entity';
COMMENT ON COLUMN public.organizations.slug IS 'URL-freundlicher eindeutiger Name (z.B. "firma-mueller")';

-- ============================================================================
-- TABLE: users
-- User-Profil (erweitert Supabase auth.users)
-- ============================================================================

CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role user_role NOT NULL DEFAULT 'employee',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  CONSTRAINT users_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

-- Indexes
CREATE INDEX idx_users_organization ON public.users(organization_id);
CREATE INDEX idx_users_email ON public.users(email);
CREATE INDEX idx_users_role ON public.users(role);

COMMENT ON TABLE public.users IS 'User-Profile - erweitert auth.users mit Organisation und Rolle';
COMMENT ON COLUMN public.users.id IS 'Referenz zu auth.users.id';
COMMENT ON COLUMN public.users.role IS 'Rolle innerhalb der Organisation (admin/manager/employee)';

-- ============================================================================
-- TABLE: employees
-- Mitarbeiter (können Schichten zugewiesen bekommen)
-- ============================================================================

CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL, -- Optional: Verknüpfung zu User Account

  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  position TEXT, -- z.B. "Koch", "Kellner", "Rezeption"
  employee_number TEXT, -- Personalnummer

  hire_date DATE,
  contract_hours_per_week DECIMAL(5,2), -- z.B. 40.00
  hourly_rate DECIMAL(8,2), -- Stundenlohn (optional)

  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,

  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  CONSTRAINT employees_name_length CHECK (
    char_length(first_name) >= 2 AND char_length(last_name) >= 2
  ),
  CONSTRAINT employees_hours_positive CHECK (contract_hours_per_week >= 0),
  CONSTRAINT employees_rate_positive CHECK (hourly_rate >= 0)
);

-- Indexes
CREATE INDEX idx_employees_organization ON public.employees(organization_id);
CREATE INDEX idx_employees_user ON public.employees(user_id);
CREATE INDEX idx_employees_active ON public.employees(is_active);
CREATE INDEX idx_employees_name ON public.employees(last_name, first_name);

-- Unique constraint: Employee Number pro Organisation
CREATE UNIQUE INDEX idx_employees_number_org
  ON public.employees(organization_id, employee_number)
  WHERE employee_number IS NOT NULL;

COMMENT ON TABLE public.employees IS 'Mitarbeiter - können Schichten zugewiesen bekommen';
COMMENT ON COLUMN public.employees.user_id IS 'Optional: Verknüpfung zu User Account (falls Mitarbeiter Login hat)';
COMMENT ON COLUMN public.employees.employee_number IS 'Personalnummer (eindeutig pro Organisation)';

-- ============================================================================
-- TABLE: shifts
-- Schichten/Dienste (Template oder geplante Schicht)
-- ============================================================================

CREATE TABLE public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

  title TEXT NOT NULL, -- z.B. "Frühschicht", "Spätschicht"
  description TEXT,

  shift_date DATE NOT NULL, -- Datum der Schicht
  start_time TIME NOT NULL, -- Startzeit (z.B. 08:00)
  end_time TIME NOT NULL, -- Endzeit (z.B. 16:00)

  required_employees INTEGER DEFAULT 1, -- Wie viele Mitarbeiter werden benötigt
  position_required TEXT, -- Welche Position (z.B. "Koch", "Kellner")

  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  CONSTRAINT shifts_title_length CHECK (char_length(title) >= 2),
  CONSTRAINT shifts_time_valid CHECK (end_time > start_time),
  CONSTRAINT shifts_required_positive CHECK (required_employees > 0)
);

-- Indexes
CREATE INDEX idx_shifts_organization ON public.shifts(organization_id);
CREATE INDEX idx_shifts_date ON public.shifts(shift_date);
CREATE INDEX idx_shifts_created_by ON public.shifts(created_by);
CREATE INDEX idx_shifts_position ON public.shifts(position_required);

-- Composite Index für häufige Queries
CREATE INDEX idx_shifts_org_date ON public.shifts(organization_id, shift_date);

COMMENT ON TABLE public.shifts IS 'Schichten/Dienste - definieren Arbeitszeiträume';
COMMENT ON COLUMN public.shifts.required_employees IS 'Anzahl benötigter Mitarbeiter für diese Schicht';
COMMENT ON COLUMN public.shifts.position_required IS 'Erforderliche Position (optional)';

-- ============================================================================
-- TABLE: shift_assignments
-- Zuweisung von Mitarbeitern zu Schichten
-- ============================================================================

CREATE TABLE public.shift_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,

  status TEXT NOT NULL DEFAULT 'assigned', -- 'assigned', 'confirmed', 'declined', 'completed'
  notes TEXT,

  assigned_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  confirmed_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE,

  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  CONSTRAINT shift_assignments_status_valid CHECK (
    status IN ('assigned', 'confirmed', 'declined', 'completed')
  )
);

-- Indexes
CREATE INDEX idx_shift_assignments_organization ON public.shift_assignments(organization_id);
CREATE INDEX idx_shift_assignments_shift ON public.shift_assignments(shift_id);
CREATE INDEX idx_shift_assignments_employee ON public.shift_assignments(employee_id);
CREATE INDEX idx_shift_assignments_status ON public.shift_assignments(status);

-- Unique: Ein Employee kann nicht mehrfach der gleichen Schicht zugewiesen werden
CREATE UNIQUE INDEX idx_shift_assignments_unique
  ON public.shift_assignments(shift_id, employee_id);

COMMENT ON TABLE public.shift_assignments IS 'Zuweisung von Mitarbeitern zu Schichten';
COMMENT ON COLUMN public.shift_assignments.status IS 'Status: assigned, confirmed, declined, completed';

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Funktion: updated_at automatisch aktualisieren
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger für alle Tabellen mit updated_at
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.shifts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.shift_assignments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

-- Aktiviere RLS für alle Tabellen
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_assignments ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES - ORGANIZATIONS
-- ============================================================================

-- Users können nur ihre eigene Organisation sehen
CREATE POLICY "Users can view own organization"
  ON public.organizations
  FOR SELECT
  USING (
    id IN (
      SELECT organization_id FROM public.users WHERE id = auth.uid()
    )
  );

-- Nur Admins können Organisation updaten
CREATE POLICY "Admins can update own organization"
  ON public.organizations
  FOR UPDATE
  USING (
    id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ============================================================================
-- RLS POLICIES - USERS
-- ============================================================================

-- Users können andere Users in ihrer Organisation sehen
CREATE POLICY "Users can view users in own organization"
  ON public.users
  FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users WHERE id = auth.uid()
    )
  );

-- Users können ihr eigenes Profil updaten
CREATE POLICY "Users can update own profile"
  ON public.users
  FOR UPDATE
  USING (id = auth.uid());

-- Admins können alle Users in ihrer Organisation updaten
CREATE POLICY "Admins can update users in organization"
  ON public.users
  FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Admins und Managers können neue Users erstellen
CREATE POLICY "Admins and managers can create users"
  ON public.users
  FOR INSERT
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- ============================================================================
-- RLS POLICIES - EMPLOYEES
-- ============================================================================

-- Alle User können Employees in ihrer Organisation sehen
CREATE POLICY "Users can view employees in organization"
  ON public.employees
  FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users WHERE id = auth.uid()
    )
  );

-- Admins und Managers können Employees erstellen
CREATE POLICY "Admins and managers can create employees"
  ON public.employees
  FOR INSERT
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- Admins und Managers können Employees updaten
CREATE POLICY "Admins and managers can update employees"
  ON public.employees
  FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- Admins können Employees löschen
CREATE POLICY "Admins can delete employees"
  ON public.employees
  FOR DELETE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ============================================================================
-- RLS POLICIES - SHIFTS
-- ============================================================================

-- Alle User können Shifts in ihrer Organisation sehen
CREATE POLICY "Users can view shifts in organization"
  ON public.shifts
  FOR SELECT
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users WHERE id = auth.uid()
    )
  );

-- Admins und Managers können Shifts erstellen
CREATE POLICY "Admins and managers can create shifts"
  ON public.shifts
  FOR INSERT
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- Admins und Managers können Shifts updaten
CREATE POLICY "Admins and managers can update shifts"
  ON public.shifts
  FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- Admins können Shifts löschen
CREATE POLICY "Admins can delete shifts"
  ON public.shifts
  FOR DELETE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ============================================================================
-- RLS POLICIES - SHIFT_ASSIGNMENTS
-- ============================================================================

-- Employees können ihre eigenen Assignments sehen
-- Admins/Managers können alle Assignments ihrer Organisation sehen
CREATE POLICY "Users can view relevant shift assignments"
  ON public.shift_assignments
  FOR SELECT
  USING (
    -- User ist Admin/Manager in der Organisation
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
    OR
    -- Oder User ist der zugewiesene Employee
    employee_id IN (
      SELECT id FROM public.employees WHERE user_id = auth.uid()
    )
  );

-- Admins und Managers können Assignments erstellen
CREATE POLICY "Admins and managers can create shift assignments"
  ON public.shift_assignments
  FOR INSERT
  WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- Admins und Managers können Assignments updaten
CREATE POLICY "Admins and managers can update shift assignments"
  ON public.shift_assignments
  FOR UPDATE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role IN ('admin', 'manager')
    )
  );

-- Employees können ihre eigenen Assignments updaten (z.B. Status ändern)
CREATE POLICY "Employees can update own shift assignments"
  ON public.shift_assignments
  FOR UPDATE
  USING (
    employee_id IN (
      SELECT id FROM public.employees WHERE user_id = auth.uid()
    )
  );

-- Admins können Assignments löschen
CREATE POLICY "Admins can delete shift assignments"
  ON public.shift_assignments
  FOR DELETE
  USING (
    organization_id IN (
      SELECT organization_id FROM public.users
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- ============================================================================
-- SAMPLE DATA (Optional - für Testing)
-- ============================================================================

-- Beispiel Organization
INSERT INTO public.organizations (id, name, slug, email)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Demo Restaurant',
  'demo-restaurant',
  'info@demo-restaurant.de'
);

-- ============================================================================
-- MIGRATION COMPLETE
-- ============================================================================

-- Hinweis: Nach Ausführung dieser Migration solltest du:
-- 1. In Supabase: Authentication -> Settings -> Enable Email Confirmation (optional)
-- 2. Ersten Admin User manuell anlegen (oder via Supabase Auth)
-- 3. User in public.users Tabelle eintragen mit role='admin'
