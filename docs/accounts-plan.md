# Plan: idoLED accounts and profiles, iOS first

## Context

Today everything a fan makes (saved signs, current draft, settings) lives only in one browser's storage. Change phone, clear Safari or reinstall, and it's gone. Accounts give each fan a **private profile** that backs up their signs and settings and syncs them across devices. The iOS app comes first, so every decision below has to pass App Store review and work inside a Capacitor iOS app built from the same web code.

Decisions so far:
- **Sign-in:** Apple, Google, and a 6-digit email code.
- **Profiles:** private (no public profiles, so no moderation work yet).
- **Backend:** Supabase.
- **Translation:** out of scope (likely to be removed separately).

Principles:
1. **The account is optional.** Everything works signed out, exactly as now, including offline at the venue. Apple rejects apps that require sign-in for features that don't need an account (guideline 5.1.1), and fans won't want sign-up friction at a concert.
2. **Local-first.** The phone's own copy stays the source of truth during use. Sync happens in the background whenever there's a connection, and never blocks holding up a sign.
3. **Group links never need an account.** Friends join by QR code, as today.

## Prerequisites (your accounts; I can't create these)

| Item | Why | Notes |
|---|---|---|
| Apple Developer Program ($99/yr) | iOS app, Sign in with Apple | App ID with the "Sign in with Apple" capability, a Services ID (for web) and a Sign in with Apple key |
| A Mac with Xcode | Building the iOS app | This cloud session can write the code but cannot build or run iOS. Alternatives: Xcode Cloud or Codemagic |
| Supabase project | Accounts + database | Free tier is enough to start |
| Google Cloud OAuth client IDs | Google sign-in | One iOS client and one web client |
| Vercel project + a domain | Sign-in redirect URLs, universal links for group links | Hosting has to be settled before auth can be finished |
| Email sender (e.g. Resend) | Email codes | Supabase's built-in email only allows a few messages per hour, which is fine for testing but not for launch |

## Data model (Supabase Postgres)

```sql
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  prefs jsonb not null default '{}',   -- default sign look, flip, etc.
  updated_at timestamptz not null default now()
);

create table signs (
  user_id uuid not null references auth.users on delete cascade,
  id text not null,                    -- the app's existing Banner.id, so signs can be made offline
  text text not null check (char_length(text) <= 120),
  style jsonb not null,
  position int not null default 0,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,              -- soft delete, so deletions sync to other devices
  primary key (user_id, id)
);
-- Row-level security on both tables: a user can only read/write rows where user_id = auth.uid().
-- delete_my_account(): SECURITY DEFINER function that deletes auth.users where id = auth.uid() (cascades).
-- A trigger creates the profiles row on sign-up.
```

The SQL lives in `supabase/migrations/` in the repo.

## Sync design

- **Signed out:** no change from today.
- **First sign-in on a device:** upload this device's saved signs and merge them into the account. Duplicates are matched on text + style. Then pull the account's signs. Nobody loses what they made before signing up.
- **On every change** (save, edit, delete, reorder): write locally right away, as now, then queue an upsert to Supabase. The queue is retried when the app regains focus or the connection comes back.
- **Pull** on app start and when the app regains focus: fetch rows where `updated_at > lastPulledAt`. Conflicts resolve by last write wins on `updated_at`.
- **Validation:** everything coming from the server passes through the existing `sanitizeBanner` / `sanitizeStyle` in `src/core/store.ts`, exactly like local data.
- **Sign out:** keep the signs on the device (no surprise data loss) and stop syncing.
- **Delete account:** removes all server data; local signs stay on the device.

## Code changes

**1. Storage layer** (`src/core/store.ts`)
- Put storage behind a small `Storage` interface (get/set/remove, async).
- Web implementation: `localStorage`.
- iOS implementation: `@capacitor/preferences`. iOS can wipe a web view's localStorage when the device is low on space, which would silently lose signs.
- Keep the existing keys (`idoled.draft.v1`, `idoled.saved.v1`) so nothing already saved is lost.
- Add `updatedAt` and `deletedAt` to `Banner` in `src/core/types.ts`. `sanitizeBanner` fills them in for old saves.

**2. Auth and sync modules** (new)
- `src/account/supabase.ts`: Supabase client. Its session is stored through the same `Storage` interface. Configured with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; both are public by design, because row-level security protects the data.
- `src/account/auth.ts`:
  - `signInWithApple()`, `signInWithGoogle()`, `sendEmailCode(email)`, `verifyEmailCode(email, code)`, `signOut()`, `deleteAccount()`.
  - On iOS, Apple and Google use the native sign-in sheets (`@capgo/capacitor-social-login`), then pass the token to `supabase.auth.signInWithIdToken`.
  - On the web they use Supabase's redirect flow.
  - Email always uses a typed code rather than a magic link, which avoids deep-link problems inside the app.
- `src/account/sync.ts`: queue, push, pull, first-sign-in merge, last-sync status. It is written against an interface, so tests can use a fake server.
- The device-specific sign-in pieces sit next to the existing swaps in `src/platform.ts`, keeping all native-vs-web code in one place.

**3. UI**
- Header: an account button (avatar or "Sign in") in `src/main.ts`.
- New `src/ui/account.ts` view:
  - **Signed out:** "Back up your signs" with Continue with Apple / Google / Email.
  - **Email flow:** enter email, then a 6-digit code screen.
  - **Signed in:** display name (editable), sign-in method, "Backed up · 2 min ago" / "Waiting for connection", Sign out, Delete account. Delete needs a typed confirmation and is required by App Store rule 5.1.1(v).
- `src/ui/saved.ts`: a one-line, dismissible nudge to sign in and back up, shown only when the user has saved signs and is signed out.
- Hook sync into the existing `App.setBanner` / `App.setSaved` in `src/ui/kit.ts` and `src/main.ts`, so views don't change.

**4. iOS app** (Capacitor, following the README's existing plan)
- `npx cap add ios`. App ID `com.<you>.idoled`. Build with `VITE_PUBLIC_URL` set to the real domain, so group links never point at the app's internal address.
- Native swaps in `src/platform.ts`:
  - `@capacitor-community/keep-awake` replaces the browser's wake lock.
  - A brightness plugin sets maximum brightness while a sign is up and restores it afterwards.
  - `@capacitor/screen-orientation` locks rotation properly.
- **Universal links:** serve `/.well-known/apple-app-site-association` from Vercel, so scanning a group QR code opens idoLED if it's installed and the website otherwise. The app reads the `#g=` code from the opened link.
- The offline service worker is skipped inside the native app, since its files already ship in the app.

**5. App Store readiness checklist**
- Sign in with Apple offered alongside Google (rule 4.8).
- Account deletion inside the app (5.1.1(v)).
- The app is fully usable without an account.
- Privacy policy page on the site. App Privacy label: email, user ID, user content (signs); used for app functionality only; no tracking.
- Screenshots, app icon at 1024px (generated from the existing `public/icons/icon.svg`), age rating.

## Order of work (steps 1–3 done in code; see "Status" below)

1. **Storage interface and Banner timestamps.** No visible change; existing tests keep passing.
2. **Supabase schema + RLS, and the auth module on the web:** Apple (web), Google (web), email code. The account screen.
3. **Sync:** merge, push queue, pull, status.
4. **iOS shell:** Capacitor project, native sign-in, Preferences storage, keep-awake, brightness, universal links. This step needs your Mac to build and run.
5. **App Store checklist and TestFlight build.**

Steps 1–3 can be built and tested in this environment. Real Apple and Google sign-in needs your accounts from the prerequisites table.

## Verification

- **Unit tests (vitest):**
  - Merge: duplicates, tombstones, last write wins.
  - Push queue retries while offline.
  - Old saves without timestamps still load.
  - All of these run against a fake server; no real accounts needed.
- **Database security:** with the Supabase CLI or a test project, user A cannot read or write user B's signs, and `delete_my_account()` removes everything for that user only.
- **Browser (Playwright):**
  - The signed-out app behaves exactly as today.
  - Email-code sign-in works against a Supabase test project.
  - A sign saved on "device 1" appears on "device 2" (two browser contexts).
  - A deletion syncs.
  - Going offline mid-edit, then back online, catches up.
- **On iPhone (your Mac/TestFlight):**
  - Apple and Google native sign-in.
  - Signs survive an app restart and a reinstall-plus-sign-in.
  - Scanning a group QR code opens the app.
  - The screen stays on and goes to full brightness while a sign is up.
  - Delete account works.

## Not in this plan
- Public profiles, sharing signs with other fans.
- Android app (the same code later; Google sign-in is already included).
- Paid features.
- Translation changes.

## Status

- **Done:** storage interface and timestamps; database migration (`supabase/migrations/0001_accounts.sql`); email-code sign-in; account screen (name, sync status, sign out, delete account); sync (merge, tombstones, order, retries).
- **Changed from the plan:** sign order is one list on the profile (`profiles.sign_order` + `order_updated_at`) instead of a `position` per sign, so moving a sign doesn't rewrite every row. Times are millisecond numbers from the device. Account deletion is a database function (`delete_my_account`), so no server function or service key is needed.
- **Waiting on you:** run the migration; add `{{ .Token }}` to the email templates; Apple and Google sign-in (needs the developer accounts).
- **Next:** iOS shell (step 4). Note for then: when a Sign in with Apple user deletes their account, Apple also expects the app to revoke their Apple token.
