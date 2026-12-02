/**
 * The plugin-level "answer only" mode (src/protocol/answer-mode.ts).
 *
 * Pins the vocabulary mapping (persisted pick -> agent read-only mode) and the
 * refusal option choice, which together enforce "answers only, never acts".
 */
import { describe, expect, it } from 'vitest'
import {
  ANSWER_ONLY_MODE_ID,
  answerOnlyDenyOptionId,
  isAnswerOnlyModeId,
  resolveReadOnlyModeId,
} from '../src/protocol.ts'
import { answerOnlyDecision } from '../src/bridge/answer-only.ts'

const opts = [
  { optionId: 'allow1', kind: 'allow_once' },
  { optionId: 'reject1', kind: 'reject_once' },
]

describe('answer-only mode vocabulary', () => {
  it('uses a persisted id no agent can publish', () => {
    expect(ANSWER_ONLY_MODE_ID).toBe('ntr:answer-only')
    expect(isAnswerOnlyModeId(ANSWER_ONLY_MODE_ID)).toBe(true)
    expect(isAnswerOnlyModeId('plan')).toBe(false)
    expect(isAnswerOnlyModeId(undefined)).toBe(false)
  })

  it('maps onto the agent read-only vocabulary in preference order', () => {
    const plan = [{ id: 'default' }, { id: 'plan' }]
    expect(resolveReadOnlyModeId(plan)).toBe('plan')
    expect(resolveReadOnlyModeId([{ id: 'default' }, { id: 'read-only' }])).toBe('read-only')
    expect(resolveReadOnlyModeId([{ id: 'readonly' }])).toBe('readonly')
  })

  it('refuses to invent a read-only mode the agent does not offer', () => {
    expect(resolveReadOnlyModeId([{ id: 'default' }, { id: 'guarded' }])).toBeUndefined()
    expect(resolveReadOnlyModeId([])).toBeUndefined()
    expect(resolveReadOnlyModeId(undefined)).toBeUndefined()
  })

  it('answers with the narrowest reject option, never an allow', () => {
    expect(answerOnlyDenyOptionId([
      { optionId: 'a', kind: 'allow_always' },
      { optionId: 'r', kind: 'reject_once' },
    ])).toBe('r')
    expect(answerOnlyDenyOptionId([
      { optionId: 'r2', kind: 'reject_always' },
      { optionId: 'a', kind: 'allow_once' },
    ])).toBe('r2')
    expect(answerOnlyDenyOptionId([{ optionId: 'a', kind: 'allow_once' }])).toBeUndefined()
    expect(answerOnlyDenyOptionId(undefined)).toBeUndefined()
  })
})

describe('answer-only decision: 仅可查看 semantics', () => {
  it('allows harmless read-only tool kinds, silently', () => {
    for (const kind of ['read', 'search', 'think', 'fetch', 'switch_mode']) {
      const decision = answerOnlyDecision('Read', { kind }, opts)
      expect(decision.notice).toBeUndefined()
      expect(decision.response).toEqual({ outcome: { outcome: 'selected', optionId: 'allow1' } })
    }
  })

  it('refuses writes, execution, unknown kinds and plan exit', () => {
    for (const toolCall of [{ kind: 'edit' }, { kind: 'execute' }, {}]) {
      const decision = answerOnlyDecision('Edit', toolCall, opts)
      expect(decision.response).toEqual({ outcome: { outcome: 'selected', optionId: 'reject1' } })
      expect(decision.notice).toContain('answer-only mode refused')
    }
    // Leaving read-only is the one always-refused ask even with no kind.
    expect(answerOnlyDecision('ExitPlanMode', {}, opts).response).toEqual({
      outcome: { outcome: 'selected', optionId: 'reject1' },
    })
  })

  it('cancels when the agent offers no option of the needed kind', () => {
    const decision = answerOnlyDecision('Read', { kind: 'read' }, [{ optionId: 'r', kind: 'reject_once' }])
    expect(decision.response).toEqual({ outcome: { outcome: 'cancelled' } })
  })
})
