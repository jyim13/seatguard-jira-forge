import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  appendAuditEntry,
  calculateMqbCountdown,
  calculateSavings,
  evaluateLicense,
  evaluateUsers,
  generateAuditCsv,
  sanitizeSettings
} from '../src/core/policy.mjs';

test('sanitizeSettings clamps bounds and deduplicates arrays', () => {
  const clean = sanitizeSettings({
    targetGroups: ['grp-1', ' grp-1 ', '', 'grp-2'],
    inactivityDays: 2,
    seatCostMonthly: -10,
    billingRenewalDay: 31,
    autoReclaimEnabled: 1,
    whitelistAccountIds: ['u1', 'u1', 'u2'],
    maxReclaimsPerRun: 999
  });

  assert.deepEqual(clean.targetGroups, ['grp-1', 'grp-2']);
  assert.equal(clean.inactivityDays, 7);
  assert.equal(clean.seatCostMonthly, 0);
  assert.equal(clean.billingRenewalDay, 28);
  assert.equal(clean.autoReclaimEnabled, true);
  assert.deepEqual(clean.whitelistAccountIds, ['u1', 'u2']);
  assert.equal(clean.maxReclaimsPerRun, 200);
});

test('calculateMqbCountdown handles same month, urgent window, and month rollover', () => {
  const urgent = calculateMqbCountdown(20, new Date('2026-12-15T10:00:00Z'));
  assert.equal(urgent.daysRemaining, 5);
  assert.equal(urgent.nextRenewalDate, '2026-12-20');
  assert.equal(urgent.urgency, 'urgent');

  const rollover = calculateMqbCountdown(5, new Date('2026-12-20T00:00:00Z'));
  assert.equal(rollover.nextRenewalDate, '2027-01-05');
  assert.equal(rollover.daysRemaining, 16);
  assert.equal(rollover.urgency, 'normal');

  const dueToday = calculateMqbCountdown(12, new Date('2026-12-12T23:59:00Z'));
  assert.equal(dueToday.daysRemaining, 0);
  assert.equal(dueToday.urgency, 'urgent');
});

test('calculateSavings rounds monthly and annual waste accurately', () => {
  const savings = calculateSavings(100, 12, 8.15);
  assert.equal(savings.monthlyLicensedCost, 815);
  assert.equal(savings.monthlyWaste, 97.8);
  assert.equal(savings.annualSavings, 1173.6);
});

test('evaluateUsers merges JQL and passive trigger activity, respects whitelist, and skips app bots', () => {
  const nowMs = Date.parse('2026-12-12T00:00:00Z');
  const result = evaluateUsers({
    groupMembers: [
      { accountId: 'u-active-jql', accountType: 'atlassian', displayName: 'Alice', groupId: 'g1', groupName: 'jira-software-users' },
      { accountId: 'u-active-trigger', accountType: 'atlassian', displayName: 'Bob', groupId: 'g1', groupName: 'jira-software-users' },
      { accountId: 'u-dormant-old', accountType: 'atlassian', displayName: 'Charlie', groupId: 'g1', groupName: 'jira-software-users' },
      { accountId: 'u-dormant-none', accountType: 'atlassian', displayName: 'Dana', groupId: 'g1', groupName: 'jira-software-users' },
      { accountId: 'u-vip', accountType: 'atlassian', displayName: 'CEO VIP', groupId: 'g1', groupName: 'jira-software-users' },
      { accountId: 'bot-1', accountType: 'app', displayName: 'Automation Bot', groupId: 'g1', groupName: 'jira-software-users' }
    ],
    jqlActivityMap: {
      'u-active-jql': '2026-12-01T00:00:00Z',
      'u-dormant-old': '2026-09-01T00:00:00Z'
    },
    passiveActivityMap: {
      'u-active-trigger': '2026-12-10T00:00:00Z',
      'u-dormant-old': '2026-09-15T00:00:00Z'
    },
    settings: {
      ...DEFAULT_SETTINGS,
      inactivityDays: 60,
      seatCostMonthly: 10,
      whitelistAccountIds: ['u-vip']
    },
    nowMs
  });

  // Bot excluded => 5 licensed human users
  assert.equal(result.summary.licensedCount, 5);
  assert.equal(result.summary.dormantCount, 2);
  assert.equal(result.summary.activeCount, 2);
  assert.equal(result.summary.whitelistedCount, 1);
  assert.equal(result.summary.monthlyWaste, 20);

  const byId = Object.fromEntries(result.users.map((u) => [u.accountId, u]));
  assert.equal(byId['u-active-jql'].status, 'ACTIVE');
  assert.equal(byId['u-active-trigger'].status, 'ACTIVE');
  assert.equal(byId['u-active-trigger'].activitySource, 'trigger');
  assert.equal(byId['u-dormant-old'].status, 'DORMANT');
  assert.equal(byId['u-dormant-old'].lastActiveAt, '2026-09-15T00:00:00.000Z');
  assert.equal(byId['u-dormant-none'].status, 'DORMANT');
  assert.equal(byId['u-vip'].status, 'WHITELISTED');
  assert.equal(byId['bot-1'], undefined);
});

test('evaluateUsers deduplicates multi-group users without double-counting seats', () => {
  const nowMs = Date.parse('2026-12-12T00:00:00Z');
  const result = evaluateUsers({
    groupMembers: [
      { accountId: 'u-multi', accountType: 'atlassian', displayName: 'Multi User', groupId: 'g1', groupName: 'jira-software-users' },
      { accountId: 'u-multi', accountType: 'atlassian', displayName: 'Multi User', groupId: 'g2', groupName: 'jira-core-users' }
    ],
    settings: { ...DEFAULT_SETTINGS, seatCostMonthly: 15 },
    nowMs
  });

  assert.equal(result.summary.licensedCount, 1);
  assert.equal(result.summary.monthlyWaste, 15);
  assert.deepEqual(result.users[0].groupIds, ['g1', 'g2']);
  assert.deepEqual(result.users[0].groupNames, ['jira-software-users', 'jira-core-users']);
});

test('appendAuditEntry prepends newest entry and caps log length', () => {
  let log = [];
  for (let i = 0; i < 205; i += 1) {
    log = appendAuditEntry(log, { action: 'SCAN', details: `run-${i}` }, 200);
  }
  assert.equal(log.length, 200);
  assert.equal(log[0].details, 'run-204');
  assert.equal(log[199].details, 'run-5');
});

test('generateAuditCsv escapes commas and quotes per RFC-4180', () => {
  const csv = generateAuditCsv(
    {
      users: [
        {
          displayName: 'Kim, "Leo"',
          accountId: 'acc-1',
          emailAddress: 'leo@example.com',
          groupNames: ['jira-software-users', 'admins'],
          status: 'DORMANT',
          daysInactive: 75,
          lastActiveAt: null,
          activitySource: 'none',
          monthlySeatCost: 8.15
        }
      ]
    },
    DEFAULT_SETTINGS
  );

  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].startsWith('"Kim, ""Leo""",acc-1,leo@example.com,'));
});

test('evaluateLicense handles free beta, active commercial, trial, expired, and sandbox contexts', () => {
  const freeBeta = evaluateLicense(undefined, 'PRODUCTION', false);
  assert.equal(freeBeta.allowed, true);
  assert.equal(freeBeta.state, 'FREE_BETA');

  const paid = evaluateLicense({ active: true, isEvaluation: false }, 'PRODUCTION', true);
  assert.equal(paid.allowed, true);
  assert.equal(paid.state, 'ACTIVE');

  const trial = evaluateLicense({ active: true, isEvaluation: true, trialEndDate: '2027-01-10' }, 'PRODUCTION', true);
  assert.equal(trial.allowed, true);
  assert.equal(trial.state, 'TRIAL');
  assert.equal(trial.trialEndDate, '2027-01-10');

  const expired = evaluateLicense({ active: false, isEvaluation: true }, 'PRODUCTION', true);
  assert.equal(expired.allowed, false);
  assert.equal(expired.state, 'EXPIRED');

  const prodUnlicensed = evaluateLicense(undefined, 'PRODUCTION', true);
  assert.equal(prodUnlicensed.allowed, false);
  assert.equal(prodUnlicensed.state, 'UNLICENSED');

  const devSandbox = evaluateLicense(undefined, 'DEVELOPMENT', true);
  assert.equal(devSandbox.allowed, true);
  assert.equal(devSandbox.state, 'DEV_SANDBOX');
});
