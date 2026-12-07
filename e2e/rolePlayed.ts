import { expect, type Page } from '@playwright/test';
import { ROLE_PLAYED, type RolePlayedConstraint, type RolePlayedEngagement } from '../src/engine/roleplayed.ts';

/**
 * A role-played engagement with its constraints (Workspace Phase 5, WP7; `src/engine/roleplayed.ts`): a client of
 * its own (the name made unique per call, unless `name` gives it), one engagement, the findings its constraints rest
 * on, entered by the consultant, and its constraints. Saved through the workspace API, which checks every constraint
 * against the shipped catalogue. Returns the client's id; the engagement is `en_1`.
 */
const HEADERS = { 'x-stylecode-workspace': '1' };
const CONSULTANT = 'Sam Consultant';

export function rolePlayed(key: RolePlayedEngagement['key']): RolePlayedEngagement {
  const found = ROLE_PLAYED.find((e) => e.key === key);
  if (!found) throw new Error(`No role-played engagement ${key}.`);
  return found;
}

export async function withConstraints(
  page: Page,
  key: RolePlayedEngagement['key'],
  options: { name?: string; constraints?: boolean; extra?: RolePlayedConstraint[] } = {},
): Promise<string> {
  const e = rolePlayed(key);
  const name = options.name ?? `${e.company} ${Math.random().toString(36).slice(2, 8)}`;
  const res = await page.request.post('/api/workspace/companies', { headers: HEADERS, data: { profile: { name } } });
  const opened = (await res.json()) as { workspace: Record<string, unknown> & { company: { id: string } }; revision: string };
  const ws = opened.workspace;
  const id = ws.company.id;
  const at = '2026-12-01T09:00:00.000Z';
  ws.engagements = {
    en_1: { id: 'en_1', companyId: id, name: e.engagement, goal: '', status: { state: 'active' }, createdAt: at, updatedAt: at },
  };
  ws.findings = Object.fromEntries(
    e.findings.map((f, i) => {
      const when = new Date(Date.parse(at) + (i + 1) * 60_000).toISOString();
      return [
        f.id,
        {
          id: f.id,
          engagementId: 'en_1',
          kind: f.kind,
          statement: f.statement,
          status: f.status,
          statusSet: { by: { kind: 'consultant', name: CONSULTANT }, at: when },
          provenance: { kind: 'consultant' },
          evidence: [],
          origin: { kind: 'consultant', by: CONSULTANT, at: when },
          history: [],
          createdAt: when,
          updatedAt: when,
        },
      ];
    }),
  );
  if (options.constraints !== false)
    ws.constraints = Object.fromEntries(
      [...e.constraints, ...(options.extra ?? [])].map((c, i) => {
        const when = new Date(Date.parse(at) + (10 + i) * 60_000).toISOString();
        return [
          c.id,
          {
            id: c.id,
            engagementId: 'en_1',
            spec: c.spec,
            findingIds: c.findingIds,
            created: { spec: c.spec, findingIds: c.findingIds, by: CONSULTANT },
            history: [],
            createdAt: when,
            updatedAt: when,
          },
        ];
      }),
    );
  const saved = await page.request.put(`/api/workspace/companies/${id}`, {
    headers: HEADERS,
    data: { workspace: ws, baseRevision: opened.revision },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  // The same name as the other specs: settings are shared by tests running alongside.
  await page.request.put('/api/workspace/settings', { headers: HEADERS, data: { consultantName: CONSULTANT } });
  return id;
}
