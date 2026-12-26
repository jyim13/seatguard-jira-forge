# SeatGuard — 무료 샌드박스 배포 & Atlassian Marketplace 출시 가이드

이 문서는 완성된 `seatguard-forge` MVP를 **비용 $0(무료 샌드박스 + Forge 무료 구간)**으로 실제 Jira Cloud에 설치·테스트하고, **Atlassian Marketplace** 정식 심사까지 통과하기 위한 실행 매뉴얼입니다.

---

## 1. 무료 Jira Cloud 개발자 샌드박스 개설 (비용 $0)
1. 브라우저에서 `https://go.atlassian.com/cloud-dev` 접속 후 Atlassian 계정으로 로그인합니다.
2. **Jira Cloud** 무료 개발자 사이트(예: `https://your-sandbox.atlassian.net`)를 생성합니다.
3. Atlassian API 토큰 생성: `https://id.atlassian.com/manage-profile/security/api-tokens` 에서 **Create API token**으로 CLI 로그인용 토큰을 발급받습니다.

---

## 2. 로컬 빌드·배포·설치 명령어 (Windows PowerShell 기준)

> **사전 필수 조건 (Node.js 버전):**  
> `@forge/cli@16.1.0`은 **Node.js `^22.23.4`, `^24.22.1`, 또는 `>=26.12.1`**을 요구합니다. 현재 PC에 `v24.19.0`이 설치되어 있다면 `forge login` / `register` / `deploy` / `lint` / `eligibility` 실행 전에 Node.js를 **`v24.22.1` 이상** (또는 `v22.23.4+` LTS)으로 업데이트하세요 (`winget upgrade OpenJS.NodeJS.LTS` 또는 nodejs.org).  
> 참고로 현재 Node 버전에서도 `npm.cmd test` 및 `npm.cmd run validate:manifest`(`@forge/manifest` 공식 스키마 검증)는 즉시 실행할 수 있습니다.

> **중요:** 이 PC의 PowerShell 실행 정책상 `npm` / `npx` 대신 **`npm.cmd`** / **`npx.cmd`** 를 사용하세요.

```powershell
cd "d:\수익형 자동화 모델 개발\생태계_기생형_마이크로SaaS\seatguard-forge"

# 1. 의존성 설치 및 단위 테스트 / 매니페스트 검증 확인
npm.cmd install
npm.cmd test
npm.cmd run validate:manifest

# 2. (Node.js 24.22.1+ 업데이트 후) Forge CLI 전체 린트 및 Atlassian 로그인
npx.cmd forge lint
npx.cmd forge login

# 3. 앱 최초 등록 (manifest.yml의 placeholder app.id가 실제 UUID로 자동 교체됨)
npx.cmd forge register

# 4. Atlassian 클라우드 개발 환경에 배포
npx.cmd forge deploy

# 5. 내 무료 샌드박스 Jira 사이트에 설치
npx.cmd forge install

# 6. "Runs on Atlassian" (Zero External Egress) 적격 여부 확인
npx.cmd forge eligibility
```

설치가 끝나면 Jira 관리 화면(`Settings → Apps → SeatGuard — License & MQB Optimizer`)에서 바로 대시보드를 확인할 수 있습니다.

---

## 3. Atlassian Marketplace 파트너 등록 및 심사 통과 체크리스트

### A. 1인 파트너 등록
- **개인사업자(Sole Proprietor / Sole Trader)**로 등록 가능합니다(법인 불필요).
- Atlassian Partner Portal에서 ECOHELP 신원/사업자 인증을 완료한 뒤, 일반 개인 이메일이 아닌 **전용 지원 이메일(예: `support@yourdomain.com`)**과 간단한 지원 정책/SLA 페이지(Cloudflare Pages 무료 호스팅 가능)를 연결합니다.

### B. Privacy & Security 탭 영문 권한 사유서 (복사용 초안)
마켓플레이스 제출 시 각 권한(Scope)마다 250자 이상의 사유를 요구합니다. 아래 문구를 상황에 맞게 다듬어 사용하세요.

- **`read:jira-user`:**
  > SeatGuard reads active Jira group memberships, user account types, and display names solely to identify licensed human users within administrator-selected product-access groups. Service accounts and Atlassian app bots are filtered out automatically, and user attributes are never transmitted outside Atlassian Forge storage.
- **`read:jira-work`:**
  > SeatGuard executes bounded JQL queries (`updated >= -Nd`) via the Jira REST API to determine each user's most recent issue assignment, creation, or comment activity. Issue descriptions, sensitive attachments, and custom field contents are never read, stored, or exported to any external server.
- **`manage:jira-configuration`:**
  > SeatGuard requires group management permission solely to execute explicit administrator-initiated or policy-approved removal of dormant users from selected product-access groups (`/rest/api/3/group/user`), and to perform 1-click seat restoration from the in-app Audit Log. By default, SeatGuard installs in Dry-Run Audit Mode and never modifies groups automatically without explicit administrator opt-in.
- **`storage:app`:**
  > SeatGuard stores administrator policy preferences (selected groups, inactivity threshold, seat cost, MQB renewal day), passive activity timestamps captured by Forge issue triggers, and a local 200-entry audit log strictly inside Atlassian-hosted Forge Key-Value Storage (`@forge/kvs`) with zero external egress.

### C. 심사 거절 방지 필수 확인 (제출 후 철회 불가!)
1. **제출 전 `npx.cmd forge lint` 및 `npx.cmd forge eligibility` 에러 0건 확인** (Forge 앱은 심사 제출 후 취소가 불가능합니다).
2. **`avi:forge:installed:app` 라이프사이클 훅 동작 확인** (이미 `src/index.js`에 구현 완료).
3. **가격 설정:** Atlassian Marketplace 내장 빌링 사용 시 **10명 이하 무료(Free up to 10 users)**는 필수 관례이며, 11명 이상 구간을 월 **$0.60~$0.80 / user**로 설정하면 경쟁 앱(*miniOrange ~$0.90~$1.00*, *External Share ~$2.00*) 대비 명확한 가격 경쟁력을 확보할 수 있습니다.
