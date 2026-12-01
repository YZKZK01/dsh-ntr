/**
 * Plan documents captured from an NTR conversation.
 *
 * The agent owns plan mode; the plugin only mirrors what the agent produced
 * (the markdown of the plan that `ExitPlanMode` submitted) into per-conversation
 * revisions so the browser can show a plan card and open any revision in the
 * right sidebar. Metadata rides the session views; the markdown itself is
 * fetched on demand through `session/plan-get`.
 *
 * Bounds are enforced host-side; the browser only renders what exists. Pure
 * types/constants/validators only (protocol plane).
 */

/** How many revisions one conversation keeps. */
export const PLAN_HISTORY_LIMIT = 10
/** Upper bound of one plan's markdown, in UTF-16 units. */
export const PLAN_MARKDOWN_MAX = 64 * 1024
/** Upper bound of all revisions of one conversation, in UTF-16 units. */
export const PLAN_TOTAL_MAX = 512 * 1024

/** One captured plan revision, without the document body (safe for list frames). */
export interface PlanRevisionMeta {
  /** Stable id, unique within the conversation (`r<seq>-<timestamp>`). */
  id: string
  /** 1-based version number; revisions are appended in order. */
  index: number
  /** First markdown heading, or the first non-empty line, or "Plan". */
  title: string
  /** Epoch ms of capture. */
  updatedAt: number
  /** Markdown length in UTF-16 units. */
  chars: number
}

/** A full revision, returned only by `session/plan-get`. */
export interface PlanRevision extends PlanRevisionMeta {
  markdown: string
}

/** `session/plan-get` payload. */
export interface PlanGetPayload {
  dshSessionId: string
  revisionId: string
}

/** `session/plan-get` result; absent `revision` means it was trimmed. */
export interface PlanGetResult {
  revision?: PlanRevision
}

/** The metadata half of one revision (the shape every list frame carries). */
export function planRevisionMeta(revision: PlanRevision): PlanRevisionMeta {
  return {
    id: revision.id,
    index: revision.index,
    title: revision.title,
    updatedAt: revision.updatedAt,
    chars: revision.markdown.length,
  }
}

/**
 * Validate one untrusted revision read back from disk. Returns a normalized
 * copy, or `undefined` when the record is not a usable revision.
 */
export function normalizePlanRevision(raw: unknown): PlanRevision | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const { id, index, title, updatedAt, markdown } = record
  if (typeof id !== 'string' || id === '') return undefined
  if (typeof index !== 'number' || !Number.isFinite(index) || index < 1) return undefined
  if (typeof title !== 'string' || title === '') return undefined
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return undefined
  if (typeof markdown !== 'string' || markdown === '') return undefined
  const clipped = markdown.length > PLAN_MARKDOWN_MAX ? markdown.slice(0, PLAN_MARKDOWN_MAX) : markdown
  return { id, index: Math.floor(index), title: title.slice(0, 200), updatedAt, chars: clipped.length, markdown: clipped }
}

/**
 * Validate and bound a persisted revision list: keep the newest
 * {@link PLAN_HISTORY_LIMIT} usable revisions within {@link PLAN_TOTAL_MAX}.
 * Eight-bad records are dropped rather than failing the whole restore.
 */
export function normalizePlanRevisions(raw: unknown): PlanRevision[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: PlanRevision[] = []
  for (const entry of raw) {
    const revision = normalizePlanRevision(entry)
    if (revision !== undefined) out.push(revision)
  }
  if (out.length === 0) return undefined
  out.sort((left, right) => left.index - right.index)
  const kept: PlanRevision[] = []
  let total = 0
  for (let i = out.length - 1; i >= 0 && kept.length < PLAN_HISTORY_LIMIT; i--) {
    const revision = out[i] as PlanRevision
    if (total + revision.markdown.length > PLAN_TOTAL_MAX) continue
    total += revision.markdown.length
    kept.unshift(revision)
  }
  return kept.length === 0 ? undefined : kept
}
