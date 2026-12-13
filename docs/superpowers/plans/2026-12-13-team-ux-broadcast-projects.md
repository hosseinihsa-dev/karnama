# Team UX, Natural Persian Parsing, Team Broadcasts & Shared Projects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve first-time invite onboarding, eliminate stale team-list sync gaps, parse bare clock numbers and flexible/partial Persian teammate names, and add whole-team task broadcasts plus team-lead-managed 1-level shared projects.

**Architecture:** Phase 1 (Tasks 1–3) upgrades the Worker with invite preview and `team-joined` pushes, upgrades `core.js` with bare clock & flexible teammate parsing, and wires auto-sync + invite landing UX + `v98` cache bump in `team.js`/`sw.js`/`views.js`. Phase 2 (Tasks 4–5) adds `is_lead`, `team_projects`, and `batch_id`/project columns to Cloudflare D1 + Worker endpoints, then wires grouped outbox cards, team-wide capture with `includeSelf`, lead/project management, and shared project grouping in `core.js`/`team.js`/`views.js`.

**Tech Stack:** Vanilla HTML/CSS/JS (no bundler), Cloudflare Workers + Cloudflare D1 (`wrangler.toml`), `web-push`, Node.js built-in test runner (`node --test`).

**Spec:** [2026-12-13-team-ux-broadcast-projects-design.md](file:///C:/Users/pc13/.gemini/antigravity/scratch/karnama/docs/superpowers/specs/2026-12-13-team-ux-broadcast-projects-design.md)

## Global Constraints

- Frontend remains static vanilla HTML/CSS/JS on GitHub Pages with no bundler or framework.
- All existing Node tests (`node --test ./*.test.js ./reminder-server/*.test.cjs`) and Playwright `.test.py` compatibility (`#project-picker`, `#submit`, `#voice-input`, `#menu-btn`, `file://` safety) must remain intact.
- Non-hour numbers (`۲ روز دیگه`, `۱۷ آذر`, `۱۵ دقیقه`, `فصل ۳`, `صفحه ۱۸`) must never be misclassified as clock times by `readClock`.
- Common Persian task words (`STOPW`, `CATS` keywords) must never trigger false-positive bare teammate matches.
- `teams.created_by` starts with `is_lead = 0` and may appoint multiple leads; only `is_lead = 1` members can create/delete `team_projects`.
- Delegated tasks can only reference `team_projects` belonging to the target `teamId`; deleting a team project clears `project_id`/`project_name`/`project_color` (moving tasks to «بدون پروژه») without deleting tasks.
- Cache version bump (`v=97` -> `v=98`, `karnama-v97` -> `karnama-v98`) must be applied consistently across `index.html`, `manifest.json`, `sw.js`, and `views.js`.

## Review Focus

- **Non-clock numbers in `readClock`:** Inputs like `جلسه 18 آذر`, `2 روز دیگه`, `15 دقیقه پیاده‌روی`, `صفحه 12 را بخوان` must not extract `18:00`, `02:00`, `15:00`, or `12:00`.
- **False-positive bare teammate matching:** If a teammate has a common display name word or short token (`< 3` chars), bare matching must not hijack normal personal tasks; `STOPW` and `CATS` keywords are excluded from bare token matches.
- **Zero-other-member team broadcast:** Sending `toTeam: true` with `includeSelf: false` to a 1-person team must return a clear `400` (`no_other_members`) instead of creating an empty silent success.
- **Deleting a team project referenced by local `S.tasks`:** After `syncTeamData()` removes a deleted team project from `TEAM.teamProjects`, `projectView()` and `catChip()` must gracefully fall back to `بدون پروژه` without crashing.
- **Standalone VM tests (`advisor-countdown.test.js`, `task-spaces.test.js`, `push-reminders.test.js`):** New helpers in `core.js`, `team.js`, `views.js`, and `sw.js` must remain guarded when run in isolation.

---

### Task 1: Phase 1 Worker — Public Invite Preview & Member-Joined Push

**Files:**
- Modify: `reminder-server/worker.js`
- Test: `reminder-server/team.test.cjs`

**Interfaces:**
- Consumes: `teams`, `team_members`, `push_devices`, `sendPushNotification()` in `reminder-server/worker.js`.
- Produces:
  - `GET /team/invite/:code` (no Bearer required; Origin-checked; returns `200 { inviteCode, teamName, memberCount }` or `404 { error: 'invalid_invite_code' }`).
  - Updated `POST /team/join`: when a new member joins (`!existing`), dispatches `sendPushNotification` with `{ type: 'team-joined', teamId, teamName, memberName: user.displayName }` to all other members' `push_devices` (cleaning up `404`/`410` devices).

- [ ] **Step 1: Write failing tests in `reminder-server/team.test.cjs`**
  - Test `GET /team/invite/:code` returns `{ inviteCode, teamName, memberCount }` without requiring `Authorization` and without exposing member names or IDs; invalid code returns `404`.
  - Test `POST /team/join` sends a `'team-joined'` push payload `{ type: 'team-joined', teamId, teamName, memberName }` to the existing team creator/members, and does not push if already a member (`alreadyMember: true`).

- [ ] **Step 2: Run test to verify it fails**
  - Run: `node --test reminder-server/team.test.cjs`
  - Expected: FAIL (`404` on `/team/invite/:code`, no `'team-joined'` push).

- [ ] **Step 3: Implement `GET /team/invite/:code` and `'team-joined'` push in `reminder-server/worker.js`**
  - Route `/team/invite/:code` before auth token check inside `fetch` (still gated by `APP_ORIGIN`).
  - Reuse a shared helper `pushToUserDevices(db, env, userIds, payloadObj)` for both delegations and `team-joined`.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `node --test reminder-server/team.test.cjs reminder-server/worker.test.cjs`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add reminder-server/worker.js reminder-server/team.test.cjs`
  - `git commit -m "feat(worker): add invite preview endpoint and member-joined push"`

---

### Task 2: Phase 1 NLP — Bare Clock Hours & Flexible Persian Teammate Matching

**Files:**
- Modify: `core.js`
- Test: `team-nlp.test.js`, `persian-schedule.test.js`, `task-clock.test.js`

**Interfaces:**
- Consumes: `scheduleDigits`, `STOPW`, `CATS`, `norm` in `core.js`.
- Produces:
  - Updated `readClock(text)` handling bare `0..23` numbers (with `bare: true`), prioritizing explicit `ساعت`/`:MM` tokens over bare numbers, and guarding against quantity/date units and preceding labels.
  - Updated `analyzeAssigneeMention` / `assigneeMention(text, teammates)` supporting `(?:برای|برا|به|واسه)`, common Persian spelling normalization (`ابوال`↔`ابول`, `عبدال`↔`عبدل`), single-token (`>= 3` chars) partial matching with `ambiguous` detection, and guarded preposition-less bare teammate matching.

- [ ] **Step 1: Write failing tests in `team-nlp.test.js` and `persian-schedule.test.js`**
  - In `persian-schedule.test.js`: test `'جلسه هوش مصنوعی 18'` -> `'18:00'`, `'جلسه 4'` -> `'16:00'`, `'گزارش فردا 9'` -> `'09:00'`, while `'18 آذر'`, `'2 روز دیگه'`, `'15 دقیقه مطالعه'`, `'فصل 3'` stay `time: null`.
  - In `team-nlp.test.js`:
    - Test `'گزارش برا کریمی فردا 10'` matches `کریمی`.
    - Test `'فایل برای ابوالفضل فردا'` matches `{ displayName: 'ابولفضل عباسی' }` (spelling variant + first-name partial match).
    - Test `'ابوالفضل گزارش را ارسال کند'` matches without a preposition.
    - Test two teammates sharing `'ابوالفضل'` (e.g. `'ابولفضل عباسی'` and `'ابوالفضل رضایی'`) returns `status: 'ambiguous'` with both candidates.
    - Test common words like `'گزارش برای پروژه'` do not false-match.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test team-nlp.test.js persian-schedule.test.js`
  - Expected: FAIL on new assertions.

- [ ] **Step 3: Implement bare clock parsing and flexible teammate matching in `core.js`**
  - Update `readClock(text)` to do a two-pass scan: first explicit (`ساعت` or `:MM`/`٫MM`/`و نیم`), second bare `0..23` integer tokens excluding adjacent non-clock units/months and preceding non-clock labels.
  - Add Persian spelling canonicalizer (`ابوال`->`ابول`, `عبدال`->`عبدل`, alef/hamza normalization) inside `cleanPersianMention` (preserving span indices for `titleFrom`), add token candidates for tokens `>= 3` chars not in `STOPW`/`BUILTIN_KW`, and run bare name scan when preposition scan finds nothing.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `node --test team-nlp.test.js persian-schedule.test.js task-clock.test.js`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add core.js team-nlp.test.js persian-schedule.test.js`
  - `git commit -m "feat(core): support bare clock hours and flexible Persian teammate matching"`

---

### Task 3: Phase 1 Client & UX — Invite Welcome Flow, Auto-Sync, `'team-joined'` Push & `v98` Cache

**Files:**
- Modify: `team.js`, `sw.js`, `index.html`, `manifest.json`, `views.js`, `style.css`
- Test: `team-sync.test.js`, `team-ui.test.js`

**Interfaces:**
- Consumes: `GET /team/invite/:code`, `'team-joined'` push payload, `syncTeamData()`.
- Produces:
  - `fetchInvitePreview(inviteCode)` and `ensureTeamSync(maxAgeMs = 5000)` in `team.js`.
  - `sw.js` handling `'team-joined'` notifications + `team-sync` message, and bumped `karnama-v98` / `?v=98` across `index.html`, `manifest.json`, `sw.js`, `views.js`.
  - Dedicated invite landing UI in `teamManageView()` (`views.js`) using `S.invitePreview`.
  - Auto-sync on `#menu-teams`, `#menu-outbox`, `openSheet()`, and 15-second active polling while `S.tab === 10 || S.tab === 11`.

- [ ] **Step 1: Write failing tests in `team-sync.test.js` and `team-ui.test.js`**
  - In `team-sync.test.js`: test `fetchInvitePreview('INV-123')` hits `/team/invite/INV-123` without Authorization; test `ensureTeamSync(5000)` skips fetch if `lastSync` is 1s old and fetches if `lastSync` is >5s old or missing; test `sw.js` handles `{ type: 'team-joined', teamName: 'AI', memberName: 'عباسی' }`.
  - In `team-ui.test.js`: test `?invite=INV-123` with no account renders the welcome onboarding card showing the invited team name (`دعوت به تیم`) with a single name field + primary join button and a secondary recovery toggle; test clicking `#menu-teams` or `#menu-outbox` triggers `ensureTeamSync`.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test team-sync.test.js team-ui.test.js`
  - Expected: FAIL.

- [ ] **Step 3: Implement Task 3 changes across `team.js`, `sw.js`, `index.html`, `manifest.json`, `views.js`, `style.css`**
  - Update `?v=97` -> `?v=98` and `karnama-v97` -> `karnama-v98` consistently (`index.html`, `manifest.json`, `sw.js`, `views.js`).
  - Add `fetchInvitePreview` and `ensureTeamSync` in `team.js`.
  - Extend `sw.js` `showDelegationNotification` for `'team-joined'` and post `'team-sync'` to open clients.
  - Update `handleInviteParam`, `teamManageView`, `bindTeamViewEvents`, `#menu-teams`/`#menu-outbox`/`openSheet`, and add the 15s visible-tab polling timer in `views.js`.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `node --test team-sync.test.js team-ui.test.js push-reminders.test.js`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add team.js sw.js index.html manifest.json views.js style.css team-sync.test.js team-ui.test.js`
  - `git commit -m "feat(team): add invite onboarding, auto-sync, team-joined push and v98 cache"`

---

### Task 4: Phase 2 Worker/D1 — Team Leads, Shared 1-Level Projects & Team Broadcasts

**Files:**
- Modify: `reminder-server/schema.sql`, `reminder-server/worker.js`
- Create: `reminder-server/migration-v2.sql`
- Test: `reminder-server/team.test.cjs`

**Interfaces:**
- Consumes: `users`, `teams`, `team_members`, `delegated_tasks`, `pushToUserDevices()` in `reminder-server/worker.js`.
- Produces:
  - D1 schema & migration (`migration-v2.sql`):
    - `team_members.is_lead INTEGER NOT NULL DEFAULT 0`
    - `team_projects (id, team_id, name, color, created_by, created_at)`
    - `delegated_tasks` columns: `batch_id`, `project_id`, `project_name`, `project_color`
  - Endpoints:
    - `PATCH /team/teams/:id/members/:userId` (`{ isLead: boolean }` — `teams.created_by` only)
    - `POST /team/teams/:id/projects` (`{ name, color? }` — `is_lead = 1` only)
    - `DELETE /team/teams/:id/projects/:projectId` (`is_lead = 1` only; clears `project_*` on `delegated_tasks`)
    - `GET /team/me` includes `isLead` on members and `teamProjects: [{ id, teamId, teamName, name, color, createdBy, createdAt }]`
    - `POST /team/delegations` supports `{ toTeam: true, teamId, projectId?, ... }` creating shared `batch_id` rows for all other members (or `400 no_other_members` if none) and validates `projectId` belongs to `teamId`.
    - `PATCH /team/delegations/batch/:batchId` and `DELETE /team/delegations/batch/:batchId` (sender only; updates/deletes all rows in batch and pushes notifications).

- [ ] **Step 1: Write failing tests in `reminder-server/team.test.cjs`**
  - Test `POST /team/teams` adds creator with `isLead: false` (creator is not lead by default), and `PATCH /team/teams/:id/members/:userId` lets creator appoint multiple leads (`isLead: true`), rejecting non-creators with `403`.
  - Test `POST /team/teams/:id/projects` and `DELETE /team/teams/:id/projects/:projectId` allow leads and reject non-leads (even the team creator if `isLead: false`) with `403`; deleting a project clears `projectId`/`projectName`/`projectColor` on referencing `delegated_tasks` without deleting those tasks.
  - Test `POST /team/delegations` with `toTeam: true` creates rows with shared `batchId` for all other team members, sends push to each, rejects cross-team `projectId` with `400`, and rejects 1-member team broadcast with `400 no_other_members`.
  - Test `PATCH /team/delegations/batch/:batchId` and `DELETE /team/delegations/batch/:batchId` update/delete all rows in the batch (sender-only, `403` for non-sender).
  - Test `migration-v2.sql` applies cleanly on top of v1 schema.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `node --test reminder-server/team.test.cjs`
  - Expected: FAIL.

- [ ] **Step 3: Update `schema.sql`, create `migration-v2.sql`, and implement Phase 2 endpoints in `reminder-server/worker.js`**
  - Keep `schema.sql` authoritative for fresh installs and `migration-v2.sql` idempotent/clean for upgrading the live `karnama-team` D1 database.
  - Expose `projectId`, `projectName`, `projectColor`, `batchId` in `formatDelegation()`.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `node --test reminder-server/team.test.cjs reminder-server/worker.test.cjs`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add reminder-server/schema.sql reminder-server/migration-v2.sql reminder-server/worker.js reminder-server/team.test.cjs`
  - `git commit -m "feat(worker): add team leads, shared team projects, and batch team delegations"`

---

### Task 5: Phase 2 Client & UI — Team Broadcasts, Team Leads & Shared Projects

**Files:**
- Modify: `core.js`, `team.js`, `views.js`, `style.css`
- Test: `team-nlp.test.js`, `team-sync.test.js`, `team-ui.test.js`

**Interfaces:**
- Consumes: Task 4 Worker APIs (`PATCH /team/teams/:id/members/:userId`, `POST/DELETE /team/teams/:id/projects`, `toTeam` `POST /team/delegations`, `PATCH/DELETE /team/delegations/batch/:batchId`, `teamProjects` in `GET /team/me`).
- Produces:
  - `core.js`: `teamMention(text, teams)` + `titleFrom(text, teammates, teams)`; `projectMention(text, allProjects)` matching team projects too; `catChip(task)` displaying team project color dot + name (and clearing deleted `meta.teamProject` cleanly).
  - `team.js`: `TEAM.teamProjects`, `teamSetLead(teamId, userId, isLead)`, `teamCreateProject(teamId, name, color)`, `teamDeleteProject(teamId, projectId)`, `createTeamDelegation(payload)` (handles `includeSelf` creating a local `S.tasks` item + delegating to teammates), `updateDelegationBatch(batchId, patch)`, `deleteDelegationBatch(batchId)`, and `syncTeamData()` pruning deleted `meta.teamProject` references from `S.tasks`.
  - `views.js` & `style.css`:
    - `#ov`: team-wide assignee option (`کل تیم <name>`) + `خودم هم هستم` toggle + team project chip & picker (scoped to `teamId` when delegating, or personal + team projects when personal `work` task).
    - `outboxView`: group rows by `batchId` into a single team card showing per-member status + member reschedule proposals + batch edit/delete actions.
    - `teamManageView`: creator controls to toggle `سرتیم` per member; lead controls to add/delete 1-level team projects inside each team card.
    - `projectView`: `پروژه‌های تیمی` section grouping personal and delegated tasks connected to each team project.

- [ ] **Step 1: Write failing tests in `team-nlp.test.js`, `team-sync.test.js`, and `team-ui.test.js`**
  - In `team-nlp.test.js`: test `teamMention('جلسه اسکرام برای تیم هوش مصنوعی فردا 10', teams)` and `titleFrom` stripping `'برای تیم هوش مصنوعی'`.
  - In `team-sync.test.js`: test `teamSetLead`, `teamCreateProject`, `teamDeleteProject`, `createTeamDelegation` (both `includeSelf: false` and `includeSelf: true` adding local `S.tasks` entry), `updateDelegationBatch`, `deleteDelegationBatch`, and pruning deleted `teamProject` from `S.tasks` on `syncTeamData`.
  - In `team-ui.test.js`:
    - Capture sheet picking `کل تیم AI`, toggling `خودم هم هستم`, attaching a team project, and submitting.
    - `outboxView` rendering one grouped card for a 3-member `batchId` with per-member status + batch edit/delete.
    - `teamManageView` showing `سرتیم` toggle for creator and project create/delete for leads (hidden for non-leads).
    - `projectView` grouping both personal and delegated tasks under shared team projects.

- [ ] **Step 2: Run tests to verify failure**
  - Run: `node --test team-nlp.test.js team-sync.test.js team-ui.test.js`
  - Expected: FAIL.

- [ ] **Step 3: Implement Task 5 across `core.js`, `team.js`, `views.js`, `style.css`**
  - Keep standalone VM test guards (`typeof TEAM !== 'undefined'`, `typeof teamMention === 'function'`, etc.) and keep personal project workflows (`#project-picker`, `storage-failure.test.py`, `project-assignment.test.py`) untouched for non-team personal projects.

- [ ] **Step 4: Run full test suite**
  - Run: `node --test ./*.test.js ./reminder-server/*.test.cjs`
  - Expected: PASS (all tests green, 0 failures, 0 skipped).

- [ ] **Step 5: Commit**
  - `git add core.js team.js views.js style.css team-nlp.test.js team-sync.test.js team-ui.test.js`
  - `git commit -m "feat(team): add team broadcasts, team leads, and shared team projects"`
