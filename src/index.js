import Resolver from '@forge/resolver';
import {
  DEFAULT_SETTINGS,
  calculateMqbCountdown,
  calculateSavings,
  evaluateLicense,
  evaluateUsers
} from './core/policy.mjs';
import {
  addUserToGroup,
  fetchGroupMembers,
  fetchJiraGroups,
  fetchRecentWorkActivity,
  removeUserFromGroup
} from './services/jiraClient.js';
import {
  getActivityMap,
  getAuditLog,
  getLastScan,
  getSettings,
  recordAudit,
  recordUserActivity,
  saveLastScan,
  saveSettings
} from './services/store.js';

const resolver = new Resolver();
// Set true alongside manifest.yml `app.licensing.enabled: true` when converting to Paid via Atlassian.
const LICENSING_ENFORCED = false;

function checkRequestLicense(req) {
  const license = req?.context?.license;
  const environmentType = req?.context?.environmentType || 'PRODUCTION';
  return evaluateLicense(license, environmentType, LICENSING_ENFORCED);
}

function assertActiveLicense(req) {
  const status = checkRequestLicense(req);
  if (!status.allowed) {
    throw new Error('An active Atlassian Marketplace license or trial is required for SeatGuard.');
  }
  return status;
}

function resolveGroupSelection(settings, allGroups) {
  if (settings.targetGroups.length > 0) {
    const lookup = new Map(allGroups.map((g) => [g.groupId, g]));
    return settings.targetGroups
      .map((id) => lookup.get(id) || { groupId: id, name: id });
  }

  // Fallback heuristic when admin has not picked groups yet
  const defaults = allGroups.filter((g) =>
    /jira-software-users|jira-core-users|jira-servicemanagement-users|jira-users/i.test(g.name)
  );
  return defaults;
}

async function performScan(settingsOverride = null) {
  const settings = settingsOverride || (await getSettings());
  const allGroups = await fetchJiraGroups();
  const targetGroups = resolveGroupSelection(settings, allGroups);

  if (targetGroups.length === 0) {
    return {
      scannedAt: new Date().toISOString(),
      groupsScanned: [],
      summary: {
        licensedCount: 0,
        dormantCount: 0,
        activeCount: 0,
        whitelistedCount: 0,
        monthlyLicensedCost: 0,
        monthlyWaste: 0,
        annualSavings: 0
      },
      users: [],
      warning: 'No target product-access groups selected. Open Policy & MQB Settings to select groups.'
    };
  }

  const memberBatches = await Promise.all(
    targetGroups.map((g) => fetchGroupMembers(g.groupId, g.name))
  );
  const groupMembers = memberBatches.flat();

  const [jqlActivityMap, passiveActivityMap] = await Promise.all([
    fetchRecentWorkActivity(settings.inactivityDays),
    getActivityMap()
  ]);

  const evaluated = evaluateUsers({
    groupMembers,
    jqlActivityMap,
    passiveActivityMap,
    settings
  });

  const scanResult = {
    ...evaluated,
    groupsScanned: targetGroups
  };

  await saveLastScan(scanResult);
  return scanResult;
}

async function removeUserAcrossGroups(user, settings) {
  const results = [];
  const whitelist = new Set(settings.whitelistAccountIds);
  if (whitelist.has(user.accountId)) {
    return [{ ok: false, code: 'WHITELISTED', groupId: '', groupName: '' }];
  }

  for (let i = 0; i < user.groupIds.length; i += 1) {
    const groupId = user.groupIds[i];
    const groupName = (user.groupNames && user.groupNames[i]) || groupId;
    const outcome = await removeUserFromGroup(groupId, user.accountId);
    results.push({ ...outcome, groupId, groupName });

    if (outcome.ok) {
      await recordAudit({
        action: 'RECLAIMED',
        accountId: user.accountId,
        displayName: user.displayName,
        groupId,
        groupName,
        details: `Removed from ${groupName} after ${user.daysInactive} days inactive.`,
        restorable: true
      });
    } else if (outcome.code === 'SCIM_MANAGED') {
      await recordAudit({
        action: 'SCIM_MANAGED_SKIPPED',
        accountId: user.accountId,
        displayName: user.displayName,
        groupId,
        groupName,
        details: `Skipped: ${groupName} is managed by IdP/SCIM. Deactivate in Okta/Entra ID.`,
        restorable: false
      });
    } else {
      await recordAudit({
        action: 'ERROR',
        accountId: user.accountId,
        displayName: user.displayName,
        groupId,
        groupName,
        details: outcome.message,
        restorable: false
      });
    }
  }
  return results;
}

resolver.define('getDashboardState', async (req) => {
  const [settings, groups, lastScan, auditLog] = await Promise.all([
    getSettings(),
    fetchJiraGroups().catch(() => []),
    getLastScan(),
    getAuditLog()
  ]);

  const mqb = calculateMqbCountdown(settings.billingRenewalDay);
  const licenseStatus = checkRequestLicense(req);
  return { settings, groups, lastScan, auditLog, mqb, licenseStatus };
});

resolver.define('saveSettings', async (req) => {
  assertActiveLicense(req);
  const saved = await saveSettings(req?.payload?.settings || {});
  await recordAudit({
    action: 'POLICY_UPDATED',
    details: `Inactivity ${saved.inactivityDays}d, Seat $${saved.seatCostMonthly}/mo, Auto-reclaim: ${saved.autoReclaimEnabled ? 'ON' : 'OFF'}`
  });

  const mqb = calculateMqbCountdown(saved.billingRenewalDay);
  return { settings: saved, mqb };
});

resolver.define('runScanNow', async (req) => {
  assertActiveLicense(req);
  const settings = await getSettings();
  const scan = await performScan(settings);

  await recordAudit({
    action: 'SCAN_COMPLETED',
    details: `Scanned ${scan.summary.licensedCount} seats: ${scan.summary.dormantCount} dormant ($${scan.summary.monthlyWaste}/mo waste).`
  });

  const auditLog = await getAuditLog();
  return { scan, auditLog };
});

resolver.define('reclaimSeat', async (req) => {
  assertActiveLicense(req);
  const accountId = req?.payload?.accountId;
  if (!accountId) throw new Error('accountId is required.');

  const [settings, lastScan] = await Promise.all([getSettings(), getLastScan()]);
  const user = lastScan?.users?.find((u) => u.accountId === accountId);
  if (!user) throw new Error('User not found in latest scan. Run a fresh scan first.');

  const outcomes = await removeUserAcrossGroups(user, settings);
  const anyRemoved = outcomes.some((o) => o.ok);

  if (anyRemoved && lastScan) {
    const remainingUsers = lastScan.users.filter((u) => u.accountId !== accountId);
    const dormantCount = remainingUsers.filter((u) => u.status === 'DORMANT').length;
    const activeCount = remainingUsers.filter((u) => u.status === 'ACTIVE').length;
    const whitelistedCount = remainingUsers.filter((u) => u.status === 'WHITELISTED').length;
    const savings = calculateSavings(remainingUsers.length, dormantCount, settings.seatCostMonthly);

    await saveLastScan({
      ...lastScan,
      users: remainingUsers,
      summary: {
        ...savings,
        activeCount,
        whitelistedCount
      }
    });
  }

  return {
    outcomes,
    lastScan: await getLastScan(),
    auditLog: await getAuditLog()
  };
});

resolver.define('reclaimAllDormant', async (req) => {
  assertActiveLicense(req);
  const [settings, lastScan] = await Promise.all([getSettings(), getLastScan()]);
  if (!lastScan || !Array.isArray(lastScan.users)) {
    throw new Error('No scan data found. Run a scan first.');
  }

  const eligible = lastScan.users
    .filter((u) => u.status === 'DORMANT')
    .slice(0, settings.maxReclaimsPerRun);

  let reclaimed = 0;
  let scimSkipped = 0;
  let failed = 0;
  const removedIds = new Set();

  for (const user of eligible) {
    const outcomes = await removeUserAcrossGroups(user, settings);
    if (outcomes.some((o) => o.ok)) {
      reclaimed += 1;
      removedIds.add(user.accountId);
    } else if (outcomes.some((o) => o.code === 'SCIM_MANAGED')) {
      scimSkipped += 1;
    } else {
      failed += 1;
    }
  }

  if (removedIds.size > 0) {
    const remainingUsers = lastScan.users.filter((u) => !removedIds.has(u.accountId));
    const dormantCount = remainingUsers.filter((u) => u.status === 'DORMANT').length;
    const activeCount = remainingUsers.filter((u) => u.status === 'ACTIVE').length;
    const whitelistedCount = remainingUsers.filter((u) => u.status === 'WHITELISTED').length;
    const savings = calculateSavings(remainingUsers.length, dormantCount, settings.seatCostMonthly);

    await saveLastScan({
      ...lastScan,
      users: remainingUsers,
      summary: {
        ...savings,
        activeCount,
        whitelistedCount
      }
    });
  }

  return {
    reclaimed,
    scimSkipped,
    failed,
    lastScan: await getLastScan(),
    auditLog: await getAuditLog()
  };
});

resolver.define('restoreSeat', async (req) => {
  assertActiveLicense(req);
  const { accountId, groupId, groupName, displayName } = req?.payload || {};
  if (!accountId || !groupId) {
    throw new Error('accountId and groupId are required to restore a seat.');
  }

  const result = await addUserToGroup(groupId, accountId);
  if (!result.ok) {
    throw new Error(result.message);
  }

  await recordAudit({
    action: 'RESTORED',
    accountId,
    displayName: displayName || accountId,
    groupId,
    groupName: groupName || groupId,
    details: `1-click restored to ${groupName || groupId}.`,
    restorable: false
  });

  return {
    ok: true,
    auditLog: await getAuditLog()
  };
});

resolver.define('toggleWhitelist', async (req) => {
  assertActiveLicense(req);
  const payload = req?.payload || {};
  const accountId = payload?.accountId;
  if (!accountId) throw new Error('accountId is required.');

  const settings = await getSettings();
  const set = new Set(settings.whitelistAccountIds);
  const wasWhitelisted = set.has(accountId);

  if (wasWhitelisted) {
    set.delete(accountId);
  } else {
    set.add(accountId);
  }

  const saved = await saveSettings({
    ...settings,
    whitelistAccountIds: [...set]
  });

  await recordAudit({
    action: wasWhitelisted ? 'WHITELIST_REMOVED' : 'WHITELIST_ADDED',
    accountId,
    displayName: payload?.displayName || accountId,
    details: wasWhitelisted ? 'Removed from VIP protection list.' : 'Protected from auto-reclaim.'
  });

  // Update cached scan view immediately so UI reflects status change without re-scanning
  const lastScan = await getLastScan();
  if (lastScan?.users) {
    const updatedUsers = lastScan.users.map((u) => {
      if (u.accountId !== accountId) return u;
      if (!wasWhitelisted) return { ...u, status: 'WHITELISTED' };
      const shouldBeDormant = !u.lastActiveAt || u.daysInactive >= saved.inactivityDays;
      return { ...u, status: shouldBeDormant ? 'DORMANT' : 'ACTIVE' };
    });

    const dormantCount = updatedUsers.filter((u) => u.status === 'DORMANT').length;
    const activeCount = updatedUsers.filter((u) => u.status === 'ACTIVE').length;
    const whitelistedCount = updatedUsers.filter((u) => u.status === 'WHITELISTED').length;
    const savings = calculateSavings(updatedUsers.length, dormantCount, saved.seatCostMonthly);

    await saveLastScan({
      ...lastScan,
      users: updatedUsers,
      summary: { ...savings, activeCount, whitelistedCount }
    });
  }

  return {
    settings: saved,
    lastScan: await getLastScan(),
    auditLog: await getAuditLog()
  };
});

export const adminResolver = resolver.getDefinitions();

/**
 * Daily scheduled scan + optional automated seat reclamation when autoReclaimEnabled is true.
 */
export const dailyScanHandler = async (event, context) => {
  const licenseStatus = evaluateLicense(
    context?.license,
    context?.environmentType || 'PRODUCTION',
    LICENSING_ENFORCED
  );
  if (!licenseStatus.allowed) {
    await recordAudit({
      action: 'LICENSE_REQUIRED',
      details: 'Scheduled scan skipped: Atlassian Marketplace license is inactive or expired.'
    });
    return { mode: 'unlicensed', skipped: true };
  }

  const settings = await getSettings();
  const scan = await performScan(settings);

  await recordAudit({
    action: 'SCHEDULED_SCAN',
    details: `Daily scan: ${scan.summary.licensedCount} seats, ${scan.summary.dormantCount} dormant ($${scan.summary.monthlyWaste}/mo waste).`
  });

  if (!settings.autoReclaimEnabled || scan.users.length === 0) {
    return { mode: 'dry-run', dormantCount: scan.summary.dormantCount };
  }

  const eligible = scan.users
    .filter((u) => u.status === 'DORMANT')
    .slice(0, settings.maxReclaimsPerRun);

  let reclaimed = 0;
  for (const user of eligible) {
    const outcomes = await removeUserAcrossGroups(user, settings);
    if (outcomes.some((o) => o.ok)) reclaimed += 1;
  }

  return { mode: 'auto-reclaim', reclaimed };
};

/**
 * Marketplace-required app installation / upgrade lifecycle handler.
 */
export const lifecycleHandler = async (event) => {
  const current = await getSettings();
  if (event?.eventType === 'avi:forge:installed:app') {
    await saveSettings({ ...DEFAULT_SETTINGS, ...current });
    await recordAudit({
      action: 'APP_INSTALLED',
      details: 'SeatGuard initialized in Dry-Run Audit Mode (no seats will be removed automatically).'
    });
  } else {
    await recordAudit({
      action: 'APP_UPGRADED',
      details: 'SeatGuard upgraded cleanly.'
    });
  }
};

/**
 * Passive activity tracker listening to Jira issue and comment events inside Atlassian infrastructure.
 */
export const activityTrackerHandler = async (event) => {
  const nowIso = new Date().toISOString();
  const candidateIds = new Set();

  if (event?.atlassianId) candidateIds.add(event.atlassianId);
  if (event?.comment?.author?.accountId) candidateIds.add(event.comment.author.accountId);
  if (event?.issue?.fields?.assignee?.accountId) candidateIds.add(event.issue.fields.assignee.accountId);

  if (Array.isArray(event?.associatedUsers)) {
    for (const user of event.associatedUsers) {
      if (user?.accountId) candidateIds.add(user.accountId);
    }
  }

  for (const accountId of candidateIds) {
    await recordUserActivity(accountId, nowIso);
  }
};
