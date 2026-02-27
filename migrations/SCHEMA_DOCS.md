# 📊 Datenbank-Schema Dokumentation

## Übersicht

Das Schema implementiert ein **Multi-Tenant System** für Dienstplanverwaltung.

**Kern-Prinzip:**
- Jede Tabelle (außer `organizations`) hat ein `organization_id` Feld
- Row Level Security (RLS) stellt sicher, dass User nur Daten ihrer Organisation sehen
- Rollen-basierte Berechtigungen: Admin, Manager, Employee

---

## 📋 Tabellen

### 1. `organizations`

**Zweck:** Root Entity für Multi-Tenancy. Jede Firma/Organisation ist isoliert.

**Struktur:**
```sql
id                UUID PRIMARY KEY
name              TEXT NOT NULL           -- Firmenname
slug              TEXT UNIQUE NOT NULL    -- URL-freundlicher Name (z.B. "firma-mueller")
email             TEXT                    -- Kontakt-Email
phone             TEXT                    -- Telefon
address           TEXT                    -- Adresse
created_at        TIMESTAMP
updated_at        TIMESTAMP
```

**Wichtige Constraints:**
- `slug` muss unique sein (für URL-Routing)
- `slug` Format: nur Kleinbuchstaben, Zahlen, Bindestriche (`^[a-z0-9-]+$`)
- `name` mindestens 2 Zeichen

**Beispiel:**
```sql
INSERT INTO organizations (name, slug, email)
VALUES ('Restaurant Müller', 'restaurant-mueller', 'info@mueller.de');
```

**RLS Policies:**
- ✅ **SELECT:** User kann nur seine eigene Organisation sehen
- ✅ **UPDATE:** Nur Admins können ihre Organisation updaten
- ❌ **INSERT/DELETE:** Manuell (später Admin-Panel)

---

### 2. `users`

**Zweck:** Erweitert Supabase `auth.users` mit Organisations-Zugehörigkeit und Rollen.

**Struktur:**
```sql
id                UUID PRIMARY KEY → auth.users(id)
organization_id   UUID NOT NULL → organizations(id)
email             TEXT NOT NULL
full_name         TEXT
role              user_role NOT NULL DEFAULT 'employee'  -- admin|manager|employee
is_active         BOOLEAN DEFAULT true
created_at        TIMESTAMP
updated_at        TIMESTAMP
```

**Rollen:**
- **admin:** Volle Kontrolle über Organisation (alles CRUD)
- **manager:** Kann Mitarbeiter und Schichten verwalten
- **employee:** Kann nur eigene Schichten sehen

**Wichtige Constraints:**
- `id` referenziert `auth.users(id)` (CASCADE DELETE)
- `organization_id` referenziert `organizations(id)` (CASCADE DELETE)
- Email Validation: `^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$`

**Beispiel:**
```sql
-- User wird bei Registration automatisch in auth.users angelegt
-- Dann manuell in public.users eintragen:
INSERT INTO users (id, organization_id, email, full_name, role)
VALUES (
  'uuid-von-auth-users',
  'uuid-der-organisation',
  'admin@firma.de',
  'Max Admin',
  'admin'
);
```

**RLS Policies:**
- ✅ **SELECT:** User sehen alle Users in ihrer Organisation
- ✅ **UPDATE:** User können eigenes Profil updaten, Admins alle in ihrer Org
- ✅ **INSERT:** Admins/Managers können neue Users erstellen
- ❌ **DELETE:** Nicht erlaubt via RLS

---

### 3. `employees`

**Zweck:** Mitarbeiter, die Schichten zugewiesen bekommen können.

**Struktur:**
```sql
id                        UUID PRIMARY KEY
organization_id           UUID NOT NULL → organizations(id)
user_id                   UUID → users(id)  -- Optional: Wenn Employee Login hat

first_name                TEXT NOT NULL
last_name                 TEXT NOT NULL
email                     TEXT
phone                     TEXT
position                  TEXT              -- z.B. "Koch", "Kellner"
employee_number           TEXT              -- Personalnummer (unique pro Org)

hire_date                 DATE
contract_hours_per_week   DECIMAL(5,2)      -- z.B. 40.00
hourly_rate               DECIMAL(8,2)      -- Stundenlohn (optional)

is_active                 BOOLEAN DEFAULT true
notes                     TEXT
created_at                TIMESTAMP
updated_at                TIMESTAMP
```

**Unterschied User vs. Employee:**
- **User:** Hat Login-Account (in `auth.users`)
- **Employee:** Mitarbeiter-Datensatz (kann, muss aber nicht einen User Account haben)
- **Verknüpfung:** `user_id` ist optional. Nicht jeder Employee braucht Login.

**Wichtige Constraints:**
- `employee_number` ist unique pro Organisation
- `contract_hours_per_week` und `hourly_rate` müssen >= 0 sein
- Vor- und Nachname mindestens 2 Zeichen

**Beispiel:**
```sql
INSERT INTO employees (
  organization_id, first_name, last_name,
  position, contract_hours_per_week
) VALUES (
  'org-uuid',
  'Anna',
  'Schmidt',
  'Kellnerin',
  30.0
);
```

**RLS Policies:**
- ✅ **SELECT:** Alle User können Employees in ihrer Org sehen
- ✅ **INSERT/UPDATE:** Admins und Managers
- ✅ **DELETE:** Nur Admins

---

### 4. `shifts`

**Zweck:** Schichten/Dienste - definieren Arbeitszeiträume.

**Struktur:**
```sql
id                    UUID PRIMARY KEY
organization_id       UUID NOT NULL → organizations(id)

title                 TEXT NOT NULL         -- z.B. "Frühschicht", "Spätdienst"
description           TEXT

shift_date            DATE NOT NULL         -- Datum der Schicht
start_time            TIME NOT NULL         -- Startzeit (z.B. 08:00)
end_time              TIME NOT NULL         -- Endzeit (z.B. 16:00)

required_employees    INTEGER DEFAULT 1     -- Anzahl benötigter Mitarbeiter
position_required     TEXT                  -- z.B. "Koch" (optional)

created_by            UUID → users(id)
created_at            TIMESTAMP
updated_at            TIMESTAMP
```

**Wichtige Constraints:**
- `end_time` muss nach `start_time` liegen
- `required_employees` muss > 0 sein
- `title` mindestens 2 Zeichen

**Beispiel:**
```sql
INSERT INTO shifts (
  organization_id, title, shift_date,
  start_time, end_time, required_employees, position_required
) VALUES (
  'org-uuid',
  'Frühschicht Küche',
  '2024-02-15',
  '08:00',
  '16:00',
  2,
  'Koch'
);
```

**Use Cases:**
- **Einmalige Schicht:** Datum + Zeit festlegen
- **Wiederkehrende Schichten:** Mehrere Einträge mit unterschiedlichen Daten
- **Offene Schichten:** `required_employees` > 1, mehrere Assignments

**RLS Policies:**
- ✅ **SELECT:** Alle User können Shifts in ihrer Org sehen
- ✅ **INSERT/UPDATE:** Admins und Managers
- ✅ **DELETE:** Nur Admins

---

### 5. `shift_assignments`

**Zweck:** Verknüpfung zwischen Employees und Shifts. Wer arbeitet wann?

**Struktur:**
```sql
id                UUID PRIMARY KEY
organization_id   UUID NOT NULL → organizations(id)

shift_id          UUID NOT NULL → shifts(id)
employee_id       UUID NOT NULL → employees(id)

status            TEXT DEFAULT 'assigned'  -- assigned|confirmed|declined|completed
notes             TEXT

assigned_by       UUID → users(id)         -- Wer hat zugewiesen
assigned_at       TIMESTAMP

confirmed_at      TIMESTAMP                -- Wann hat Employee bestätigt
completed_at      TIMESTAMP                -- Wann war Schicht fertig

created_at        TIMESTAMP
updated_at        TIMESTAMP
```

**Status Flow:**
1. **assigned:** Manager weist Employee zu
2. **confirmed:** Employee bestätigt
3. **declined:** Employee lehnt ab (optional)
4. **completed:** Schicht ist vorbei

**Wichtige Constraints:**
- Ein Employee kann nicht mehrfach der gleichen Schicht zugewiesen werden (UNIQUE)
- Status muss einer der 4 Werte sein

**Beispiel:**
```sql
INSERT INTO shift_assignments (
  organization_id, shift_id, employee_id,
  status, assigned_by
) VALUES (
  'org-uuid',
  'shift-uuid',
  'employee-uuid',
  'assigned',
  'manager-user-uuid'
);
```

**RLS Policies:**
- ✅ **SELECT:**
  - Admins/Managers sehen alle Assignments ihrer Org
  - Employees sehen nur ihre eigenen Assignments
- ✅ **INSERT:** Admins und Managers
- ✅ **UPDATE:**
  - Admins/Managers können alle updaten
  - Employees können ihre eigenen updaten (z.B. Status ändern)
- ✅ **DELETE:** Nur Admins

---

## 🔐 Row Level Security (RLS) Zusammenfassung

### Generelles Prinzip

**Alle Tabellen haben RLS aktiviert.** Das bedeutet:
- SQL Queries werden automatisch gefiltert basierend auf User-Rolle
- User können KEINE Daten anderer Organisationen sehen (Isolation)

### Policy-Logik

Jede Policy prüft:
```sql
-- Beispiel: User in gleicher Organisation?
organization_id IN (
  SELECT organization_id FROM users WHERE id = auth.uid()
)
```

`auth.uid()` gibt die UUID des eingeloggten Users zurück (aus Supabase Auth).

### Rollen-Matrix

| Aktion | Admin | Manager | Employee |
|--------|-------|---------|----------|
| **Organizations** |
| View own org | ✅ | ✅ | ✅ |
| Update org | ✅ | ❌ | ❌ |
| **Users** |
| View all in org | ✅ | ✅ | ✅ |
| Create users | ✅ | ✅ | ❌ |
| Update all | ✅ | ❌ | ❌ |
| Update own | ✅ | ✅ | ✅ |
| **Employees** |
| View all | ✅ | ✅ | ✅ |
| Create | ✅ | ✅ | ❌ |
| Update | ✅ | ✅ | ❌ |
| Delete | ✅ | ❌ | ❌ |
| **Shifts** |
| View all | ✅ | ✅ | ✅ |
| Create | ✅ | ✅ | ❌ |
| Update | ✅ | ✅ | ❌ |
| Delete | ✅ | ❌ | ❌ |
| **Shift Assignments** |
| View all | ✅ | ✅ | ❌ |
| View own | ✅ | ✅ | ✅ |
| Create | ✅ | ✅ | ❌ |
| Update all | ✅ | ✅ | ❌ |
| Update own | ✅ | ✅ | ✅ |
| Delete | ✅ | ❌ | ❌ |

---

## 🔄 Automatische Features

### 1. Auto-Update `updated_at`

Jede Tabelle hat einen Trigger:
```sql
CREATE TRIGGER set_updated_at BEFORE UPDATE ON table_name
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
```

**Bedeutung:** Bei jedem UPDATE wird `updated_at` automatisch auf NOW() gesetzt.

### 2. UUID Auto-Generation

Alle `id` Felder:
```sql
id UUID PRIMARY KEY DEFAULT gen_random_uuid()
```

**Bedeutung:** Du musst keine UUIDs manuell generieren.

### 3. Cascade Deletes

Wenn eine Organization gelöscht wird:
- ✅ Alle zugehörigen Users werden gelöscht
- ✅ Alle Employees werden gelöscht
- ✅ Alle Shifts werden gelöscht
- ✅ Alle Shift Assignments werden gelöscht

**Definiert durch:** `ON DELETE CASCADE` in Foreign Keys

---

## 📊 Indexes

Alle wichtigen Queries sind optimiert:

```sql
-- Organizations
idx_organizations_slug           -- Schnelle Suche per slug

-- Users
idx_users_organization           -- Queries pro Organization
idx_users_email                  -- Login per Email
idx_users_role                   -- Filter nach Rolle

-- Employees
idx_employees_organization       -- Queries pro Organization
idx_employees_active             -- Nur aktive Employees
idx_employees_name               -- Suche nach Name
idx_employees_number_org         -- Unique Personalnummer

-- Shifts
idx_shifts_org_date              -- Dienstplan-Kalender Queries
idx_shifts_position              -- Filter nach Position

-- Shift Assignments
idx_shift_assignments_employee   -- Alle Schichten eines Mitarbeiters
idx_shift_assignments_shift      -- Wer ist in Schicht X
idx_shift_assignments_unique     -- Verhindert Duplikate
```

---

## 🧪 Test-Queries

### User anlegen (nach Registration)

```sql
-- 1. Registriere dich über die App
-- 2. Dann füge User zu public.users hinzu:

INSERT INTO public.users (id, organization_id, email, full_name, role)
SELECT
  id,
  '00000000-0000-0000-0000-000000000001', -- Demo Org
  email,
  'Dein Name',
  'admin'
FROM auth.users
WHERE email = 'deine@email.de';
```

### Kompletter Workflow

```sql
-- 1. Organization
INSERT INTO organizations (name, slug, email)
VALUES ('Test GmbH', 'test-gmbh', 'info@test.de')
RETURNING id;

-- 2. User (nach Registration)
-- siehe oben

-- 3. Employee
INSERT INTO employees (organization_id, first_name, last_name, position)
VALUES ('org-uuid', 'Max', 'Mustermann', 'Koch')
RETURNING id;

-- 4. Shift
INSERT INTO shifts (
  organization_id, title, shift_date, start_time, end_time
) VALUES (
  'org-uuid', 'Frühschicht', '2024-02-20', '08:00', '16:00'
) RETURNING id;

-- 5. Assignment
INSERT INTO shift_assignments (
  organization_id, shift_id, employee_id, assigned_by
) VALUES (
  'org-uuid', 'shift-uuid', 'employee-uuid', 'user-uuid'
);
```

### Dienstplan für Tag abrufen

```sql
SELECT
  s.title,
  s.start_time,
  s.end_time,
  e.first_name || ' ' || e.last_name as employee,
  sa.status
FROM shifts s
LEFT JOIN shift_assignments sa ON sa.shift_id = s.id
LEFT JOIN employees e ON e.id = sa.employee_id
WHERE s.organization_id = 'org-uuid'
  AND s.shift_date = '2024-02-20'
ORDER BY s.start_time;
```

---

## ✅ Nächste Schritte

1. **Migration ausführen** (siehe `README.md`)
2. **Ersten Admin User anlegen**
3. **Backend APIs bauen:**
   - `/api/employees` (CRUD)
   - `/api/shifts` (CRUD)
   - `/api/shift-assignments` (CRUD)
4. **Frontend bauen:**
   - Mitarbeiter-Verwaltung
   - Dienstplan-Kalender
   - Schicht-Zuweisung

---

**Fragen?** Schau in `001_initial_schema.sql` für Details zu jedem Constraint und jeder Policy.
