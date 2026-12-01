/**
 * Answer-only mode's refusal of one permission ask.
 *
 * The mode's contract is "no execution": while it is active the bridge refuses
 * every ask (the plan-exit request included) instead of showing a card, so the
 * agent can neither act nor leave its read-only mode. The refusal is answered
 * with the narrowest reject the agent offered (else `cancelled`) and is
 * announced as a notice — visible, but not a question the user must answer.
 *
 * Pure logic: the bridge keeps the broadcasts; tests pin the outcome and copy.
 */
import type { PermissionOutcome } from '../protocol.ts'
import { answerOnlyDenyOptionId } from '../protocol.ts'

/** One refusal: the ledger answer, the frame payload and the notice line. */
export interface AnswerOnlyRefusal {
  outcome: PermissionOutcome
  /** The ACP response for the parked request. */
  response: { outcome: { outcome: 'selected'; optionId: string } | { outcome: 'cancelled' } }
  /** One-line, agent-named trace announced through `agent/notice`. */
  notice: string
}

/** Build the refusal for one ask (agent tool name + the options it offered). */
export function answerOnlyRefusal(toolName: string, options: readonly { optionId: string; kind?: string }[]): AnswerOnlyRefusal {
  const optionId = answerOnlyDenyOptionId(options)
  const outcome: PermissionOutcome = optionId === undefined
    ? { outcome: 'cancelled' }
    : { outcome: 'selected', optionId }
  return {
    outcome,
    response: optionId === undefined
      ? { outcome: { outcome: 'cancelled' } }
      : { outcome: { outcome: 'selected', optionId } },
    notice: `acp: answer-only mode refused "${toolName}"; nothing was executed`,
  }
}
