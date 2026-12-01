/**
 * Chat-row plan metadata sync (src/client/store/plan-sync.ts).
 *
 * `session/meta` is the live carrier of a captured plan's metadata; the plan
 * card reads the row. A snapshot without plans must CLEAR a stale list, while
 * an unrelated row keeps its identity (the store's memoization contract).
 */
import { describe, expect, it } from 'vitest'
import { withSessionPlans } from '../src/client/store/plan-sync.ts'

const meta = [
  { id: 'r1-1', index: 1, title: '计划一', updatedAt: 1, chars: 10 },
]

describe('withSessionPlans', () => {
  it('replaces the target row plans and leaves other rows identical', () => {
    const rows = [
      { sessionId: 'a', plans: undefined as typeof meta | undefined },
      { sessionId: 'b', plans: undefined as typeof meta | undefined },
    ]
    const next = withSessionPlans(rows, 'a', meta)
    expect(next[0]?.plans).toEqual(meta)
    expect(next[1]).toBe(rows[1])
  })

  it('clears the list when the snapshot carries none', () => {
    const rows = [{ sessionId: 'a', plans: meta }]
    expect(withSessionPlans(rows, 'a', undefined)[0]?.plans).toBeUndefined()
  })

  it('returns the same array when nothing changed', () => {
    const rows = [{ sessionId: 'a', plans: meta }]
    expect(withSessionPlans(rows, 'b', meta)).toBe(rows)
  })
})
