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
