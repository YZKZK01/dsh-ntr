/**
 * Plan turn-pinning: the store half of anchoring a captured plan revision to the
 * chat turn that produced it.
 *
 * A plan is captured when the `ExitPlanMode` ask arrives — the turn is usually
 * still open, so the chat navigation rail has not published it yet. These
 * helpers keep the store's two fields in step without growing `store.ts`:
 * `noteLatestTurn` records the rail's latest turn and pins a pending plan once
 * the rail advances past the moment of capture; `pinPlanTurn` marks a plan as
 * pending on `plan/updated`.
 */
import type { UiState } from './state.ts'

/** Patch the latest-turn read, pinning a pending plan when the turn advances. */
export function noteLatestTurn(state: UiState, sessionId: string, turn: number): Partial<UiState> | null {
  const previous = state.latestChatTurn[sessionId] ?? 0
  if (previous === turn) return null
  const patch: Partial<UiState> = { latestChatTurn: { ...state.latestChatTurn, [sessionId]: turn } }
  if (turn > previous && state.pendingPlanPin[sessionId] === true) {
    patch.planTurn = { ...state.planTurn, [sessionId]: turn }
    patch.pendingPlanPin = { ...state.pendingPlanPin, [sessionId]: false }
  }
  return patch
}

/** Mark a plan capture as pending so the card pins to the turn that closes it. */
export function pinPlanTurn(state: UiState, dshSessionId: string): Partial<UiState> {
  return {
    planTurn: { ...state.planTurn, [dshSessionId]: state.latestChatTurn[dshSessionId] ?? 0 },
    pendingPlanPin: { ...state.pendingPlanPin, [dshSessionId]: true },
  }
}
