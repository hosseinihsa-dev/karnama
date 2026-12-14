# Google Calendar Sync Implementation Plan

> **For agentic workers:** Implement task-by-task with TDD and full verification.

**Goal:** Enable real-time one-way Google Calendar sync (`chika -> Google Calendar` secondary calendar `chika`) for personal and team tasks.

**Architecture:** Cloudflare Worker (`reminder-server/worker.js` + `reminder-server/calendar.js`) handles OAuth 2.0 (`calendar.app.created` + `openid email`), stores encrypted Google refresh/access tokens and the secondary `chika` calendar ID in Cloudflare D1 (`migration-v3.sql`), pushes team delegation mutations directly server-to-server, and accepts personal task sync batches from `team.js` + `core.js`/`views.js`. A static `privacy.html` supports Google Cloud OAuth Consent Screen publishing.

**Tech Stack:** Cloudflare Workers + D1 (`nodejs_compat`), Google Calendar REST API v3 & OAuth 2.0, vanilla JS frontend (`team.js`, `views.js`, `index.html`, `style.css`), Node `node:test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-14-google-calendar-sync-design.md`

## Global Constraints
- Preserve all `localStorage` keys (`karnama.v1`, `karnama.team.v1`, etc.) and existing user data.
- Exempt only `GET /calendar/google/callback` from the `Origin === env.APP_ORIGIN` header check (since browser redirects come from `accounts.google.com`), verifying a signed HMAC `state` token instead.
- Never silently lose personal completed-task calendar history when `today` advances: send `liveIds` of all existing `S.tasks` alongside upserted tasks (`date >= today || rep`) so only deleted tasks are removed from `calendar_event_map` and Google Calendar.
- Gracefully no-op when `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are unset in test/local environments.

---

### Task 1: D1 Schema & Static Privacy Policy
- **Files:** `reminder-server/schema.sql`, `reminder-server/migration-v3.sql` (create), `privacy.html` (create)
- Add `calendar_connections` and `calendar_event_map` tables + indexes.
- Add concise Persian/English privacy policy page at `privacy.html` documenting `calendar.app.created` least-privilege access.

### Task 2: Worker Google Calendar Module (`reminder-server/calendar.js`)
- **Files:** `reminder-server/calendar.js` (create), `reminder-server/worker.js`
- Token encryption helpers (`AES-GCM` using `env.GOOGLE_CLIENT_SECRET` derived key), signed OAuth `state` token (`HMAC-SHA256`), OAuth URL builder, code exchange + refresh token flow.
- Secondary `chika` calendar creation/lookup (`POST /calendars`, `PATCH /users/me/calendarList/{id}` for `#b5da32`).
- `buildGoogleEventResource(item)` handling timed (`+03:30` `Asia/Tehran`, default 30m / `durationMin`), untimed (`All-day` `date` -> `date+1`), `RRULE` recurrence, `✓ ` done prefix + muted `colorId: '8'`, and delegation attribution description.
- `syncDelegationsToGoogleCalendar`, `deleteDelegationCalendarEvent`, `syncPersonalTasksToGoogleCalendar` with payload hash deduplication and `401` token refresh retry + `404`/`410` auto-recreate event if manually deleted in Google Calendar.

### Task 3: Worker HTTP Routes & Delegation Hooks (`reminder-server/worker.js`)
- **Files:** `reminder-server/worker.js`, `reminder-server/calendar-sync.test.cjs` (create)
- Routes: `GET /calendar/google/callback`, `GET /calendar/status`, `POST /calendar/google/start`, `POST /calendar/sync`, `DELETE /calendar/connection`.
- Hook delegation create, single PATCH/DELETE, batch PATCH/DELETE (`ctx?.waitUntil` or awaited in tests) to update recipient calendars immediately.
- On initial OAuth connect callback, trigger initial delegation calendar sync for active/today delegations of that user.
- Comprehensive Node tests mocking `fetch` + in-memory SQLite D1 (`calendar-sync.test.cjs`) covering: OAuth start/callback state verification, token encryption, timed vs all-day vs repeating vs done event formatting, delegation create/patch/done/delete + batch sync, personal `liveIds` tombstone deletion vs past done preservation, `401` refresh, and `invalid_grant` revocation handling.

### Task 4: Frontend Sync & Settings UI (`team.js`, `views.js`, `index.html`, `style.css`, `sw.js`, `manifest.json`)
- **Files:** `index.html`, `style.css`, `team.js`, `views.js`, `sw.js`, `manifest.json`, `team-sync.test.js`, `team-ui.test.js`
- Add **"تقویم گوگل (Google Calendar)"** card in `#settings-view` (`index.html`), status display (`#gcal-status`), connect/disconnect/sync buttons (`#gcal-connect`, `#gcal-sync`, `#gcal-disconnect`).
- In `team.js`: auto-provision lightweight user token if needed when connecting Google Calendar, handle `?gcal=connected` / `?gcal=error` query cleanup on load, queue personal sync (`schedulePersonalCalendarSync` debounced 350ms on `save()` and online/focus/initial-connect), send `tasks` (`date >= today || rep`) + `liveIds`.
- Bump cache version & update `team-sync.test.js` + `team-ui.test.js`.

### Task 5: End-to-End Verification, Google Cloud Setup & Cloudflare Worker Deploy
- Run full Node (`node --test ./*.test.js ./reminder-server/*.test.cjs`), Playwright (`.test.py`), and E2E QA checks.
- Set up Google Cloud OAuth credentials + Cloudflare Worker D1 migration + secrets + `wrangler deploy`, and push frontend to GitHub Pages.
