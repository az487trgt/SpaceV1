# SPACE — Two-Account Smoke Test Checklist

Run against production Supabase before each release / platform build.
Accounts: A (owner) and B (member). Apply all migrations 001–018 first.

## Auth & session
- [ ] Sign up A and B (email confirmation flow works)
- [ ] Sign out / sign in — session restores, no redirect loop
- [ ] Reload mid-session — route restores (Settings/Shelf/Space/Convo)

## Spaces & membership
- [ ] A creates private Space; B requests via invite link AND manual code
- [ ] A sees request in Shelf → Requests → approves → B becomes member
- [ ] Duplicate request handled; already-member rejected
- [ ] Public Space: B requests join → A approves → member
- [ ] Username invite: A invites B by @handle → B accepts in Requests → member

## Convo
- [ ] A sends messages → B sees them WITHOUT sending (Realtime + refresh-on-entry)
- [ ] Unread `+N` badge on card + Convo strip; clears after reading
- [ ] Read receipts: A sees sent → delivered → read progression; "Seen by" lists B

## Activity Spaces
- [ ] Discussion message → feed dot only (no logo chip on parent card)
- [ ] Shared activity → AS logo chip on parent card until detail viewed
- [ ] Per-AS unread isolation; reload persists state

## Media & profile
- [ ] A uploads avatar → B sees it in Convo, member lists, search
- [ ] Avatar persists after reload; removal shows fallback
- [ ] Space cover, activity images, attachments load for both accounts

## Shelf & navigation
- [ ] Shelf badge counts incoming invites + reviewable requests only
- [ ] Back button: Convo→Activities→Spaces; AS→Parent; Detail→origin
- [ ] Slim scrollbar renders; no layout breakage

## Platform builds
- [ ] `VITE_APP_URL` set correctly per environment (invite links work externally)
- [ ] Tauri EXE: sign-in, realtime, uploads, invite links all work
- [ ] Capacitor APK: same checklist + camera/file picker plugins
