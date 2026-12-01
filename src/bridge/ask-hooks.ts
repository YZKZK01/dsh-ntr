/**
 * Permission asks that the plugin-level modes answer themselves, before the
 * browser ledger ever sees them:
 *
 *  - ANSWER-ONLY mode refuses EVERY ask (the agent may neither execute nor
 *    leave its read-only mode); the refusal is announced, never queued;
 *  - an `ExitPlanMode` submission has its plan document captured into the
 *    conversation's revision history (unless answer-only, which never submits).
 *
 * Split from `agent-bridge.ts` (line ratchet). The bridge passes its own
 * broadcast/persist seams so this stays free of bridge internals.
 */
import type { AcpEvent } from '../protocol.ts'
import { isPlanExitToolName } from '../protocol.ts'
import { answerOnlyRefusal } from './answer-only.ts'
import { capturePlanRevision } from './plan-document.ts'
import type { LiveSession } from './live-session.ts'

/** The bridge seams one intercepted ask needs. */
export interface AskHookHost {
  readonly agentId: string
  broadcast(event: AcpEvent): void
  publishMeta(session: LiveSession): void
  sessionsDirty(): void
}

/**
 * Handle the ask if a plugin-level mode owns it; `undefined` means "not ours —
 * continue into the normal ledger/card path". `toolName` is the host-derived
 * name (`permissionToolName`) read once by the caller.
 */
export function interceptModeAsk(
  host: AskHookHost,
  session: LiveSession,
  toolCall: unknown,
  toolName: string,
  options: readonly { optionId: string; name?: string; kind?: string }[],
): { outcome: { outcome: 'selected'; optionId: string } | { outcome: 'cancelled' } } | undefined {
  if (session.answerOnly === true) {
    const refusal = answerOnlyRefusal(toolName, options)
    host.broadcast({ type: 'agent/notice', agentId: host.agentId, level: 'info', text: refusal.notice })
    host.broadcast({ type: 'permission/expired', sessionId: session.sessionId, toolCall, timeoutMs: 0, outcome: refusal.outcome })
    return refusal.response
  }
  if (isPlanExitToolName(toolName)) {
    const revision = capturePlanRevision(session, toolCall, session.transcript.since(0))
    if (revision !== undefined) {
      host.sessionsDirty()
      host.publishMeta(session)
    }
  }
  return undefined
}
