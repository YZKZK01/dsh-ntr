/**
 * Sidebar plan addresses (src/client/plan-pane.tsx).
 *
 * The address is the tab's content identity: one per revision, so an older
 * plan keeps its own tab after the agent revises it. These cases pin the
 * round-trip (including CJK titles and ids with separators) and rejection of
 * anything not owned by this tab type.
 */
import { describe, expect, it } from 'vitest'
import { planAddress, parsePlanAddress, planTabTitle } from '../src/client/plan-pane.tsx'

describe('plan tab addresses', () => {
  it('round-trips session, revision and a CJK title', () => {
    const address = planAddress('session-abc', 'r2-123', '虚拟机恢复方案 / v2')
    expect(address).toBe('dsh-resource://ntr-plan/session-abc/r2-123/%E8%99%9A%E6%8B%9F%E6%9C%BA%E6%81%A2%E5%A4%8D%E6%96%B9%E6%A1%88%20%2F%20v2')
    expect(parsePlanAddress(address)).toEqual({
      dshSessionId: 'session-abc',
      revisionId: 'r2-123',
      title: '虚拟机恢复方案 / v2',
    })
  })

  it('keeps the title optional (an address from a host without one still parses)', () => {
    expect(parsePlanAddress('dsh-resource://ntr-plan/session-a/r1-1')).toEqual({
      dshSessionId: 'session-a',
      revisionId: 'r1-1',
    })
    expect(planTabTitle('dsh-resource://ntr-plan/session-a/r1-1', '计划')).toBe('计划')
    expect(planTabTitle(planAddress('session-a', 'r1-1', '标题'), '计划')).toBe('标题')
  })

  it('rejects foreign or malformed addresses', () => {
    expect(parsePlanAddress('dsh-resource://file/session/x/a.md')).toBeUndefined()
    expect(parsePlanAddress('dsh-resource://ntr-plan/only-one-segment')).toBeUndefined()
    expect(parsePlanAddress('dsh-resource://ntr-plan/a/b/c/d')).toBeUndefined()
    expect(parsePlanAddress('')).toBeUndefined()
  })

  it('tolerates a trailing slash and a broken title segment', () => {
    expect(parsePlanAddress('dsh-resource://ntr-plan/session-a/r1-1/')).toEqual({
      dshSessionId: 'session-a',
      revisionId: 'r1-1',
    })
    expect(parsePlanAddress('dsh-resource://ntr-plan/session-a/r1-1/%E0%A4%A')).toEqual({
      dshSessionId: 'session-a',
      revisionId: 'r1-1',
    })
  })
})
