/**
 * Plan capture over a real stdio ACP child: an `ExitPlanMode` submission is
 * stored as a numbered revision and its markdown is readable through
 * `session/plan-get`.
 */
import { describe, expect, it } from 'vitest'
import { AcpLlmAdapter, BridgeManager } from '../../src/bridge.ts'
import { type AcpEvent, type StreamChunk } from '../../src/protocol.ts'
import { dispatchRpc, EventHub } from '../../src/impl.ts'
import { def, hostLoopTurn } from './harness.ts'

async function textOf(chunks: StreamChunk[]): Promise<string> {
  return chunks
    .filter((chunk): chunk is Extract<StreamChunk, { type: 'text-delta' }> => chunk.type === 'text-delta')
    .map(chunk => chunk.text)
    .join('')
}

describe('captured plan revisions (mock agent)', () => {
  const hub = new EventHub()
  const events: AcpEvent[] = []
  hub.subscribe(event => { events.push(event) })
  const manager = new BridgeManager([{ ...def, id: 'mp' }], hub, 500)
  const adapter = new AcpLlmAdapter(manager)
  const answers = hub.subscribe(event => {
    if (event.type === 'permission/request') {
      void dispatchRpc(manager, 'permission/respond', { requestId: event.requestId, optionId: 'allow1' })
    }
  })

  async function turn(text: string): Promise<string> {
    const { chunks } = await hostLoopTurn(adapter, {
      provider: 'acp',
      model: 'mp',
      sessionId: 'dsh-mp',
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
    })
    return textOf(chunks)
  }

  it('captures an ExitPlanMode submission and serves it through plan-get', async () => {
    await turn('hello')
    await expect(dispatchRpc(manager, 'session/chat-mode-set', { dshSessionId: 'dsh-mp', modeId: 'plan' }))
      .resolves.toEqual({ ok: true, value: { done: true } })

    const since = events.length
    await turn('PERMPLAN please approve')
    // The card metadata rides the chat row, the body through the RPC.
    expect(events.slice(since).some(event => event.type === 'plan/updated')).toBe(true)
    const plans = manager.chatSessions('dsh-mp')[0]?.plans ?? []
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({ index: 1, title: 'Mock plan' })

    const fetched = await dispatchRpc(manager, 'session/plan-get', { dshSessionId: 'dsh-mp', revisionId: plans[0]?.id })
    expect(fetched).toMatchObject({
      ok: true,
      value: { revision: { title: 'Mock plan', markdown: '# Mock plan\n- step one' } },
    })
  }, 40_000)

  it('dedupes an identical plan submission instead of inventing a version', async () => {
    await turn('PERMPLAN second version')
    expect(manager.chatSessions('dsh-mp')[0]?.plans ?? []).toHaveLength(1)
  }, 40_000)

  it('finishes', async () => {
    answers()
    await manager.shutdownAll()
  })
})
