/**
 * Plan-to-turn pinning helpers (src/client/store/plan-turn-sync.ts).
 *
 * A plan is captured mid-turn, before the chat rail publishes that turn. The
 * helper keeps the latest-turn reading and pins a pending capture when the rail
 * advances, so the card appears on the answer's turn — not a turn earlier.
 */
import { describe, expect, it } from 'vitest'
import { noteLatestTurn, pinPlanTurn } from '../src/client/store/plan-turn-sync.ts'
import type { UiState } from '../src/client/store/state.ts'

function state(overrides: Partial<UiState> = {}): UiState {
  return { latestChatTurn: {}, planTurn: {}, pendingPlanPin: {}, ...overrides } as UiState
}

describe('plan turn pinning', () => {
  it('records the latest turn without pinning when no capture is pending', () => {
    expect(noteLatestTurn(state(), 'dsh-a', 3)).toEqual({ latestChatTurn: { 'dsh-a': 3 } })
  })

  it('pins a pending capture when the rail advances to its turn', () => {
    const before = state({ latestChatTurn: { 'dsh-a': 2 }, pendingPlanPin: { 'dsh-a': true } })
    expect(noteLatestTurn(before, 'dsh-a', 3)).toEqual({
      latestChatTurn: { 'dsh-a': 3 },
      planTurn: { 'dsh-a': 3 },
      pendingPlanPin: { 'dsh-a': false },
    })
  })

  it('marks a capture pending without inventing a turn', () => {
    expect(pinPlanTurn(state({ latestChatTurn: { 'dsh-a': 2 }, planTurn: { 'dsh-a': 2 }, pendingPlanPin: {} }), 'dsh-a'))
      .toEqual({ planTurn: { 'dsh-a': 2 }, pendingPlanPin: { 'dsh-a': true } })
  })
})
