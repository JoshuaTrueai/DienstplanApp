# Database Migrations

## So führst du die Migration aus

### 1. Supabase SQL Editor öffnen

1. Gehe zu: **https://supabase.com/dashboard**
2. Wähle dein Projekt: **PPM Planner**
3. Klicke in der linken Sidebar: **SQL Editor**

### 2. Migration ausführen

1. Klicke: **New Query**
2. Kopiere den kompletten Inhalt von `001_initial_schema.sql`
3. Füge ihn in den SQL Editor ein
4. Klicke: **Run** (oder drücke `Ctrl + Enter`)

⏱️ Die Migration dauert ca. 5-10 Sekunden.

### 3. Erfolgreich?

Du solltest sehen:
```
Success. No rows returned
```

### 4. Überprüfen

Gehe zu: **Table Editor** (linke Sidebar)

Du solltest jetzt sehen:
- ✅ organizations
- ✅ users
- ✅ employees
- ✅ shifts
- ✅ shift_assignments

---

## Nächste Schritte

### 1. Ersten Admin User anlegen

Nachdem du dich über die App registriert hast, musst du deinen User zu einem Admin machen:

1. Gehe zu: **SQL Editor**
2. Führe aus:

```sql
-- Ersetze 'deine@email.de' mit deiner echten Email
INSERT INTO public.users (id, organization_id, email, full_name, role)
VALUES (
  (SELECT id FROM auth.users WHERE email = 'deine@email.de'),
  '00000000-0000-0000-0000-000000000001', -- Demo Organization ID
  'deine@email.de',
  'Admin User',
  'admin'
);
```

### 2. Weitere Organizations anlegen

```sql
INSERT INTO public.organizations (name, slug, email)
VALUES (
  'Meine Firma',
  'meine-firma',
  'kontakt@meine-firma.de'
);
```

### 3. Test-Mitarbeiter anlegen

```sql
-- Hole dir erst die organization_id
SELECT id FROM public.organizations WHERE slug = 'demo-restaurant';

INSERT INTO public.employees (
  organization_id,
  first_name,
  last_name,
  email,
  position,
  contract_hours_per_week
) VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Max',
  'Mustermann',
  'max@example.com',
  'Koch',
  40.0
);
```

---

## Migration rückgängig machen (Cleanup)

**⚠️ VORSICHT: Löscht ALLE Daten!**

```sql
DROP TABLE IF EXISTS public.shift_assignments CASCADE;
DROP TABLE IF EXISTS public.shifts CASCADE;
DROP TABLE IF EXISTS public.employees CASCADE;
DROP TABLE IF EXISTS public.users CASCADE;
DROP TABLE IF EXISTS public.organizations CASCADE;
DROP TYPE IF EXISTS user_role;
```

---

## Troubleshooting

### Fehler: "permission denied for schema public"

**Lösung:** Du brauchst Admin-Rechte im Supabase Projekt.

### Fehler: "relation already exists"

**Lösung:** Tabelle existiert bereits. Führe erst Cleanup aus (siehe oben).

### Fehler: "violates foreign key constraint"

**Lösung:** RLS Policies blockieren möglicherweise. Prüfe ob dein User existiert:

```sql
SELECT * FROM auth.users WHERE email = 'deine@email.de';
```
