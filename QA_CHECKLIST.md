# SPACE — Two-Laptop QA Checklist

Run through this on **Laptop A** and **Laptop B** (or one EXE + one browser at localhost:5173).
Note anything weird: error messages, blank screens, missing data, crashes.

## 0. Setup
- [ ] Install `SPACE_0.1.0_x64-setup.exe` fresh on both machines
- [ ] Launch — app opens, no white flash longer than ~1s, window sized correctly
- [ ] Check version behaves same on both

## 1. Auth
- [ ] Sign up with email on Laptop A (check verification flow if enabled)
- [ ] Sign in on Laptop B with a second account
- [ ] Close EXE completely, reopen — still logged in (session persists)
- [ ] Sign out → sign back in
- [ ] Wrong password → sane error message, no crash

## 2. Spaces
- [ ] Create a new Space on A (name, description, thumbnail upload)
- [ ] Space appears on B's discovery/feed after refresh or realtime sync
- [ ] Open the Space — members, activities, convo all load
- [ ] Edit space details as admin → saves, reflects on B

## 3. Invitations (test all three paths)
- [ ] Create invite **link** → open on B (incognito/other browser) → join works
- [ ] Create invite **code** (SPC-XXXXXX) → enter on B → join works
- [ ] **Username invite** → invite B's account directly → B sees invite → accept
- [ ] Revoke an invite → link/code no longer works
- [ ] Join request flow (private space): request → admin approves on A → B gets access

## 4. Real-time sync (both clients in same space)
- [ ] A sends message → appears on B **without refresh**
- [ ] B replies → appears on A
- [ ] Typing indicator shows on the other client while typing
- [ ] Reaction added on A → shows on B
- [ ] Read receipts / cursors update
- [ ] Rapidly switch spaces A↔B a few times → sync keeps working, no duplicates

## 5. Content types
- [ ] Post text message, emoji, long text — renders fine
- [ ] **Edit** a message → shows "edited", content updates on both clients
- [ ] **Delete** a message (admin) → disappears on both clients
- [ ] Create an **Idea** → appears in convo → edit it → delete it (known bug area — verify DB fix applied)
- [ ] Create **activity card**, comment on it, react — syncs both ways
- [ ] Upload **image attachment** → previews on both clients
- [ ] Upload **file attachment** → opens/downloads correctly

## 6. Deletes (known bug area — needs SQL fixes applied first)
- [ ] Admin deletes an Idea → should succeed now (FK cascade fix)
- [ ] Admin deletes a text message → should succeed now (CHECK fix)
- [ ] Delete an activity card → messages referencing it handled cleanly
- [ ] Delete whole Space (danger zone) → everything gone, no errors

## 7. Edge cases
- [ ] Disconnect Wi-Fi mid-session → app shows sane state → reconnect → syncs
- [ ] Two clients edit same message near-simultaneously → last-write wins, no crash
- [ ] Special characters: `<>"'&`, emoji, RTL text in messages/names
- [ ] Very long space name / message — layout doesn't break
- [ ] Rapid clicking on buttons (double-submit) → no duplicate posts

## 8. Admin & permissions
- [ ] Make B a "Special Member" with limited permissions → verify B can't do forbidden actions
- [ ] Remove B from space → B loses access cleanly
- [ ] B (non-admin) tries admin actions → blocked with clear message

## 9. Shelf / personal
- [ ] Save an item → appears in My Shelf → unsave works
- [ ] Mark activity done/pending → state persists across reload

## Report format
For each failure note: **what you did → what happened → expected**. Screenshot if possible.
