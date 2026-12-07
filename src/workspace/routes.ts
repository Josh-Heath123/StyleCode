import { isValidId } from '../model/ids.ts';

/**
 * Where the app is, as a hash route (Phase 1 brief: no router library), so
 * the browser's back button works and a page can be bookmarked.
 *
 *   #/                                  the list of clients (the front door)
 *   #/c/<company>                       a client
 *   #/c/<company>/e/<engagement>        an engagement
 *   #/c/<company>/e/<engagement>/record   its record of findings
 *   #/c/<company>/e/<engagement>/record/f/<finding>   the record, at one finding (Phase 4, decision 11)
 *   #/c/<company>/e/<engagement>/architecture   its constraints and options (Workspace Phase 5, decision 15)
 *   #/c/<company>/e/<engagement>/s/<session>   a session
 *   #/c/<company>/e/<engagement>/s/<session>/p/<passage>   a session, at a quoted segment or note
 *   #/c/<company>/e/<engagement>/s/<session>/consent   its consent form
 *   #/c/<company>/e/<engagement>/d/<design>   the editor on one of its designs (Phase 4, decision 8)
 *   #/c/<company>/e/<engagement>/d/<design>/l/<layer>   the same, with that layer selected and in view
 *   #/settings                          the consultant's settings
 *   #/technologies                      the technology catalogue (Workspace Phase 5, decision 11)
 *   #/technologies/<technology>         one technology's facts
 *   #/editor                            the design editor
 */
export type Route =
  | { page: 'clients' }
  | { page: 'company'; companyId: string }
  | { page: 'engagement'; companyId: string; engagementId: string }
  | { page: 'record'; companyId: string; engagementId: string; findingId?: string }
  | { page: 'architecture'; companyId: string; engagementId: string }
  | { page: 'session'; companyId: string; engagementId: string; sessionId: string; passageId?: string }
  | { page: 'consent'; companyId: string; engagementId: string; sessionId: string }
  | { page: 'design'; companyId: string; engagementId: string; designId: string; layerId?: string }
  | { page: 'settings' }
  | { page: 'technologies'; technologyId?: string }
  | { page: 'editor' };

/** A technology's id, its catalogue file's name (src/catalogue/validate.ts). */
const TECHNOLOGY_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Reads a hash such as `#/c/co_123/e/en_456`. Anything unknown, or an id that isn't valid, is the clients list. */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts.length === 1 && parts[0] === 'editor') return { page: 'editor' };
  if (parts.length === 1 && parts[0] === 'settings') return { page: 'settings' };
  if (parts[0] === 'technologies') {
    if (parts.length === 1) return { page: 'technologies' };
    if (parts.length === 2 && TECHNOLOGY_ID.test(parts[1])) return { page: 'technologies', technologyId: parts[1] };
    return { page: 'technologies' };
  }
  const [c, companyId, e, engagementId, s, sessionId, sub, passageId, ...rest] = parts;
  if (c !== 'c' || !isValidId(companyId) || rest.length) return { page: 'clients' };
  if (e === undefined) return { page: 'company', companyId };
  if (e !== 'e' || !isValidId(engagementId)) return { page: 'clients' };
  if (s === undefined) return { page: 'engagement', companyId, engagementId };
  if (s === 'architecture') {
    return sessionId === undefined ? { page: 'architecture', companyId, engagementId } : { page: 'clients' };
  }
  if (s === 'record') {
    if (sessionId === undefined) return { page: 'record', companyId, engagementId };
    if (sessionId === 'f' && isValidId(sub) && passageId === undefined)
      return { page: 'record', companyId, engagementId, findingId: sub };
    return { page: 'clients' };
  }
  if (s === 'd' && isValidId(sessionId)) {
    if (sub === undefined) return { page: 'design', companyId, engagementId, designId: sessionId };
    if (sub === 'l' && isValidId(passageId))
      return { page: 'design', companyId, engagementId, designId: sessionId, layerId: passageId };
    return { page: 'clients' };
  }
  if (s !== 's' || !isValidId(sessionId)) return { page: 'clients' };
  if (sub === undefined) return { page: 'session', companyId, engagementId, sessionId };
  if (sub === 'consent' && passageId === undefined) return { page: 'consent', companyId, engagementId, sessionId };
  if (sub === 'p' && isValidId(passageId)) return { page: 'session', companyId, engagementId, sessionId, passageId };
  return { page: 'clients' };
}

/** The hash for a route, for links. */
export function routeHref(route: Route): string {
  switch (route.page) {
    case 'clients':
      return '#/';
    case 'company':
      return `#/c/${route.companyId}`;
    case 'engagement':
      return `#/c/${route.companyId}/e/${route.engagementId}`;
    case 'record':
      return `#/c/${route.companyId}/e/${route.engagementId}/record${route.findingId ? `/f/${route.findingId}` : ''}`;
    case 'architecture':
      return `#/c/${route.companyId}/e/${route.engagementId}/architecture`;
    case 'session':
      return `#/c/${route.companyId}/e/${route.engagementId}/s/${route.sessionId}${route.passageId ? `/p/${route.passageId}` : ''}`;
    case 'consent':
      return `#/c/${route.companyId}/e/${route.engagementId}/s/${route.sessionId}/consent`;
    case 'design':
      return `#/c/${route.companyId}/e/${route.engagementId}/d/${route.designId}${route.layerId ? `/l/${route.layerId}` : ''}`;
    case 'settings':
      return '#/settings';
    case 'technologies':
      return route.technologyId ? `#/technologies/${route.technologyId}` : '#/technologies';
    case 'editor':
      return '#/editor';
  }
}
