import { segment } from './client';
import { bool, items, list, num, oneOf, optInstant, optStr, record, str, uuid } from './contract';
import { TenantRequester } from './tenantScope';

export type Briefing = {
  id: string;
  title: string;
  content: string;
  videoUrl: string | null;
  hasVideo: boolean;
  dueDate: string | null;
  status: 'draft' | 'active' | 'expired';
  createdBy: string;
  checklist: { id: string; text: string }[];
  /** Employee view only: own completion. */
  myStatus: 'completed' | 'not_started' | null;
  completedAt: string | null;
};

export function parseBriefing(value: unknown): Briefing {
  const b = record(value);
  return {
    id: uuid(b.id), title: str(b.title), content: str(b.content), videoUrl: optStr(b.videoUrl), hasVideo: bool(b.hasVideo),
    dueDate: optStr(b.dueDate), status: oneOf(b.status, ['draft', 'active', 'expired'] as const), createdBy: str(b.createdBy),
    checklist: list(b.checklist, item => { const c = record(item); return { id: uuid(c.id), text: str(c.text) }; }),
    myStatus: b.myStatus === undefined ? null : oneOf(b.myStatus, ['completed', 'not_started'] as const),
    completedAt: optInstant(b.completedAt),
  };
}

export async function listBriefings(api: TenantRequester, signal?: AbortSignal): Promise<{ items: Briefing[]; pendingCount: number }> {
  const body = record(await api.request('/briefings', { signal }));
  const parsed = items(body, parseBriefing);
  return { items: parsed, pendingCount: typeof body.pendingCount === 'number' ? body.pendingCount : parsed.filter(b => b.status === 'active' && b.myStatus !== 'completed').length };
}

export async function getBriefing(api: TenantRequester, id: string, signal?: AbortSignal): Promise<Briefing> {
  return parseBriefing(await api.request(`/briefings/${segment(id)}`, { signal }));
}

/** Confirms every checklist item with consent; repeating it changes nothing. */
export async function acknowledgeBriefing(api: TenantRequester, id: string, body: {
  checklistItemIds: string[]; latitude?: number; longitude?: number;
}, idempotencyKey: string): Promise<{ completedAt: string | null }> {
  const r = record(await api.request(`/briefings/${segment(id)}/acknowledgment`, {
    method: 'PUT', body: { ...body, consent: true }, idempotencyKey,
  }));
  return { completedAt: optInstant(r.completedAt) };
}

export type ComplaintRecipient = { id: string; name: string; initials: string; level: 'manager' | 'senior_manager' };
export type Complaint = {
  id: string; direction: 'sent' | 'received'; recipientName: string; recipientLevel: 'manager' | 'senior_manager';
  text: string; status: 'submitted' | 'resolved'; submittedAt: string | null; resolvedAt: string | null; managerNote: string | null;
};

const level = (value: unknown) => oneOf(value, ['manager', 'senior_manager'] as const);

function parseComplaint(value: unknown): Complaint {
  const c = record(value);
  return {
    id: uuid(c.id), direction: oneOf(c.direction, ['sent', 'received'] as const), recipientName: str(c.recipientName),
    recipientLevel: level(c.recipientLevel), text: str(c.text), status: oneOf(c.status, ['submitted', 'resolved'] as const),
    submittedAt: optInstant(c.submittedAt), resolvedAt: optInstant(c.resolvedAt), managerNote: optStr(c.managerNote),
  };
}

/** The employee's location manager and the owners ("senior managers"). */
export async function listComplaintRecipients(api: TenantRequester, signal?: AbortSignal): Promise<ComplaintRecipient[]> {
  return items(await api.request('/complaints/recipients', { signal }), item => {
    const r = record(item);
    return { id: uuid(r.id), name: str(r.name), initials: str(r.initials), level: level(r.level) };
  });
}

export async function listComplaints(api: TenantRequester, signal?: AbortSignal): Promise<Complaint[]> {
  return items(await api.request('/complaints', { query: { box: 'sent' }, signal }), parseComplaint);
}

export async function fileComplaint(api: TenantRequester, body: { recipientId: string; text: string }): Promise<Complaint> {
  return parseComplaint(await api.request('/complaints', { method: 'POST', body }));
}

// ─── Managers and owners: completion and compliance ──────────────────────────

export type BriefingStats = Briefing & { assigned: number; completed: number; incomplete: number; percent: number };
export type BriefingsOverview = { items: BriefingStats[]; summary: { active: number; assigned: number; completed: number; percent: number } };

/** Briefings in scope with completion figures and an overall summary. */
export async function listBriefingsOverview(api: TenantRequester, signal?: AbortSignal): Promise<BriefingsOverview> {
  const body = record(await api.request('/briefings', { signal }));
  const summary = record(body.summary);
  return {
    items: items(body, item => {
      const stats = record(record(item).stats);
      return { ...parseBriefing(item), assigned: num(stats.assigned), completed: num(stats.completed), incomplete: num(stats.incomplete), percent: num(stats.percent) };
    }),
    summary: { active: num(summary.active), assigned: num(summary.assigned), completed: num(summary.completed), percent: num(summary.percent) },
  };
}

export type Acknowledgment = {
  membershipId: string; name: string; initials: string; locationName: string | null; position: string | null;
  status: 'completed' | 'not_completed'; completedAt: string | null;
};

/** Every participant of a briefing, completed or not. */
export async function listAcknowledgments(api: TenantRequester, briefingId: string, signal?: AbortSignal): Promise<{ assigned: number; completed: number; items: Acknowledgment[] }> {
  const r = record(await api.request(`/briefings/${segment(briefingId)}/acknowledgments`, { signal }));
  return {
    assigned: num(r.assigned), completed: num(r.completed),
    items: items(r, item => {
      const a = record(item);
      return { membershipId: uuid(a.membershipId), name: str(a.name), initials: str(a.initials), locationName: optStr(a.locationName),
        position: optStr(a.position), status: oneOf(a.status, ['completed', 'not_completed'] as const), completedAt: optInstant(a.completedAt) };
    }),
  };
}

/** Compliance log as CSV (owner only): employee, location, position, status, completion time and coordinates. */
export async function exportBriefingCompliance(api: TenantRequester, briefingId: string): Promise<string> {
  return str(await api.request<unknown>(`/briefings/${segment(briefingId)}/compliance-export`, { responseType: 'text' })).replace(/^\uFEFF/, '');
}
