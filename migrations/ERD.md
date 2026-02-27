# Entity Relationship Diagram (ERD)

## Visualisierung der Datenbank-Struktur

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         MULTI-TENANT ARCHITECTURE                        │
└─────────────────────────────────────────────────────────────────────────┘

                        ┌──────────────────────┐
                        │   ORGANIZATIONS      │
                        ├──────────────────────┤
                        │ id (PK)             │
                        │ name                │
                        │ slug (unique)       │
                        │ email               │
                        │ phone               │
                        │ address             │
                        └──────────┬───────────┘
                                   │
                                   │ 1:N
                   ┌───────────────┼───────────────┐
                   │               │               │
                   ▼               ▼               ▼
      ┌─────────────────┐  ┌─────────────┐  ┌─────────────┐
      │     USERS        │  │  EMPLOYEES  │  │   SHIFTS    │
      ├─────────────────┤  ├─────────────┤  ├─────────────┤
      │ id (PK,FK)      │  │ id (PK)     │  │ id (PK)     │
      │ org_id (FK)     │  │ org_id (FK) │  │ org_id (FK) │
      │ email           │  │ user_id (FK)│  │ title       │
      │ full_name       │  │ first_name  │  │ shift_date  │
      │ role (enum)     │  │ last_name   │  │ start_time  │
      │ is_active       │  │ position    │  │ end_time    │
      └────────┬────────┘  │ emp_number  │  │ required_n  │
               │           │ hourly_rate │  │ created_by  │
               │           └──────┬──────┘  └──────┬──────┘
               │                  │                │
               │ Optional         │                │
               │ 1:1              │                │
               └──────────────────┘                │
                                                   │
                                   ┌───────────────┼───────────────┐
                                   │               │               │
                                   │               │               │
                                   │               ▼               │
                                   │    ┌────────────────────┐    │
                                   │    │ SHIFT_ASSIGNMENTS  │    │
                                   │    ├────────────────────┤    │
                                   │    │ id (PK)            │    │
                                   │    │ org_id (FK)        │    │
                                   └───►│ employee_id (FK)   │◄───┘
                                        │ shift_id (FK)      │
                                        │ status             │
                                        │ assigned_by (FK)   │
                                        │ confirmed_at       │
                                        └────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│                              AUTH.USERS (Supabase)                       │
│  id, email, encrypted_password, created_at                              │
│                                                                          │
│  Connected via: users.id → auth.users.id (Foreign Key)                 │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Beziehungen

### 1:N Beziehungen

| Parent | Child | Beschreibung |
|--------|-------|--------------|
| `organizations` | `users` | Eine Org hat viele Users |
| `organizations` | `employees` | Eine Org hat viele Employees |
| `organizations` | `shifts` | Eine Org hat viele Shifts |
| `organizations` | `shift_assignments` | Eine Org hat viele Assignments |
| `employees` | `shift_assignments` | Ein Employee hat viele Assignments |
| `shifts` | `shift_assignments` | Eine Shift hat viele Assignments |
| `users` | `employees` | Ein User kann mit einem Employee verknüpft sein (optional) |

### Cascade Deletes

**Wenn `organizations` gelöscht wird:**
- ✅ Alle `users` werden gelöscht
- ✅ Alle `employees` werden gelöscht
- ✅ Alle `shifts` werden gelöscht
- ✅ Alle `shift_assignments` werden gelöscht

**Wenn `shifts` gelöscht wird:**
- ✅ Alle `shift_assignments` werden gelöscht

**Wenn `employees` gelöscht wird:**
- ✅ Alle `shift_assignments` werden gelöscht

**Wenn `users` gelöscht wird (aus auth.users):**
- ✅ Eintrag in `public.users` wird gelöscht (CASCADE)
- ✅ `employees.user_id` wird auf NULL gesetzt (SET NULL)

---

## Datenfluss

### Neue Organisation anlegen

```
1. INSERT INTO organizations
   ↓
2. User registriert sich (auth.users)
   ↓
3. INSERT INTO users (mit organization_id + role='admin')
   ↓
4. Fertig: User kann sich einloggen
```

### Mitarbeiter hinzufügen

```
1. Admin/Manager logged ein
   ↓
2. INSERT INTO employees (organization_id + Mitarbeiter-Daten)
   ↓
3. Optional: Employee bekommt Login
   ↓
4. Wenn ja: INSERT INTO users (role='employee') + UPDATE employees.user_id
```

### Schicht erstellen und zuweisen

```
1. Manager erstellt Schicht
   INSERT INTO shifts (organization_id + date + times)
   ↓
2. Manager weist Mitarbeiter zu
   INSERT INTO shift_assignments (shift_id + employee_id)
   ↓
3. Employee sieht Schicht in App
   SELECT via RLS Policy
   ↓
4. Employee bestätigt
   UPDATE shift_assignments SET status='confirmed'
```

---

## Indexierung (Performance)

### Primary Keys (automatisch indexiert)
- Alle `id` Felder

### Foreign Keys (wichtig für Joins)
```sql
-- Organizations
idx_organizations_slug

-- Users
idx_users_organization    -- Für Multi-Tenant Filter
idx_users_email           -- Für Login
idx_users_role            -- Für Permission Checks

-- Employees
idx_employees_organization
idx_employees_user
idx_employees_active
idx_employees_name

-- Shifts
idx_shifts_organization
idx_shifts_date           -- Für Kalender-Views
idx_shifts_org_date       -- Composite für optimale Performance

-- Shift Assignments
idx_shift_assignments_organization
idx_shift_assignments_shift     -- "Wer ist in Schicht X?"
idx_shift_assignments_employee  -- "Welche Schichten hat Employee Y?"
idx_shift_assignments_unique    -- Verhindert Duplikate
```

---

## Row Level Security (RLS) Isolation

### So funktioniert Multi-Tenancy

**Jede Query wird automatisch gefiltert:**

```sql
-- User A (Organization 1) führt aus:
SELECT * FROM employees;

-- RLS fügt automatisch hinzu:
WHERE organization_id IN (
  SELECT organization_id FROM users WHERE id = auth.uid()
)

-- User A sieht NUR Employees von Organization 1
-- User B (Organization 2) sieht NUR seine eigenen
```

**Keine manuelle Filterung nötig!** RLS macht es automatisch.

---

## Datentypen & Constraints

### UUID (Universally Unique Identifier)
```sql
id UUID DEFAULT gen_random_uuid()
```
- **Vorteil:** Keine ID-Kollisionen, auch bei verteilten Systemen
- **Format:** `550e8400-e29b-41d4-a716-446655440000`

### ENUM (user_role)
```sql
CREATE TYPE user_role AS ENUM ('admin', 'manager', 'employee');
```
- **Vorteil:** Typensicherheit, kein Tippfehler möglich
- **DB-Level:** PostgreSQL prüft automatisch

### CHECK Constraints
```sql
CHECK (end_time > start_time)
CHECK (required_employees > 0)
CHECK (char_length(name) >= 2)
```
- **Vorteil:** Datenintegrität auf DB-Level
- **Fehler:** Wenn Constraint verletzt, wirft DB Error

---

## Schema Evolution (Zukünftige Erweiterungen)

### Mögliche neue Tabellen

```
shift_templates      -- Wiederkehrende Schicht-Muster
time_off_requests    -- Urlaubsanträge
availability         -- Verfügbarkeit von Employees
notifications        -- In-App Benachrichtigungen
audit_logs           -- Wer hat was wann geändert
payroll              -- Lohnabrechnungen
```

### Migration Best Practices

1. **Nie löschen, immer hinzufügen:**
   ```sql
   -- GUT:
   ALTER TABLE employees ADD COLUMN department TEXT;

   -- SCHLECHT (verliert Daten):
   ALTER TABLE employees DROP COLUMN position;
   ```

2. **Nullable zuerst, dann NOT NULL:**
   ```sql
   -- Schritt 1:
   ALTER TABLE employees ADD COLUMN department TEXT;

   -- Schritt 2 (nach Daten-Migration):
   ALTER TABLE employees ALTER COLUMN department SET NOT NULL;
   ```

3. **Versionierung:**
   ```
   migrations/
   ├── 001_initial_schema.sql
   ├── 002_add_departments.sql
   ├── 003_add_payroll.sql
   ```

---

**Fragen zum ERD?** Siehe `SCHEMA_DOCS.md` für detaillierte Erklärungen.
