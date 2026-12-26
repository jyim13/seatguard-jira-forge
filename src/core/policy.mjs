const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const DEFAULT_SETTINGS = Object.freeze({
  targetGroups: [],
  inactivityDays: 60,
  seatCostMonthly: 8.15,
  billingRenewalDay: 1,
  autoReclaimEnabled: false,
  whitelistAccountIds: [],
  maxReclaimsPerRun: 25
});

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Normalizes and validates policy settings so out-of-range inputs cannot break scheduled scans.
 */
export function sanitizeSettings(raw = {}) {
  const targetGroups = Array.isArray(raw.targetGroups)
    ? [...new Set(raw.targetGroups.map((g) => String(g).trim()).filter(Boolean))]
    : [];

  const whitelistAccountIds = Array.isArray(raw.whitelistAccountIds)
    ? [...new Set(raw.whitelistAccountIds.map((id) => String(id).trim()).filter(Boolean))]
    : [];

  return {
    targetGroups,
    inactivityDays: Math.round(clampNumber(raw.inactivityDays, 7, 365, DEFAULT_SETTINGS.inactivityDays)),
    seatCostMonthly: roundCurrency(clampNumber(raw.seatCostMonthly, 0, 500, DEFAULT_SETTINGS.seatCostMonthly)),
    billingRenewalDay: Math.round(clampNumber(raw.billingRenewalDay, 1, 28, DEFAULT_SETTINGS.billingRenewalDay)),
    autoReclaimEnabled: Boolean(raw.autoReclaimEnabled),
    whitelistAccountIds,
    maxReclaimsPerRun: Math.round(clampNumber(raw.maxReclaimsPerRun, 1, 200, DEFAULT_SETTINGS.maxReclaimsPerRun))
  };
}

/**
 * Calculates days remaining until the next Maximum Quantity Billing (MQB) renewal date in UTC.
 */
export function calculateMqbCountdown(renewalDay, nowDate = new Date()) {
  const safeDay = Math.round(clampNumber(renewalDay, 1, 28, 1));
  const year = nowDate.getUTCFullYear();
  const month = nowDate.getUTCMonth();
  const todayUtc = Date.UTC(year, month, nowDate.getUTCDate());

  let nextRenewalMs = Date.UTC(year, month, safeDay);
  if (nextRenewalMs < todayUtc) {
    nextRenewalMs = Date.UTC(year, month + 1, safeDay);
  }

  const daysRemaining = Math.round((nextRenewalMs - todayUtc) / MS_PER_DAY);
  const urgency = daysRemaining <= 7 ? 'urgent' : daysRemaining <= 14 ? 'warning' : 'normal';

  return {
    renewalDay: safeDay,
    daysRemaining,
    nextRenewalDate: new Date(nextRenewalMs).toISOString().slice(0, 10),
    urgency
  };
}

/**
 * Computes monthly wasted spend and annualized savings from dormant license seats.
 */
export function calculateSavings(licensedCount, dormantCount, seatCostMonthly) {
  const safeLicensed = Math.max(0, Number(licensedCount) || 0);
  const safeDormant = Math.max(0, Math.min(safeLicensed, Number(dormantCount) || 0));
  const safeCost = Math.max(0, Number(seatCostMonthly) || 0);

  const monthlyLicensedCost = roundCurrency(safeLicensed * safeCost);
  const monthlyWaste = roundCurrency(safeDormant * safeCost);
  const annualSavings = roundCurrency(monthlyWaste * 12);

  return {
    licensedCount: safeLicensed,
    dormantCount: safeDormant,
    monthlyLicensedCost,
    monthlyWaste,
    annualSavings
  };
}

function pickLatestTimestamp(isoA, isoB) {
  const msA = isoA ? Date.parse(isoA) : NaN;
  const msB = isoB ? Date.parse(isoB) : NaN;

  if (Number.isFinite(msA) && Number.isFinite(msB)) {
    return msA >= msB
      ? { iso: new Date(msA).toISOString(), ms: msA, source: 'jql' }
      : { iso: new Date(msB).toISOString(), ms: msB, source: 'trigger' };
  }
  if (Number.isFinite(msA)) {
    return { iso: new Date(msA).toISOString(), ms: msA, source: 'jql' };
  }
  if (Number.isFinite(msB)) {
    return { iso: new Date(msB).toISOString(), ms: msB, source: 'trigger' };
  }
  return { iso: null, ms: null, source: 'none' };
}

/**
 * Evaluates all licensed group members against JQL issue history and passive Forge trigger activity.
 */
export function evaluateUsers({
  groupMembers = [],
  jqlActivityMap = {},
  passiveActivityMap = {},
  settings = DEFAULT_SETTINGS,
  nowMs = Date.now()
}) {
  const policy = sanitizeSettings(settings);
  const whitelist = new Set(policy.whitelistAccountIds);
  const userMap = new Map();

  for (const member of groupMembers) {
    if (!member || !member.accountId) continue;
    // Skip Atlassian Connect/Forge app bots and system accounts
    if (member.accountType && member.accountType !== 'atlassian') continue;

    const existing = userMap.get(member.accountId);
    if (existing) {
      if (member.groupId && !existing.groupIds.includes(member.groupId)) {
        existing.groupIds.push(member.groupId);
      }
      if (member.groupName && !existing.groupNames.includes(member.groupName)) {
        existing.groupNames.push(member.groupName);
      }
      continue;
    }

    userMap.set(member.accountId, {
      accountId: member.accountId,
      displayName: member.displayName || 'Unknown User',
      emailAddress: member.emailAddress || '',
      active: member.active !== false,
      groupIds: member.groupId ? [member.groupId] : [],
      groupNames: member.groupName ? [member.groupName] : []
    });
  }

  const users = [];
  let activeCount = 0;
  let dormantCount = 0;
  let whitelistedCount = 0;

  for (const user of userMap.values()) {
    const jqlIso = jqlActivityMap[user.accountId] || null;
    const triggerIso = passiveActivityMap[user.accountId] || null;
    const latest = pickLatestTimestamp(jqlIso, triggerIso);

    const daysInactive = latest.ms === null
      ? policy.inactivityDays
      : Math.max(0, Math.floor((nowMs - latest.ms) / MS_PER_DAY));

    const isWhitelisted = whitelist.has(user.accountId);
    const isDormant = !isWhitelisted && (latest.ms === null || daysInactive >= policy.inactivityDays);

    let status = 'ACTIVE';
    if (isWhitelisted) {
      status = 'WHITELISTED';
      whitelistedCount += 1;
    } else if (isDormant) {
      status = 'DORMANT';
      dormantCount += 1;
    } else {
      activeCount += 1;
    }

    users.push({
      ...user,
      status,
      daysInactive,
      lastActiveAt: latest.iso,
      activitySource: latest.source,
      monthlySeatCost: policy.seatCostMonthly
    });
  }

  // Sort dormant users first by inactivity duration descending
  const statusRank = { DORMANT: 0, ACTIVE: 1, WHITELISTED: 2 };
  users.sort((a, b) => {
    const rankDiff = statusRank[a.status] - statusRank[b.status];
    if (rankDiff !== 0) return rankDiff;
    return b.daysInactive - a.daysInactive || a.displayName.localeCompare(b.displayName);
  });

  const savings = calculateSavings(users.length, dormantCount, policy.seatCostMonthly);

  return {
    scannedAt: new Date(nowMs).toISOString(),
    summary: {
      ...savings,
      activeCount,
      whitelistedCount
    },
    users
  };
}

/**
 * Prepends an audit log entry and caps log length to keep Forge KVS item sizes well below platform limits.
 */
export function appendAuditEntry(existingLog = [], entry, maxEntries = 200) {
  const safeLog = Array.isArray(existingLog) ? existingLog : [];
  const normalized = {
    id: entry.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: entry.timestamp || new Date().toISOString(),
    action: entry.action || 'INFO',
    accountId: entry.accountId || '',
    displayName: entry.displayName || '',
    groupId: entry.groupId || '',
    groupName: entry.groupName || '',
    details: entry.details || '',
    restorable: Boolean(entry.restorable)
  };
  return [normalized, ...safeLog].slice(0, maxEntries);
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports a scan report as an RFC-4180 compliant CSV string for IT / finance review.
 */
export function generateAuditCsv(scanResult, settings = DEFAULT_SETTINGS) {
  const header = [
    'Display Name',
    'Account ID',
    'Email',
    'Groups',
    'Status',
    'Days Inactive',
    'Last Active',
    'Activity Source',
    'Monthly Seat Cost USD'
  ];

  const users = Array.isArray(scanResult?.users) ? scanResult.users : [];
  const rows = users.map((u) => [
    u.displayName,
    u.accountId,
    u.emailAddress,
    (u.groupNames || []).join(' | '),
    u.status,
    u.daysInactive,
    u.lastActiveAt || `No activity in ${settings.inactivityDays}+ days`,
    u.activitySource,
    u.monthlySeatCost ?? settings.seatCostMonthly
  ]);

  return [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n');
}

/**
 * Evaluates Paid-via-Atlassian Marketplace license status across production and sandbox environments.
 */
export function evaluateLicense(license, environmentType = 'PRODUCTION', licensingEnforced = false) {
  const isProd = String(environmentType || 'PRODUCTION').toUpperCase() === 'PRODUCTION';

  if (license == null) {
    if (!licensingEnforced) {
      return {
        allowed: true,
        state: 'FREE_BETA',
        isEvaluation: false,
        trialEndDate: null
      };
    }
    if (!isProd) {
      return {
        allowed: true,
        state: 'DEV_SANDBOX',
        isEvaluation: false,
        trialEndDate: null
      };
    }
    return {
      allowed: false,
      state: 'UNLICENSED',
      isEvaluation: false,
      trialEndDate: null
    };
  }

  const isActive = license.active === true || license.isActive === true;
  const isEvaluation = Boolean(license.isEvaluation);
  const trialEndDate = license.trialEndDate || null;

  if (isActive) {
    return {
      allowed: true,
      state: isEvaluation ? 'TRIAL' : 'ACTIVE',
      isEvaluation,
      trialEndDate
    };
  }

  return {
    allowed: false,
    state: 'EXPIRED',
    isEvaluation,
    trialEndDate
  };
}
