/**
 * Chat-row plan metadata sync (see `store.ts`'s `session/meta` case).
 *
 * `session/meta` is the live carrier of the plan-revision list: the host
 * broadcasts it right after a plan is captured, and the dock card reads the row
 * from `session/chat-list`. Kept out of `store.ts` because that file is locked
 * to a line budget; the helper is pure.
 */
import type { SessionView } from '../../protocol.ts'

/**
 * Patch one row's `plans`. A snapshot without plans CLEARS the list (the
 * conversation's history was trimmed or the row belongs to a fresh session) —
 * unlike usage, "absent" is meaningful here.
 */
export function withSessionPlans<T extends { sessionId: string; plans?: SessionView['plans'] }>(
  rows: T[],
  sessionId: string,
  plans: SessionView['plans'],
): T[] {
  let changed = false
  const next = rows.map(row => {
    if (row.sessionId !== sessionId) return row
    if (plans === undefined) {
      if (row.plans === undefined) return row
      changed = true
      return { ...row, plans: undefined }
    }
    changed = true
    return { ...row, plans }
  })
  return changed ? next : rows
}
