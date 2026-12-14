# Google Calendar One-Way Sync Design

## Goal
Connect **chika** to Google Calendar with automatic, real-time, one-way synchronization (`chika -> Google Calendar`) for both personal and delegated team tasks, without requiring a VPN during daily use in Iran.

## Approved Behavior & Requirements
1. **Sync Direction & Latency:** One-way (`chika -> Google Calendar`), real-time server push from Cloudflare Worker (`reminder-server/worker.js`) so delegated team tasks and personal tasks appear/update within seconds even when recipients' phones are offline/closed.
2. **Scope of Synced Tasks:** **All** personal tasks, repeating tasks, and received team delegations sync automatically once connected — no manual per-task toggle required.
3. **Target Calendar:** On initial Google OAuth connection, the server creates (or reuses) a dedicated secondary Google Calendar named **`chika`** (`timeZone: 'Asia/Tehran'`, lime `#b5da32` color via CalendarList) using least-privilege sensitive scope `https://www.googleapis.com/auth/calendar.app.created` + `openid email`.
4. **Event Representation:**
   - **Timed task (`time: 'HH:MM'`):** Timed event on `date` from `HH:MM` to `HH:MM + duration` (`meta.durationMin` or default `30` min). Active color inherits `chika` lime.
   - **Untimed task (`time: null`):** Google Calendar all-day event (`start: { date }`, `end: { date: date + 1 day }`).
   - **Repeating task (`rep`):** Single recurring event with `RRULE` (`DAILY`, `WEEKLY`, `MONTHLY`; `her chand saat` mapped to daily summary unless untimed/timed) and `UNTIL` when `until` is set.
   - **Completed task (`done` / `status === 'done'`):** Prefixes summary with `✓ ` and applies muted graphite `colorId: '8'` while keeping the event in history; unmarking removes `✓ ` and restores active styling. Only task **deletion** removes the Google Calendar event.
   - **Delegated team task:** Syncs to the **recipient's** `chika` calendar (only personal tasks + received delegations, honoring Chika privacy). Description includes sender name (`از طرف: ...`), team name (`تیم: ...`), project name, and task note.
5. **Account & Onboarding:** Works in Settings (`#settings-view`) for all users — if a user does not have a team token yet (`!TEAM.token`), clicking **"اتصال به Google Calendar"** silently provisions a lightweight user account via `POST /team/auth`. On initial connect, existing active tasks from today onward (`>= today`), repeating tasks, and open/today delegations sync immediately; older completed/past tasks before today are excluded.
6. **Disconnect & Revoke:** Users can trigger manual re-sync or disconnect cleanly from Settings; Google `invalid_grant` / revoked errors surface cleanly in status without breaking personal or team app usage.
