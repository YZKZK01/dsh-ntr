/**
 * Answer-only mode's read-only policy for one permission ask.
 *
 * The mode means "仅可查看" — like the DSH read-only preset: the agent may
 * READ and THINK, but must not produce files or run commands. So only asks that
 * would change something are refused; harmless read/search/think/fetch/switch
 * asks are allowed once, silently, so the task can finish instead of dying at
 * the first harmless gate. Leaving the read-only mode (`ExitPlanMode`) is still
 * refused, and any tool kind this table does not know is refused (fail-closed:
 * an unknown kind could write).
 *
 * Pure logic: the bridge keeps the broadcasts; tests pin the outcome and copy.
 */
import type { PermissionOutcome } from '../protocol.ts'
import { answerOnlyDenyOptionId, isPlanExitToolName } from '../protocol.ts'
import { permissionToolKind } from '../impl.ts'

/** ACP tool kinds that provably do not modify files or execute commands. */
const READ_TOOL_KINDS = new Set(['read', 'search', 'think', 'fetch', 'switch_mode'])

/** One decision: the ledger answer, the ACP response and an optional notice. */
export interface AnswerOnlyDecision {
  outcome: PermissionOutcome
  response: { outcome: { outcome: 'selected'; optionId: string } | { outcome: 'cancelled' } }
  /** Announcement for a DENIAL; absent when the ask is allowed. */
  notice?: string
}

function optionOf(options: readonly { optionId: string; kind?: string }[], kinds: readonly string[]): string | undefined {
  for (const kind of kinds) {
    const hit = options.find(option => option.kind === kind && option.optionId !== '')
    if (hit !== undefined) return hit.optionId
  }
  return undefined
}

/** Decide one ask in answer-only mode (agent tool name + toolCall + options). */
export function answerOnlyDecision(
  toolName: string,
  toolCall: unknown,
  options: readonly { optionId: string; kind?: string }[],
): AnswerOnlyDecision {
  const allow = !isPlanExitToolName(toolName) && READ_TOOL_KINDS.has(permissionToolKind(toolCall) ?? '')
  const optionId = allow
    ? optionOf(options, ['allow_once', 'allow_always'])
    : optionOf(options, ['reject_once', 'reject_always'])
  const outcome: PermissionOutcome = optionId === undefined
    ? { outcome: 'cancelled' }
    : { outcome: 'selected', optionId }
  const response = optionId === undefined
    ? { outcome: { outcome: 'cancelled' as const } }
    : { outcome: { outcome: 'selected' as const, optionId } }
  if (allow) return { outcome, response }
  const kind = permissionToolKind(toolCall) ?? 'unknown'
  return {
    outcome,
    response,
    notice: `acp: answer-only mode refused "${toolName}" (kind "${kind}"); read-only — nothing was written or executed`,
  }
}
