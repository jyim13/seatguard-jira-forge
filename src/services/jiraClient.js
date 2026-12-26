import api, { route } from '@forge/api';

function recordTimestamp(map, accountId, isoTimestamp) {
  if (!accountId || !isoTimestamp) return;
  const candidateMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(candidateMs)) return;

  const existingMs = map[accountId] ? Date.parse(map[accountId]) : NaN;
  if (!Number.isFinite(existingMs) || candidateMs > existingMs) {
    map[accountId] = new Date(candidateMs).toISOString();
  }
}

/**
 * Fetches Jira groups visible to the app so admins can select product-access groups.
 */
export async function fetchJiraGroups() {
  const res = await api.asApp().requestJira(route`/rest/api/3/groups/picker?maxResults=50`, {
    headers: { Accept: 'application/json' }
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to fetch Jira groups (${res.status}): ${text}`);
  }

  const data = await res.json();
  const groups = Array.isArray(data.groups) ? data.groups : [];
  return groups.map((g) => ({
    groupId: g.groupId,
    name: g.name
  }));
}

/**
 * Paginates through active members of a Jira product-access group.
 */
export async function fetchGroupMembers(groupId, groupName = '') {
  const members = [];
  let startAt = 0;
  const maxResults = 50;
  const maxPages = 20;

  for (let page = 0; page < maxPages; page += 1) {
    const res = await api.asApp().requestJira(
      route`/rest/api/3/group/member?groupId=${groupId}&includeInactiveUsers=false&startAt=${startAt}&maxResults=${maxResults}`,
      { headers: { Accept: 'application/json' } }
    );

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to fetch members for group ${groupName || groupId} (${res.status}): ${text}`);
    }

    const data = await res.json();
    const values = Array.isArray(data.values) ? data.values : [];
    for (const user of values) {
      members.push({
        accountId: user.accountId,
        accountType: user.accountType || 'atlassian',
        displayName: user.displayName || 'Unknown User',
        emailAddress: user.emailAddress || '',
        active: user.active !== false,
        groupId,
        groupName: groupName || groupId
      });
    }

    if (data.isLast || values.length < maxResults) {
      break;
    }
    startAt += maxResults;
  }

  return members;
}

/**
 * Queries bounded JQL issue updates via Jira Cloud's current /rest/api/3/search/jql endpoint
 * to capture historical activity without requiring an external Org Admin API key.
 */
export async function fetchRecentWorkActivity(inactivityDays) {
  const activityMap = {};
  const lookbackDays = Math.max(7, Math.min(365, Number(inactivityDays) || 60));
  const jql = `updated >= -${lookbackDays}d ORDER BY updated DESC`;

  let nextPageToken = null;
  const maxPages = 10;

  for (let page = 0; page < maxPages; page += 1) {
    const body = {
      jql,
      fields: ['assignee', 'reporter', 'creator', 'updated', 'comment'],
      maxResults: 100
    };
    if (nextPageToken) {
      body.nextPageToken = nextPageToken;
    }

    const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to search recent Jira work activity (${res.status}): ${text}`);
    }

    const data = await res.json();
    const issues = Array.isArray(data.issues) ? data.issues : [];

    for (const issue of issues) {
      const fields = issue.fields || {};
      const updated = fields.updated;

      recordTimestamp(activityMap, fields.assignee?.accountId, updated);
      recordTimestamp(activityMap, fields.reporter?.accountId, updated);
      recordTimestamp(activityMap, fields.creator?.accountId, updated);

      const comments = fields.comment?.comments;
      if (Array.isArray(comments)) {
        for (const comment of comments) {
          recordTimestamp(
            activityMap,
            comment?.author?.accountId,
            comment?.updated || comment?.created || updated
          );
        }
      }
    }

    if (!data.nextPageToken || data.isLast) {
      break;
    }
    nextPageToken = data.nextPageToken;
  }

  return activityMap;
}

/**
 * Removes a user from a product-access group and distinguishes IdP/SCIM-managed group locks.
 */
export async function removeUserFromGroup(groupId, accountId) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/group/user?groupId=${groupId}&accountId=${accountId}`,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' }
    }
  );

  if (res.ok) {
    return { ok: true };
  }

  const text = await res.text();
  // SCIM / Atlassian Guard synced groups typically reject direct API removals with 400 or 403
  if (res.status === 400 || res.status === 403) {
    return {
      ok: false,
      code: 'SCIM_MANAGED',
      status: res.status,
      message: text || 'Group is externally managed (SCIM/IdP) or protected by directory permissions.'
    };
  }

  return {
    ok: false,
    code: 'API_ERROR',
    status: res.status,
    message: text || `Unexpected Jira API error (${res.status})`
  };
}

/**
 * Restores a previously removed user back into a Jira product-access group (1-click rollback).
 */
export async function addUserToGroup(groupId, accountId) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/group/user?groupId=${groupId}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ accountId })
    }
  );

  if (res.ok) {
    return { ok: true };
  }

  const text = await res.text();
  return {
    ok: false,
    status: res.status,
    message: text || `Failed to restore user (${res.status})`
  };
}
