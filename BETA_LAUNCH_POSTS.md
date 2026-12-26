# SeatGuard — Free Beta Launch Posts (Reddit / Atlassian Community)

발급된 공식 설치 링크(Atlassian Developer Console → Sharing)가 준비되면 아래 `[INSTALL_LINK]` 자리만 교체해 바로 게시하세요.

---

## 1. Reddit (`r/jira` · `r/atlassian`) Post Draft

**Title:** I built a tiny zero-egress Forge app to catch dormant Jira seats before MQB renewal locks in — looking for free beta testers

**Body:**
> Hey Jira admins — I got frustrated seeing teams get bumped into higher Maximum Quantity Billing (MQB) tiers just because a few inactive/departed accounts sat inside `jira-software-users`.
>
> So I built **SeatGuard**, a lightweight **Runs on Atlassian** Forge app (zero external egress, no external servers, no Org Admin API key needed).
>
> **What it does:**
> - Scans your selected product-access groups using bounded JQL history + native Forge issue/comment triggers (automatically ignores app bots).
> - Shows an **MQB renewal countdown** and monthly/annual wasted spend (`$`).
> - Installs in **Dry-Run Audit Mode** by default — nothing is removed unless you explicitly click Reclaim or enable Auto-Reclaim.
> - Skips **SCIM/IdP-managed groups** safely and logs guidance instead of failing the batch.
> - Includes a VIP whitelist, **1-click seat restore** from the Audit Log, and a CFO-ready CSV export.
>
> **Security & Transparency:**
> - Full source code is open on GitHub: https://github.com/jyim13/seatguard-jira-forge
> - Zero external servers (`@forge/kvs` only) — issue descriptions/attachments are never read or stored.
> - Free website / Privacy / EULA / Support: https://seatguard-app.pages.dev/
>
> **Install Free Beta:** `[INSTALL_LINK]`
>
> Looking for 5–10 admins willing to try it in a sandbox or test instance and tell me what's missing or confusing (especially around multi-product groups or reporting). Happy to answer any questions!

---

## 2. Short Comment / Follow-up Reply (for threads complaining about MQB / inactive users)

> If you want a lightweight zero-egress way to catch idle seats before billing locks in, I open-sourced a small Forge app (**SeatGuard**) that defaults to Dry-Run Audit Mode, handles SCIM skips cleanly, and supports 1-click rollback.
> Source: https://github.com/jyim13/seatguard-jira-forge · Site: https://seatguard-app.pages.dev/ · Install Free Beta: `[INSTALL_LINK]`
> Would love any honest feedback!
