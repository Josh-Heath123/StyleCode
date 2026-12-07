import { describe, expect, it } from 'vitest';
import { parseRoute, routeHref, type Route } from './routes';

describe('hash routes', () => {
  it('reads every page and writes it back', () => {
    const routes: Route[] = [
      { page: 'clients' },
      { page: 'company', companyId: 'co_abc123' },
      { page: 'engagement', companyId: 'co_abc123', engagementId: 'en_def456' },
      { page: 'record', companyId: 'co_abc123', engagementId: 'en_def456' },
      { page: 'record', companyId: 'co_abc123', engagementId: 'en_def456', findingId: 'fi_stu901' },
      { page: 'architecture', companyId: 'co_abc123', engagementId: 'en_def456' },
      { page: 'session', companyId: 'co_abc123', engagementId: 'en_def456', sessionId: 'se_ghi789' },
      { page: 'session', companyId: 'co_abc123', engagementId: 'en_def456', sessionId: 'se_ghi789', passageId: 'sg_jkl012' },
      { page: 'consent', companyId: 'co_abc123', engagementId: 'en_def456', sessionId: 'se_ghi789' },
      { page: 'design', companyId: 'co_abc123', engagementId: 'en_def456', designId: 'de_mno345' },
      { page: 'design', companyId: 'co_abc123', engagementId: 'en_def456', designId: 'de_mno345', layerId: 'n_pqr678' },
      { page: 'settings' },
      { page: 'technologies' },
      { page: 'technologies', technologyId: 'amazon-ses' },
      { page: 'editor' },
    ];
    for (const route of routes) expect(parseRoute(routeHref(route))).toEqual(route);
  });

  it('opens the clients list for anything it doesn’t know, including an invalid id', () => {
    for (const hash of [
      '',
      '#',
      '#/',
      '#/nowhere',
      '#/c/',
      '#/c/../../etc',
      '#/c/a b',
      '#/c/co_1/x/en_1',
      '#/c/co_1/e/',
      '#/c/co_1/e/en_1/s/../x',
      '#/c/co_1/e/en_1/s/se_1/more',
      '#/c/co_1/e/en_1/s/se_1/consent/x',
      '#/c/co_1/e/en_1/s/se_1/p',
      '#/c/co_1/e/en_1/d/../x',
      '#/c/co_1/e/en_1/d/de_1/x',
      '#/c/co_1/e/en_1/d/de_1/l',
      '#/c/co_1/e/en_1/d/de_1/l/a b',
      '#/c/co_1/e/en_1/s/se_1/p/../x',
      '#/c/co_1/e/en_1/s/se_1/p/sg_1/x',
      '#/c/co_1/e/en_1/record/x',
      '#/c/co_1/e/en_1/architecture/x',
      '#/c/co_1/e/en_1/record/f',
      '#/c/co_1/e/en_1/record/f/a b',
      '#/c/co_1/e/en_1/record/f/fi_1/x',
    ])
      expect(parseRoute(hash)).toEqual({ page: 'clients' });
  });

  it('opens the technologies list for a technology id that isn’t valid', () => {
    for (const hash of ['#/technologies/', '#/technologies/../x', '#/technologies/Amazon SES', '#/technologies/aws/more'])
      expect(parseRoute(hash)).toEqual({ page: 'technologies' });
  });
});
