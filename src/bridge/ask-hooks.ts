/**
 * Permission asks the plugin answers itself before the browser ledger sees them:
 * an `ExitPlanMode` submission is captured into the conversation's plan-revision
 * history (the card/sidebar), then the ask continues into the normal ledger so
 * the user still answers it.
 *
 * Split from `agent-bridge.ts` (line ratchet). The bridge passes its own
 * broadcast/persist seams so this stays free of bridge internals.
 */
import type { AcpEvent } from '../protocol.ts'
import { isPlanExitToolName, planRevisionMeta } from '../protocol.ts'
import { capturePlanRevision } from './plan-document.ts'
import type { LiveSession } from './live-session.ts'

/** The bridge seams the plan-capture hook needs. */
export interface AskHookHost {
  broadcast(event: AcpEvent): void
  publishMeta(session: LiveSession): void
  sessionsDirty(): void
}

/**
 * Capture the plan of an `ExitPlanMode` ask. Returns nothing — the ask itself
 * still goes through the normal ledger/card path (this is not an answer).
 * `toolName` is the host-derived name read once by the caller.
 */
export function capturePlanAsk(host: AskHookHost, session: LiveSession, toolCall: unknown, toolName: string): void {
  if (!isPlanExitToolName(toolName)) return
  const revision = capturePlanRevision(session, toolCall, session.transcript.since(0))
  if (revision === undefined) return
  if (session.dshSessionId !== undefined) {
    host.broadcast({ type: 'plan/updated', dshSessionId: session.dshSessionId, revision: planRevisionMeta(revision) })
  }
  host.sessionsDirty()
  host.publishMeta(session)
}
