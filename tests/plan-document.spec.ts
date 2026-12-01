/**
 * Plan revision capture (src/bridge/plan-document.ts).
 *
 * The capture is what turns the agent's plan submission into the browser's
 * versioned plan card + sidebar document; these cases pin the three sources,
 * title extraction, dedupe and the bounded history.
 */
import { describe, expect, it } from 'vitest'
import {
  appendPlanRevision,
  capturePlanRevision,
  planFingerprint,
  planMarkdownFromAsk,
  planMarkdownFromEntries,
  planMarkdownFromTranscript,
  planTitleOf,
} from '../src/bridge/plan-document.ts'
import { PLAN_HISTORY_LIMIT } from '../src/protocol.ts'
import type { LiveSession } from '../src/bridge/live-session.ts'

const chunk = (text: string): unknown => ({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } })
const user = (text: string): unknown => ({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text } })

function session(plans: LiveSession['plans'] = [], plan?: unknown): LiveSession {
  return { plans, plan } as LiveSession
}

describe('plan document sources', () => {
  it('prefers the plan carried on the ask arguments', () => {
    expect(planMarkdownFromAsk({ rawInput: { plan: '# Plan\n\nDo it' } })).toBe('# Plan\n\nDo it')
    expect(planMarkdownFromAsk({ rawInput: { planMarkdown: '# Other' } })).toBe('# Other')
    expect(planMarkdownFromAsk({ rawInput: {} })).toBeUndefined()
    expect(planMarkdownFromAsk({})).toBeUndefined()
  })

  it('reads the assistant prose of the current turn, stopping at the user message', () => {
    const entries = [
      { seq: 1, update: user('old question') },
      { seq: 2, update: chunk('OLD PLAN') },
      { seq: 3, update: user('new question') },
      { seq: 4, update: chunk('# 新计划\n') },
      { seq: 5, update: chunk('第一步') },
      { seq: 6, update: { sessionUpdate: 'plan', entries: [] } },
    ]
    expect(planMarkdownFromTranscript(entries)).toBe('# 新计划\n第一步')
    expect(planMarkdownFromTranscript([{ seq: 1, update: user('q') }])).toBeUndefined()
  })

  it('falls back to the structured plan entries as a checklist', () => {
    expect(planMarkdownFromEntries([
      { content: '探明现状', status: 'completed' },
      { content: '写实现', status: 'pending' },
    ])).toBe('- [x] 探明现状\n- [ ] 写实现')
    expect(planMarkdownFromEntries([])).toBeUndefined()
  })

  it('titles a plan by its first heading, then by its first line', () => {
    expect(planTitleOf('## 恢复方案\n正文')).toBe('恢复方案')
    expect(planTitleOf('第一行\n第二行')).toBe('第一行')
    expect(planTitleOf('   \n')).toBe('Plan')
    expect(planTitleOf('x'.repeat(200)).length).toBe(120)
  })

  it('fingerprints differ for different markdown', () => {
    expect(planFingerprint('# a')).not.toBe(planFingerprint('# b'))
    expect(planFingerprint('# a')).toBe(planFingerprint('# a'))
  })
})

describe('plan revision history', () => {
  it('appends numbered revisions and skips an identical submission', () => {
    const live = session()
    const first = appendPlanRevision(live, '# Plan one', 1000)
    expect(first).toMatchObject({ index: 1, title: 'Plan one', updatedAt: 1000 })
    expect(appendPlanRevision(live, '# Plan one', 2000)).toBeUndefined()
    const second = appendPlanRevision(live, '# Plan two', 2000)
    expect(second).toMatchObject({ index: 2, title: 'Plan two' })
    expect(live.plans?.map(plan => plan.index)).toEqual([1, 2])
  })

  it('keeps at most PLAN_HISTORY_LIMIT revisions, dropping the oldest', () => {
    const live = session()
    for (let i = 0; i < PLAN_HISTORY_LIMIT + 3; i++) appendPlanRevision(live, `# Plan ${String(i)}`, i)
    expect(live.plans).toHaveLength(PLAN_HISTORY_LIMIT)
    expect(live.plans?.[0]?.title).toBe('Plan 3')
  })

  it('captures from the ask, then the transcript, then the entries', () => {
    const fromAsk = session([], [{ content: 'fallback', status: 'pending' }])
    expect(capturePlanRevision(fromAsk, { rawInput: { plan: '# From ask' } }, [], 10)?.title).toBe('From ask')
    const fromProse = session()
    expect(capturePlanRevision(fromProse, {}, [{ seq: 1, update: chunk('# From prose') }], 11)?.title).toBe('From prose')
    const fromEntries = session([], [{ content: 'From entries', status: 'pending' }])
    expect(capturePlanRevision(fromEntries, {}, [], 12)?.markdown).toBe('- [ ] From entries')
    expect(capturePlanRevision(session(), {}, [], 13)).toBeUndefined()
  })
})
