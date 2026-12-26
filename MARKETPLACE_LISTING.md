# SeatGuard — Atlassian Marketplace 영문 리스팅 & 심사 제출 패키지

Atlassian Partner Portal (`https://marketplace.atlassian.com/manage/partners`)에 앱을 제출할 때 **그대로 복사·붙여넣기** 할 수 있도록 모든 필드와 규정 준수 답변을 정리한 마스터 문서입니다.

---

## 1. Partner Profile (파트너 프로필)
- **Partner Name (최대 40자):** `Milddino Studio`
- **Partner Logo:** `marketplace-assets/milddino-studio-logo-144x144.png` (144 × 144 px)
- **Partner Description (최대 750자):**
  > Milddino Studio builds lightweight, zero-egress Atlassian Forge apps engineered for Jira Cloud administrators and FinOps teams. All apps run 100% inside Atlassian infrastructure ("Runs on Atlassian") with strict least-privilege scopes and transparent pricing.
- **Support Email:** `inquiryleo20@gmail.com`
- **Support URL:** `https://seatguard-app.pages.dev/support`
- **SLA / Support Hours:** `Monday–Friday, 09:00–18:00 KST (UTC+9), 24-hour initial response SLA`

---

## 2. App Listing Copy (영문 ASO 최적화 리스팅)

- **App Name:** `SeatGuard — License & MQB Optimizer`
- **Tagline / Summary (140자 이내):**
  > Detect dormant Jira users, stop Maximum Quantity Billing (MQB) seat waste, and reclaim unused licenses in 1 click. Runs 100% on Atlassian.
- **App Icon:** `marketplace-assets/seatguard-icon-144x144.png` (또는 `512x512`)
- **Categories:** `Admin Tools`, `IT & Helpdesk`, `Project Management`
- **Target ASO Keywords:** `inactive users`, `license optimizer`, `user management`, `deactivate users`, `MQB`, `seat cleanup`, `audit`

### Key Highlights (3대 핵심 강조 포인트)
1. **Catch Dormant Seats Before MQB Renewal Locks In**
   - Built-in Maximum Quantity Billing (MQB) renewal countdown alerts admins 7 days before peak-seat billing cycles lock, showing exact monthly and annual wasted spend in USD.
2. **Safe by Default: Dry-Run Audit Mode + 1-Click Restore**
   - Installs in non-destructive Dry-Run Audit Mode. Protect VIP/service accounts with whitelists, skip SCIM/IdP-synced groups safely without crashing, and undo any seat removal in 1 click.
3. **100% Runs on Atlassian · Zero External Egress**
   - Zero external servers, zero third-party databases, and zero Org Admin API keys required. Combines bounded JQL history with native Forge activity triggers inside `@forge/kvs`.

### Full Marketplace Description (복사용 본문)
```markdown
### Stop Overpaying for Unused Jira Cloud Licenses

Under Maximum Quantity Billing (MQB), even a few forgotten or inactive accounts can lock your organization into a higher user tier for the next billing cycle. **SeatGuard** gives Jira Administrators a lightweight, zero-egress command center to audit dormant seats, quantify wasted spend, and safely reclaim unused licenses before renewal.

#### What SeatGuard Does
- **Dual Native Activity Detection:** Combines bounded JQL work history (`/rest/api/3/search/jql`) with real-time Forge issue/comment triggers to identify truly inactive users without requiring external Organization Admin API keys.
- **MQB Renewal Countdown & ROI Dashboard:** Tracks your monthly billing day and calculates immediate monthly and annualized savings (`$`) across selected product-access groups.
- **Safe Dry-Run Audit Mode:** Installs with automatic reclamation turned **OFF** by default so you can audit safely first.
- **VIP Whitelist & 1-Click Rollback:** Protect executives or contractors with one click, and restore any reclaimed user back to their exact product-access group from the Audit Log.
- **SCIM / IdP Aware:** Automatically detects directory-locked groups (Okta / Entra ID) and logs `SCIM_MANAGED_SKIPPED` guidance instead of failing batch runs.
- **CFO-Ready CSV Export:** Export complete license audit reports directly from Jira Administration.

#### Security & Architecture
- **Runs on Atlassian Eligible:** 100% Forge-hosted (`nodejs22.x`, `@forge/kvs`) with **zero external egress**.
- **Minimal Data Footprint:** Never reads or stores issue descriptions, attachments, or custom field contents.
```

---

## 3. Pricing Strategy (Paid via Atlassian)
- **Billing Model:** Paid via Atlassian (Atlassian 내장 구독/평가판 빌링 — **첫 $1M 매출까지 수수료 0%**)
- **Free Tier:** **1 – 10 users: $0 (Free)** *(Atlassian Marketplace 관례 준수)*
- **Recommended Paid Tier Matrix (경쟁 앱 ~$0.90~$1.00 대비 가성비 전략):**
  - **11 – 100 users:** **$0.65 / user / month** (월 $7.15 ~ $65.00)
  - **101 – 250 users:** **$0.55 / user / month**
  - **251 – 1,000 users:** **$0.45 / user / month**
  - **Annual Billing:** 2개월 무료 상당(연간 약 17% 할인) 적용 권장

---

## 4. Privacy & Security Tab 복사용 답변서 (심사 거절 방지)

- **Privacy Policy URL:** `https://seatguard-app.pages.dev/privacy`
- **EULA / Terms URL:** `https://seatguard-app.pages.dev/eula`
- **Data Hosting / Storage Location:** `Hosted exclusively on Atlassian Forge Storage (@forge/kvs) within the customer's Atlassian Cloud data residency region. Zero external servers.`
- **External Network Egress:** `None (Zero external egress; eligible for Runs on Atlassian).`
- **Authentication:** `Native Atlassian Forge app invocation context and Jira Cloud REST API v3 asApp() scoped permissions.`

### Scope Justifications (각 250자+ 규정 충족)
- **`read:jira-user`:**
  > SeatGuard reads active Jira group memberships, user account types, and display names solely to identify licensed human users within administrator-selected product-access groups. Service accounts and Atlassian app bots are filtered out automatically, and user attributes are never transmitted outside Atlassian Forge storage.
- **`read:jira-work`:**
  > SeatGuard executes bounded JQL queries (`updated >= -Nd`) via the Jira REST API to determine each user's most recent issue assignment, creation, or comment activity. Issue descriptions, sensitive attachments, and custom field contents are never read, stored, or exported to any external server.
- **`manage:jira-configuration`:**
  > SeatGuard requires group management permission solely to execute explicit administrator-initiated or policy-approved removal of dormant users from selected product-access groups (`/rest/api/3/group/user`), and to perform 1-click seat restoration from the in-app Audit Log. By default, SeatGuard installs in Dry-Run Audit Mode and never modifies groups automatically without explicit administrator opt-in.
- **`storage:app`:**
  > SeatGuard stores administrator policy preferences (selected groups, inactivity threshold, seat cost, MQB renewal day), passive activity timestamps captured by Forge issue triggers, and a local 200-entry audit log strictly inside Atlassian-hosted Forge Key-Value Storage (`@forge/kvs`) with zero external egress.

---

## 5. 최종 마켓플레이스 제출 전 7대 체크리스트
1. [x] `npm.cmd test` & `npx.cmd forge lint` 에러 0건 확인
2. [x] `npx.cmd forge deploy -e production` 및 `npx.cmd forge eligibility -e production` 통과
3. [x] `seatguard-site/` Cloudflare Pages 무료 배포 및 라이브 URL 3종 확인 완료 (`https://seatguard-app.pages.dev/privacy`, `/eula`, `/support`)
4. [x] `seatguard-site/` 내 지원 이메일을 `inquiryleo20@gmail.com`으로 교체 완료
5. [ ] Partner Portal에서 **ECOHELP 신원/사업자 인증(Sole Proprietor 가능)** 완료
6. [ ] `marketplace-assets/`의 `144x144` 아이콘/로고 및 `screenshots/` 업로드
7. [ ] **주의:** Forge 앱은 심사 제출 후 **중도 철회(Withdraw)가 불가**하므로, 위 1~6번을 모두 확인한 뒤 **Submit for Review** 클릭
