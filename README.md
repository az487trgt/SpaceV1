# SPACE — Frontend

Minimal shared spaces for activities, conversations, and ideas.

**Stack:** React 18 · TypeScript · Vite · Supabase · Lucide React

---

## Quick start

```bash
npm install
cp .env.example .env.local   # fill in your Supabase credentials
npm run dev
```

The app runs in **Demo Mode** when no Supabase credentials are provided — all data is local and no sign-in is required. Full auth, RLS, and Realtime activate automatically when credentials are present.

---

## Environment variables

Vite requires the `VITE_` prefix. Both variables are **public** (anon key only — never use the service role key here).

| Variable | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase Dashboard → Project Settings → API → `anon` / `public` key |

Create `.env.local` in the project root:

```
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

---

## Connecting your Supabase project

1. **Create a Supabase project** at [supabase.com](https://supabase.com).

2. **Run migrations** in order via the Supabase SQL editor or CLI:
   ```
   supabase/migrations/001_initial_schema.sql
   supabase/migrations/002_rls_policies.sql
   supabase/migrations/003_storage_and_realtime.sql
   supabase/migrations/004_phase2_schema_realtime.sql
   ```

3. **Enable Google OAuth** (optional):
   - Supabase Dashboard → Authentication → Providers → Google
   - Add your Google OAuth Client ID and Secret
   - Set the redirect URL to your app's origin

4. **Configure Storage buckets** (created by migration 003):
   - `space-thumbnails` — Space and Activity Space thumbnails
   - `activity-thumbnails` — Activity Space covers

5. **Enable Realtime** for tables: `messages`, `activity_cards`, `ideas`, `reactions`, `activity_comments`, `space_members`, `space_permissions`, `member_activity_status`, `saved_items`
   - Supabase Dashboard → Database → Replication → enable each table

6. Add your credentials to `.env.local` and restart the dev server.

---

## Features

### Visual identity
Dark Industrial palette: Obsidian · Graphite · Steel · Ivory

### Authentication
- Google OAuth
- Email / password sign-up and sign-in
- Email verification
- Password recovery
- Session persistence and auto-refresh
- Secure sign-out

### Spaces
- Parent Spaces with shared Convo and Activity Spaces
- Activity Space feed (all content) and activities view (structured cards only)
- Icon-only view switcher (feed / activities)
- Compact optional filters: status, creator, date

### My Shelf
- Saved, Catch-up, Done — personal per member
- Activity status is isolated: each member tracks their own progress

### Micro-interactions
- Message entrance animations
- Typing indicator via Supabase Broadcast (never persisted to DB)
- Smooth send feedback
- Skeleton loading states with shimmer
- Animated toast notifications
- Smooth modal and panel transitions
- Scroll-to-latest with unread count
- `prefers-reduced-motion` respected throughout

---

## Demo mode

When no Supabase credentials are set, the app loads demo data locally. Use **Profile** to switch between demo members (AZ, Hazel, Tariq) to test personal status isolation.

---

## Build

```bash
npm run build      # production build to dist/
npm run preview    # preview the production build locally
```
