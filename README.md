# SeatGuard — Jira Cloud License & MQB Optimizer

[![Runs on Atlassian](https://img.shields.io/badge/Runs%20on%20Atlassian-Zero%20External%20Egress-10b981)](https://go.atlassian.com/runs-on-atlassian)
[![Tests](https://img.shields.io/badge/Unit%20Tests-8%2F8%20Passing-34d399)](./test/policy.test.mjs)

**SeatGuard** is a lightweight, zero-egress **Atlassian Forge** app for Jira Cloud administrators that detects dormant licensed users, alerts teams before **Maximum Quantity Billing (MQB)** renewals lock in, and reclaims unused seats safely with **1-click rollback**.

> **Status:** Public Free Beta (source code open for security transparency — zero external servers, zero tracking).

![SeatGuard Dashboard Screenshot](./marketplace-assets/screenshots/01_dashboard.png)

---

## Why SeatGuard?

- **Stop MQB Seat Waste:** Under Maximum Quantity Billing, even a handful of inactive accounts can push your organization into a higher monthly Jira tier. SeatGuard counts down to your billing renewal day and quantifies exact monthly and annual wasted spend (`$`).
- **Dual Native Activity Detection (No Org Admin API Key):** Combines bounded JQL work history (`POST /rest/api/3/search/jql`) with real-time Forge issue/comment triggers stored inside `@forge/kvs`.
- **Safe Dry-Run Audit Mode by Default:** Installs with automatic seat reclamation turned **OFF** so admins can audit first without touching live user access.
- **SCIM / IdP Aware:** Detects directory-locked groups (Okta, Entra ID) on HTTP 400/403 and logs `SCIM_MANAGED_SKIPPED` guidance instead of breaking batch runs.
- **VIP Whitelist & 1-Click Restore:** Protect executives or contractors and undo any seat removal straight from the Audit Log.
- **CFO-Ready CSV Export:** Export complete license audit reports directly inside Jira Administration.

---

## Security & Architecture (Zero External Egress)

SeatGuard declares **no `permissions.external`** entries in `manifest.yml`:
- **100% Atlassian-hosted:** Runs on Atlassian Forge (`nodejs22.x`) using native `@forge/react` UI Kit and `@forge/kvs` storage.
- **No external databases or telemetry:** User names and activity timestamps never leave your Atlassian Cloud tenant.
- **Minimal scopes:**
  - `storage:app` — Stores policy settings, passive activity timestamps, and up to 200 audit log entries.
  - `read:jira-user` — Reads selected product-access group memberships and excludes app bots.
  - `read:jira-work` — Runs bounded `updated >= -Nd` JQL queries to find recent activity timestamps (never reads issue descriptions or attachments).
  - `manage:jira-configuration` — Removes dormant users only when explicitly triggered/opted-in and restores them in 1 click.

---

## Links & Docs

- **Official Website & Pricing:** https://seatguard-app.pages.dev/
- **Support & SLA:** https://seatguard-app.pages.dev/support
- **Privacy Policy:** https://seatguard-app.pages.dev/privacy
- **EULA:** https://seatguard-app.pages.dev/eula
- **Contact:** `inquiryleo20@gmail.com`

### Free Beta Installation Link
> Official Atlassian Forge Sharing 1-click install link: *Pending final `production` redeploy (will be posted here right after sharing is enabled in Atlassian Developer Console).*

---

## Local Development & Verification

```bash
npm install
npm test                    # Runs unit tests in test/policy.test.mjs (Node 22+)
npm run validate:manifest   # Validates manifest.yml via @forge/manifest
npx forge lint              # Official Forge static analysis
```

Built by **Milddino Studio**.
