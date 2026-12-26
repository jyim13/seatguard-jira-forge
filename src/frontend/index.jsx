import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  CodeBlock,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Strong,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  Toggle
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { generateAuditCsv } from '../core/policy.mjs';

function statusAppearance(status) {
  switch (status) {
    case 'DORMANT':
      return 'removed';
    case 'WHITELISTED':
      return 'inprogress';
    case 'ACTIVE':
      return 'success';
    case 'RECLAIMED':
      return 'moved';
    case 'SCIM_MANAGED_SKIPPED':
    case 'ERROR':
      return 'removed';
    case 'RESTORED':
      return 'success';
    default:
      return 'default';
  }
}

function formatMoney(val) {
  const num = Number(val) || 0;
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const KpiCard = ({ label, value, hint, tone = 'neutral' }) => (
  <Box
    padding="space.200"
    backgroundColor={tone === 'danger' ? 'color.background.danger' : 'color.background.neutral'}
  >
    <Stack space="space.050">
      <Text>{label}</Text>
      <Heading size="medium">{value}</Heading>
      {hint ? <Text>{hint}</Text> : null}
    </Stack>
  </Box>
);

const App = () => {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const [groups, setGroups] = useState([]);
  const [settings, setSettings] = useState({
    targetGroups: [],
    inactivityDays: 60,
    seatCostMonthly: 8.15,
    billingRenewalDay: 1,
    autoReclaimEnabled: false,
    whitelistAccountIds: [],
    maxReclaimsPerRun: 25
  });
  const [lastScan, setLastScan] = useState(null);
  const [auditLog, setAuditLog] = useState([]);
  const [mqb, setMqb] = useState(null);
  const [licenseStatus, setLicenseStatus] = useState(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const state = await invoke('getDashboardState');
      setGroups(state.groups || []);
      setSettings(state.settings);
      setLastScan(state.lastScan);
      setAuditLog(state.auditLog || []);
      setMqb(state.mqb || null);
      setLicenseStatus(state.licenseStatus || null);
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Failed to load SeatGuard', body: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleScanNow = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke('runScanNow');
      setLastScan(res.scan);
      setAuditLog(res.auditLog || []);
      if (res.scan?.warning) {
        setFeedback({ appearance: 'warning', title: 'Group selection needed', body: res.scan.warning });
      } else {
        setFeedback({
          appearance: 'success',
          title: 'Scan completed',
          body: `Scanned ${res.scan.summary.licensedCount} seats. Found ${res.scan.summary.dormantCount} dormant seats (${formatMoney(res.scan.summary.monthlyWaste)}/mo waste).`
        });
      }
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Scan failed', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleReclaimSingle = async (accountId) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke('reclaimSeat', { accountId });
      setLastScan(res.lastScan);
      setAuditLog(res.auditLog || []);
      const scimBlocked = res.outcomes?.some((o) => o.code === 'SCIM_MANAGED');
      if (scimBlocked) {
        setFeedback({
          appearance: 'warning',
          title: 'Group managed by IdP/SCIM',
          body: 'Atlassian rejected direct removal because this group is synced via SCIM. Deactivate the user in Okta/Entra ID.'
        });
      } else {
        setFeedback({
          appearance: 'success',
          title: 'Seat reclaimed',
          body: 'User removed from product-access group. You can restore anytime in Audit Log.'
        });
      }
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Reclaim failed', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleReclaimAll = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke('reclaimAllDormant');
      setLastScan(res.lastScan);
      setAuditLog(res.auditLog || []);
      setFeedback({
        appearance: res.scimSkipped > 0 || res.failed > 0 ? 'warning' : 'success',
        title: 'Batch reclaim finished',
        body: `Reclaimed: ${res.reclaimed}, SCIM skipped: ${res.scimSkipped}, Failed: ${res.failed}.`
      });
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Batch reclaim failed', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleWhitelist = async (user) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke('toggleWhitelist', {
        accountId: user.accountId,
        displayName: user.displayName
      });
      setSettings(res.settings);
      setLastScan(res.lastScan);
      setAuditLog(res.auditLog || []);
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Whitelist update failed', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreSeat = async (entry) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke('restoreSeat', {
        accountId: entry.accountId,
        groupId: entry.groupId,
        groupName: entry.groupName,
        displayName: entry.displayName
      });
      setAuditLog(res.auditLog || []);
      setFeedback({
        appearance: 'success',
        title: 'Seat restored',
        body: `${entry.displayName} was added back to ${entry.groupName}.`
      });
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Restore failed', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke('saveSettings', { settings });
      setSettings(res.settings);
      setMqb(res.mqb);
      setFeedback({
        appearance: 'success',
        title: 'Policy saved',
        body: `Threshold ${res.settings.inactivityDays}d · Auto-Reclaim: ${res.settings.autoReclaimEnabled ? 'ON' : 'OFF (Dry-Run)'}`
      });
    } catch (err) {
      setFeedback({ appearance: 'error', title: 'Failed to save policy', body: err.message });
    } finally {
      setBusy(false);
    }
  };

  const groupOptions = useMemo(
    () => groups.map((g) => ({ label: g.name, value: g.groupId })),
    [groups]
  );

  const selectedGroupValues = useMemo(
    () => groupOptions.filter((opt) => settings.targetGroups.includes(opt.value)),
    [groupOptions, settings.targetGroups]
  );

  const csvContent = useMemo(
    () => (lastScan ? generateAuditCsv(lastScan, settings) : 'Run a scan to generate your CSV report.'),
    [lastScan, settings]
  );

  if (loading) {
    return (
      <Box padding="space.400">
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text>Loading SeatGuard license audit...</Text>
        </Inline>
      </Box>
    );
  }

  const isUnlicensed = licenseStatus?.allowed === false;
  const actionDisabled = busy || isUnlicensed;

  const summary = lastScan?.summary || {
    licensedCount: 0,
    dormantCount: 0,
    activeCount: 0,
    whitelistedCount: 0,
    monthlyWaste: 0,
    annualSavings: 0
  };

  const userHead = {
    cells: [
      { key: 'user', content: 'User', isSortable: true },
      { key: 'groups', content: 'Access Groups' },
      { key: 'status', content: 'Status', isSortable: true },
      { key: 'inactive', content: 'Days Inactive', isSortable: true },
      { key: 'lastActive', content: 'Last Activity' },
      { key: 'actions', content: 'Actions' }
    ]
  };

  const userRows = (lastScan?.users || []).map((u) => ({
    key: u.accountId,
    cells: [
      {
        key: 'user',
        content: (
          <Stack space="space.025">
            <Strong>{u.displayName}</Strong>
            <Text>{u.emailAddress || u.accountId}</Text>
          </Stack>
        )
      },
      { key: 'groups', content: (u.groupNames || []).join(', ') || '-' },
      {
        key: 'status',
        content: <Lozenge appearance={statusAppearance(u.status)}>{u.status}</Lozenge>
      },
      { key: 'inactive', content: `${u.daysInactive}d` },
      {
        key: 'lastActive',
        content: u.lastActiveAt ? u.lastActiveAt.slice(0, 10) : `None (${settings.inactivityDays}d+)`
      },
      {
        key: 'actions',
        content: (
          <Inline space="space.100">
            {u.status === 'DORMANT' ? (
              <Button
                appearance="danger"
                isDisabled={actionDisabled}
                onClick={() => handleReclaimSingle(u.accountId)}
              >
                Reclaim
              </Button>
            ) : null}
            <Button
              appearance="subtle"
              isDisabled={actionDisabled}
              onClick={() => handleToggleWhitelist(u)}
            >
              {u.status === 'WHITELISTED' ? 'Unprotect' : 'Protect'}
            </Button>
          </Inline>
        )
      }
    ]
  }));

  const auditHead = {
    cells: [
      { key: 'time', content: 'Timestamp' },
      { key: 'action', content: 'Event' },
      { key: 'user', content: 'User / Group' },
      { key: 'details', content: 'Details' },
      { key: 'restore', content: 'Rollback' }
    ]
  };

  const auditRows = auditLog.map((entry) => ({
    key: entry.id,
    cells: [
      { key: 'time', content: (entry.timestamp || '').replace('T', ' ').slice(0, 16) },
      {
        key: 'action',
        content: <Lozenge appearance={statusAppearance(entry.action)}>{entry.action}</Lozenge>
      },
      { key: 'user', content: entry.displayName ? `${entry.displayName} (${entry.groupName || '-'})` : '-' },
      { key: 'details', content: entry.details },
      {
        key: 'restore',
        content: entry.restorable && entry.accountId && entry.groupId ? (
          <Button
            appearance="primary"
            isDisabled={actionDisabled}
            onClick={() => handleRestoreSeat(entry)}
          >
            Restore Seat
          </Button>
        ) : (
          <Text>-</Text>
        )
      }
    ]
  }));

  return (
    <Box padding="space.300">
      <Stack space="space.250">
        <Inline spread="space-between" alignBlock="center">
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Heading size="large">SeatGuard — Jira License & MQB Optimizer</Heading>
              <Lozenge appearance="success" maxWidth={300}>Runs on Atlassian</Lozenge>
              <Lozenge
                appearance={settings.autoReclaimEnabled ? 'moved' : 'inprogress'}
                maxWidth={300}
              >
                {settings.autoReclaimEnabled ? 'Auto-Reclaim ON' : 'Dry-Run Mode'}
              </Lozenge>
              {licenseStatus?.state === 'TRIAL' ? (
                <Lozenge appearance="new" maxWidth={300}>Trial Active</Lozenge>
              ) : null}
            </Inline>
            <Text>
              Detect dormant Jira users, prevent Maximum Quantity Billing (MQB) overages, and reclaim unused seats safely.
            </Text>
          </Stack>

          <Inline space="space.100">
            <Button appearance="primary" isDisabled={actionDisabled} onClick={handleScanNow}>
              {busy ? 'Working...' : 'Run Scan Now'}
            </Button>
            {summary.dormantCount > 0 ? (
              <Button appearance="danger" isDisabled={actionDisabled} onClick={handleReclaimAll}>
                Reclaim All Dormant ({Math.min(summary.dormantCount, settings.maxReclaimsPerRun)})
              </Button>
            ) : null}
          </Inline>
        </Inline>

        {isUnlicensed ? (
          <SectionMessage appearance="warning" title="Active Marketplace License Required">
            <Text>
              Your SeatGuard trial or subscription is inactive. Visit Manage Apps in Jira Administration to start or renew your subscription. Audit logs remain available below.
            </Text>
          </SectionMessage>
        ) : null}

        {mqb ? (
          <SectionMessage
            appearance={mqb.urgency === 'urgent' ? 'warning' : 'information'}
            title={`Next MQB Renewal: ${mqb.nextRenewalDate} (${mqb.daysRemaining} days left)`}
          >
            <Text>
              {mqb.urgency === 'urgent'
                ? `Only ${mqb.daysRemaining} day(s) before peak-seat billing locks in. Reclaim ${summary.dormantCount} dormant seat(s) now to save ${formatMoney(summary.monthlyWaste)}/mo.`
                : `Reclaim inactive seats before your billing day (${mqb.renewalDay}) so you are not locked into peak user tiers.`}
            </Text>
          </SectionMessage>
        ) : null}

        {feedback ? (
          <SectionMessage appearance={feedback.appearance} title={feedback.title}>
            <Text>{feedback.body}</Text>
          </SectionMessage>
        ) : null}

        <Inline space="space.200">
          <KpiCard
            label="Licensed Seats Scanned"
            value={String(summary.licensedCount)}
            hint={`${summary.activeCount} active · ${summary.whitelistedCount} protected`}
          />
          <KpiCard
            label="Dormant Seats"
            value={String(summary.dormantCount)}
            hint={`Idle >= ${settings.inactivityDays} days`}
            tone={summary.dormantCount > 0 ? 'danger' : 'neutral'}
          />
          <KpiCard
            label="Monthly Wasted Spend"
            value={formatMoney(summary.monthlyWaste)}
            hint={`At ${formatMoney(settings.seatCostMonthly)} / seat`}
            tone={summary.monthlyWaste > 0 ? 'danger' : 'neutral'}
          />
          <KpiCard
            label="Annual Savings Potential"
            value={formatMoney(summary.annualSavings)}
            hint={lastScan?.scannedAt ? `Last scan ${lastScan.scannedAt.slice(0, 10)}` : 'Not scanned yet'}
          />
        </Inline>

        <Tabs id="seatguard-tabs">
          <TabList>
            <Tab>Dormant Users ({summary.dormantCount})</Tab>
            <Tab>Policy & MQB Settings</Tab>
            <Tab>Audit Log & Restore ({auditLog.length})</Tab>
            <Tab>CSV Export & Guide</Tab>
          </TabList>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              {userRows.length === 0 ? (
                <SectionMessage appearance="information" title="No scan results yet">
                  <Text>
                    Select your Jira product-access groups in Policy & MQB Settings (or click Run Scan Now to auto-detect default groups).
                  </Text>
                </SectionMessage>
              ) : (
                <DynamicTable
                  head={userHead}
                  rows={userRows}
                  rowsPerPage={15}
                  defaultSortKey="inactive"
                  defaultSortOrder="DESC"
                />
              )}
            </Box>
          </TabPanel>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.200">
                <Stack space="space.050">
                  <Label htmlFor="target-groups">Target Product-Access Groups</Label>
                  <Select
                    inputId="target-groups"
                    isMulti
                    options={groupOptions}
                    value={selectedGroupValues}
                    placeholder="Select groups (e.g. jira-software-users)..."
                    onChange={(selected) =>
                      setSettings((prev) => ({
                        ...prev,
                        targetGroups: (selected || []).map((item) => item.value)
                      }))
                    }
                  />
                </Stack>

                <Inline space="space.200">
                  <Stack space="space.050">
                    <Label htmlFor="inactivity-days">Inactivity Threshold (Days)</Label>
                    <Select
                      inputId="inactivity-days"
                      options={[
                        { label: '30 days (Aggressive)', value: 30 },
                        { label: '60 days (Recommended)', value: 60 },
                        { label: '90 days (Conservative)', value: 90 },
                        { label: '120 days', value: 120 }
                      ]}
                      value={{ label: `${settings.inactivityDays} days`, value: settings.inactivityDays }}
                      onChange={(opt) =>
                        setSettings((prev) => ({ ...prev, inactivityDays: opt?.value || 60 }))
                      }
                    />
                  </Stack>

                  <Stack space="space.050">
                    <Label htmlFor="seat-cost">Monthly Seat Price (USD)</Label>
                    <Textfield
                      id="seat-cost"
                      type="number"
                      value={String(settings.seatCostMonthly)}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, seatCostMonthly: e.target.value }))
                      }
                    />
                  </Stack>

                  <Stack space="space.050">
                    <Label htmlFor="renewal-day">MQB Billing Day (1–28)</Label>
                    <Textfield
                      id="renewal-day"
                      type="number"
                      value={String(settings.billingRenewalDay)}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, billingRenewalDay: e.target.value }))
                      }
                    />
                  </Stack>

                  <Stack space="space.050">
                    <Label htmlFor="max-reclaim">Max Reclaims Per Run</Label>
                    <Textfield
                      id="max-reclaim"
                      type="number"
                      value={String(settings.maxReclaimsPerRun)}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, maxReclaimsPerRun: e.target.value }))
                      }
                    />
                  </Stack>
                </Inline>

                <Stack space="space.050">
                  <Label htmlFor="auto-reclaim">Enable Daily Auto-Reclaim (Turn off for Dry-Run Audit Mode)</Label>
                  <Toggle
                    id="auto-reclaim"
                    isChecked={settings.autoReclaimEnabled}
                    onChange={() =>
                      setSettings((prev) => ({
                        ...prev,
                        autoReclaimEnabled: !prev.autoReclaimEnabled
                      }))
                    }
                  />
                </Stack>

                <Inline>
                  <Button appearance="primary" isDisabled={actionDisabled} onClick={handleSaveSettings}>
                    Save Policy
                  </Button>
                </Inline>
              </Stack>
            </Box>
          </TabPanel>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              {auditRows.length === 0 ? (
                <SectionMessage appearance="information" title="Audit log is empty">
                  <Text>Scans, reclaimed seats, SCIM skips, and 1-click restores will appear here.</Text>
                </SectionMessage>
              ) : (
                <DynamicTable head={auditHead} rows={auditRows} rowsPerPage={15} />
              )}
            </Box>
          </TabPanel>

          <TabPanel>
            <Box paddingBlockStart="space.200">
              <Stack space="space.200">
                <SectionMessage appearance="information" title="Zero External Egress & SCIM Safety">
                  <Text>
                    SeatGuard stores all audit logs inside Atlassian Forge storage with zero external servers. If your groups are synced via SCIM (Okta/Entra ID), SeatGuard automatically skips and logs them so you know which IdP accounts to deactivate.
                  </Text>
                </SectionMessage>
                <Heading size="small">CFO / IT Audit CSV Report</Heading>
                <CodeBlock language="text" text={csvContent} />
              </Stack>
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
