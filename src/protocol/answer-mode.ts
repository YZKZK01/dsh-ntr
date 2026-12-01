/**
 * The plugin-level "answer only" mode.
 *
 * ACP modes belong to the agent, so this mode is a PLUGIN-level pick that maps
 * onto the agent's own read-only vocabulary: `plan` (codebuddy/codex plan) or
 * `read-only` (codex read-only). While it is active the bridge refuses every
 * permission ask, so the agent can neither leave the read-only mode nor run an
 * action that would need approval. It is persisted in
 * `AcpConversationChoice.mode` under {@link ANSWER_ONLY_MODE_ID}.
 *
 * Pure constants and pure functions only (protocol plane).
 */

/** The persisted pick value of the answer-only mode (never sent to the agent). */
export const ANSWER_ONLY_MODE_ID = 'ntr:answer-only'

/** The agent mode ids that guarantee "analyze, do not modify" behaviour. */
const READ_ONLY_MODE_IDS: readonly string[] = ['plan', 'read-only', 'readonly']

/** Whether a persisted mode pick is the plugin-level answer-only mode. */
export function isAnswerOnlyModeId(modeId: unknown): boolean {
  return modeId === ANSWER_ONLY_MODE_ID
}

/**
 * The agent mode to put the session in for answer-only behaviour, or
 * `undefined` when this agent publishes no read-only mode (the caller must
 * refuse the pick rather than pretend).
 */
export function resolveReadOnlyModeId(available: readonly { id: string }[] | undefined): string | undefined {
  if (available === undefined || available.length === 0) return undefined
  for (const wanted of READ_ONLY_MODE_IDS) {
    const hit = available.find(mode => mode.id === wanted)
    if (hit !== undefined) return hit.id
  }
  return undefined
}

/**
 * The option an answer-only refusal answers with: the narrowest reject the
 * agent offers, else undefined (the caller answers `cancelled`). `allow` kinds
 * are never picked — this mode must not grant anything.
 */
export function answerOnlyDenyOptionId(options: readonly { optionId: string; kind?: string }[] | undefined): string | undefined {
  if (options === undefined) return undefined
  for (const wanted of ['reject_once', 'reject_always']) {
    const hit = options.find(option => option.kind === wanted && option.optionId !== '')
    if (hit !== undefined) return hit.optionId
  }
  return undefined
}
