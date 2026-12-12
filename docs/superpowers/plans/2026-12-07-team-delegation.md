# Team Task Delegation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-team peer-to-peer task delegation with Persian natural-language assignee detection, instant Web Push notifications, read-only recipient tasks with reschedule proposals, and an outbox tracking view.

**Architecture:** Personal tasks remain private in `localStorage` (`karnama.v1`). Team identity, memberships, and delegated tasks live in Cloudflare D1 attached to the existing `reminder-server/worker.js`, which also dispatches instant Web Push notifications. A new `team.js` client module syncs `inbox`/`outbox` into `karnama.team.v1`, merges `inbox` tasks into `work` space alongside personal tasks, and adds tracking and team-management views in `views.js`.

**Tech Stack:** Vanilla HTML/CSS/JS (no bundler), Cloudflare Workers + Cloudflare D1 (`wrangler.toml`), `web-push`, Node.js built-in test runner (`node --test`).

**Spec:** [2026-12-07-team-delegation-design.md](file:///C:/Users/pc13/.gemini/antigravity/scratch/karnama/docs/superpowers/specs/2026-12-07-team-delegation-design.md)

## Global Constraints

- Frontend remains static vanilla HTML/CSS/JS on GitHub Pages with no bundler or framework.
- Existing `ReminderDevice` Durable Object (`/key`, `/schedule`) and all 11 existing Node test files + `storage-failure.test.py` must continue passing.
- Personal tasks never leave `localStorage`; only team memberships and delegated tasks sync to D1.
- Recipient permissions on delegated tasks (`meta.delegated`): strictly read-only (only toggle `done`/`pending` or submit a reschedule proposal); no direct editing, deleting, or one-sided postponing.
- Team v1 lifecycle is limited to creating a team and joining via invite code/link (no leave/remove/rotate-invite).
- Multi-device sessions use `user_tokens` in D1 so recovery/pairing does not revoke existing devices.
- All new client scripts (`team.js`) must be listed in `index.html`, `sw.js` (`FILES`), and `.github/workflows/pages.yml` (`cp`).

## Review Focus

- **Duplicate teammate names across teams:** When a user belongs to multiple teams with same-named members (e.g. `کریمی` in `AI` and `گرافیک`), `assigneeMention` must return all matches so the UI prompts disambiguation instead of silently picking one.
- **Offline delegation attempt:** Creating a task with an assignee while offline or unauthenticated must surface an error and never silently drop or misfile it as a personal task.
- **String/delegated task IDs in `views.js`:** `views.js` currently coerces `const id = +el.dataset.id`, which turns `'del-...'` into `NaN`; `views.js` and `byId()` must handle string delegated IDs safely.
- **Read-only enforcement across all entry points:** Clicking a delegated task in `taskCard`, `advisorHome`, `overdue`, or `decisionReject` must never open `#ov` edit or `#sh-del` for a recipient.
- **GitHub Pages deploy check:** `.github/workflows/pages.yml` verifies every `<script src="...">` in `index.html` is copied to `site/`; missing `team.js` there fails deployment.

---

### Task 1: D1 Schema & Worker Team/Auth/Delegation API

**Files:**
- Create: `reminder-server/schema.sql`
- Modify: `reminder-server/wrangler.toml:1-18`
- Modify: `reminder-server/worker.js:1-166`
- Test: `reminder-server/team.test.cjs`

**Interfaces:**
- Consumes: existing `env.VAPID_PUBLIC_KEY`, `env.VAPID_PRIVATE_KEY`, `env.APP_ORIGIN`, `webPush` in `reminder-server/worker.js`.
- Produces:
  - D1 tables: `users`, `user_tokens`, `push_devices`, `teams`, `team_members`, `delegated_tasks`
  - Endpoints on Worker: `POST /team/auth`, `GET /team/me`, `POST /team/teams`, `POST /team/join`, `POST /team/push`, `GET /team/delegations`, `POST /team/delegations`, `PATCH /team/delegations/:id`, `DELETE /team/delegations/:id`

- [ ] **Step 1: Write failing tests in `reminder-server/team.test.cjs`**
  - Mock an in-memory D1 interface (`prepare().bind().first()/all()/run()`) and `webPush.sendNotification`.
  - Test:
    1. `POST /team/auth` creates user + recovery code + token; `POST /team/auth` with `recoveryCode` returns a new device token while keeping the first token valid (`GET /team/me` works with both).
    2. `POST /team/teams` creates team + `inviteCode`; second user joins via `POST /team/join`; `GET /team/me` lists shared teammates.
    3. `POST /team/push` accepts standard HTTPS endpoints (`https://fcm.googleapis.com/...` and `https://web.push.apple.com/...`).
    4. `POST /team/delegations` creates task in D1 and sends instant Web Push `{type: 'delegation', ...}` to assignee's `push_devices`. Rejects non-members with `403`.
    5. `PATCH /team/delegations/:id`: recipient can toggle `status` (`done`/`pending`) and submit `reschedule` proposal (`rescheduleDate`, `rescheduleTime`, `rescheduleNote`) which pushes to sender, but recipient gets `403` when trying to edit `title`/`date`/`time` directly; sender can update `title`/`date`/`time` and clear reschedule request.
    6. `DELETE /team/delegations/:id`: sender can delete; recipient gets `403`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `node --test reminder-server/team.test.cjs`
  - Expected: FAIL with 404 / missing handlers.

- [ ] **Step 3: Create `reminder-server/schema.sql` and add D1 binding to `reminder-server/wrangler.toml`**
  - Define `users`, `user_tokens`, `push_devices`, `teams`, `team_members`, `delegated_tasks` with indexes on `delegated_tasks(to_user_id)`, `delegated_tasks(from_user_id)`, and `push_devices(user_id)`.
  - Add `[[d1_databases]]` binding `DB` in `wrangler.toml`.

- [ ] **Step 4: Implement `/team/*` routes and instant push helper in `reminder-server/worker.js`**
  - Hash tokens and recovery codes with SHA-256 (`crypto.subtle.digest`).
  - Keep existing `/key` and `/schedule` behavior untouched.
  - Ensure `Access-Control-Allow-Methods` includes `GET, POST, PUT, PATCH, DELETE, OPTIONS`.

- [ ] **Step 5: Run tests and verify pass**
  - Run: `node --test reminder-server/team.test.cjs reminder-server/worker.test.cjs`
  - Expected: PASS (all tests green).

- [ ] **Step 6: Commit**
  - `git add reminder-server/schema.sql reminder-server/wrangler.toml reminder-server/worker.js reminder-server/team.test.cjs`
  - `git commit -m "feat(worker): add D1 schema and team delegation API"`

---

### Task 2: Persian Assignee Mention Parser & Title Cleanup

**Files:**
- Modify: `core.js:478-540`
- Test: `team-nlp.test.js`

**Interfaces:**
- Consumes: `norm()` from `core.js`.
- Produces:
  - `assigneeMention(text, teammates)` returning `{ status: 'none' | 'matched' | 'ambiguous', match: Teammate | null, candidates: Teammate[], matchedText: string }`
  - Updated `titleFrom(text, teammates)` stripping the matched assignee phrase (`برای آقای کریمی`, `برای کریمی`, etc.).

- [ ] **Step 1: Write failing tests in `team-nlp.test.js`**
  - Test `assigneeMention('گزارش هفتگی رو برای آقای کریمی فردا ساعت ۱۰ ثبت کن', teammates)` matches `کریمی` and returns `matchedText`.
  - Test `assigneeMention('طراحی بنر برای موسوی', teammatesWithDuplicate)` returns `status: 'ambiguous'` and both candidates when `موسوی` appears in two teams.
  - Test `assigneeMention('گزارش برای موسوی در تیم گرافیک', teammatesWithDuplicate)` disambiguates to `گرافیک`.
  - Test `titleFrom('گزارش هفتگی رو برای آقای کریمی فردا ساعت ۱۰ ثبت کن', teammates)` returns clean title without `برای آقای کریمی`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `node --test team-nlp.test.js`
  - Expected: FAIL (`assigneeMention is not defined`).

- [ ] **Step 3: Implement `assigneeMention(text, teammates)` and update `titleFrom` in `core.js`**
  - Match prepositions `(?:برای|به|واسه)\s+(?:آقای|خانم|دکتر|مهندس|استاد)?\s*...` against normalized `teammates` display names (longest match first), and optional team qualifiers `(?:توی|در|تیم)\s+<teamName>`.
  - Strip `matchedText` from `titleFrom` when present (keeping `titleFrom(text)` backward-compatible when `teammates` is omitted).

- [ ] **Step 4: Run tests and verify pass**
  - Run: `node --test team-nlp.test.js persian-schedule.test.js`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add core.js team-nlp.test.js`
  - `git commit -m "feat(core): detect teammate mentions in Persian task input"`

---

### Task 3: Client Team State, Sync, Unified Merge & Push Handling

**Files:**
- Create: `team.js`
- Modify: `core.js:256-261,523-548`
- Modify: `index.html:145-153`
- Modify: `sw.js:1-61`
- Modify: `.github/workflows/pages.yml:47-54`
- Test: `team-sync.test.js`

**Interfaces:**
- Consumes: `REMINDER_SERVICE_URL` (or `TEAM_SERVICE_URL` sharing the same base), `S`, `TODAY()`, `byId()`, `esc()`, `fa()`.
- Produces in `team.js`:
  - `TEAM` state (`karnama.team.v1`: `{ user, token, recoveryCode, teams, teammates, inbox, outbox, lastSync }`)
  - `teamAuth(displayName, recoveryCode?)`, `teamCreate(name)`, `teamJoin(inviteCode)`, `syncTeamData()`, `syncTeamPush()`
  - `createDelegation(payload)`, `toggleDelegatedDone(delegationId)`, `proposeDelegatedReschedule(delegationId, { date, time, note })`, `updateDelegation(delegationId, patch)`, `deleteDelegation(delegationId)`
  - `delegatedInboxTasks()` returning Karnama task objects (`id: 'del-' + d.id`, `meta: { domain: 'work', delegated: d }`).

- [ ] **Step 1: Write failing tests in `team-sync.test.js`**
  - Test `delegatedInboxTasks()` converts `TEAM.inbox` items into valid Karnama tasks (`domain: 'work'`, `done: status === 'done'`, `meta.delegated` populated).
  - Test `tasksInSpace()` in `work` space includes both personal `S.tasks` and `delegatedInboxTasks()`, while `home` space excludes delegated tasks.
  - Test `taskChips(t)` renders `از طرف <fromName>` chip for delegated tasks.
  - Test `toggle('del-123', today)` routes to `toggleDelegatedDone('123')` instead of mutating `S.tasks`.
  - Test `createDelegation` throws/returns error when offline (`fetch` fails) without adding a fake local personal task.
  - Test `sw.js` `showReminder` / `push` listener handles `{type: 'delegation', fromName: 'عباسی', title: 'گزارش', teamName: 'AI'}` and calls `showNotification`.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `node --test team-sync.test.js`
  - Expected: FAIL.

- [ ] **Step 3: Implement `team.js` and integrate with `core.js`, `sw.js`, `index.html`, and `.github/workflows/pages.yml`**
  - Add `team.js` before `views.js` in `index.html`, `sw.js` (`FILES`), and `.github/workflows/pages.yml` (`cp`).
  - Update `tasksInSpace()` and `byId()` in `core.js` to support `delegatedInboxTasks()` and string IDs.
  - Update `taskChips(t)` in `core.js` to show `از طرف ...` chip for `t.meta?.delegated`.
  - Update `toggle(id, k)` in `core.js` to delegate `del-*` tasks to `toggleDelegatedDone`.
  - Update `sw.js` `push` handler to display instant notifications for `type === 'delegation'` (and `'delegation-reschedule'` / `'delegation-done'`).

- [ ] **Step 4: Run tests and verify pass**
  - Run: `node --test team-sync.test.js push-reminders.test.js task-spaces.test.js`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add team.js core.js sw.js index.html .github/workflows/pages.yml team-sync.test.js`
  - `git commit -m "feat(team): add client sync, inbox merge, and delegation push handling"`

---

### Task 4: Team Capture UI, Read-Only Recipient & Reschedule Proposal, Tracking & Team Views

**Files:**
- Modify: `index.html:57-67,69-100`
- Modify: `views.js` (render routing, ID coercion `const rawId=el.dataset.id`, `#ov` assignee chip & disambiguation, read-only guard + reschedule proposal picker, `outboxView`, `teamManageView`, `?invite=` URL handling)
- Modify: `style.css`
- Test: `team-ui.test.js`

**Interfaces:**
- Consumes: `TEAM`, `assigneeMention`, `createDelegation`, `proposeDelegatedReschedule`, `updateDelegation`, `deleteDelegation`, `teamAuth`, `teamCreate`, `teamJoin`, `syncTeamData` from `team.js` & `core.js`.
- Produces:
  - Side menu links: `پیگیری ارجاع‌ها` (`S.tab = 10`) and `تیم‌ها` (`S.tab = 11`).
  - Assignee selector chip in `#ov` + disambiguation picker.
  - Read-only enforcement on `meta.delegated` tasks + `پیشنهاد تغییر زمان` modal.

- [ ] **Step 1: Write failing tests in `team-ui.test.js`**
  - Test `views.js` action dispatcher handles string delegated ID `'del-42'` without `NaN`.
  - Test clicking `edit` on a delegated task (`meta.delegated`) opens the read-only detail + "پیشنهاد تغییر زمان" picker instead of `#ov` edit sheet.
  - Test `outboxView()` renders pending and completed delegated tasks, and highlights reschedule proposals with an apply button.
  - Test `teamManageView()` renders registration form when logged out, and team list + invite code + join form when logged in.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `node --test team-ui.test.js`
  - Expected: FAIL.

- [ ] **Step 3: Implement UI updates in `index.html`, `views.js`, and `style.css`**
  - Fix `el.dataset.id` parsing in `views.js` (`const rawId=el.dataset.id, id=/^-?\d+$/.test(rawId)?+rawId:rawId;`).
  - Add assignee chip in `updatePv()` (`#ov`), auto-populating from `assigneeMention()` and allowing manual pick/clear; handle disambiguation when multiple teammates match.
  - In `saveTaskFromSheet()`, if an assignee is selected, call `createDelegation(...)` and show toast on success or error on offline/failure.
  - Enforce read-only for `meta.delegated` in `openSheet`, `decisionRejectPicker`, and `taskCard` edit action, exposing `پیشنهاد تغییر زمان` picker instead.
  - Add `outboxView` (`پیگیری ارجاع‌ها`) and `teamManageView` (`تیم‌ها`) + side menu links + `?invite=` deep-link handling.

- [ ] **Step 4: Run full test suite**
  - Run: `node --test ./*.test.js ./reminder-server/*.test.cjs`
  - Expected: PASS (all existing + new tests green).

- [ ] **Step 5: Commit**
  - `git add index.html views.js style.css team-ui.test.js`
  - `git commit -m "feat(ui): add team assignment, reschedule proposal, tracking and team management views"`
