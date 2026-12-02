/**
 * Answer-only enforcement + plan capture over a real stdio ACP child.
 *
 * The mock agent publishes an extra read-only mode via `MOCK_EXTRA_MODES`:
 *  - selecting the plugin-level answer-only pick must set that read-only mode
 *    and REFUSE the following permission ask without showing a card;
 *  - a plan submission (`PERMPLAN`) must be captured as a numbered revision
 *    whose markdown is available through `session/plan-get`.
 */
import { tmpdir } from 'node:os'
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

describe('answer-only mode and captured plans (mock agent)', () => {
  const hub = new EventHub()
  const events: AcpEvent[] = []
  hub.subscribe(event => { events.push(event) })
  const manager = new BridgeManager([{ ...def, id: 'mp', env: { MOCK_EXTRA_MODES: 'read-only,plan' } }], hub, 500)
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

  it('sets the agent read-only mode, then refuses the next ask without a card', async () => {
    expect(await turn('hello')).toContain('MOCK: echo hello')

    await expect(dispatchRpc(manager, 'session/chat-mode-set', { dshSessionId: 'dsh-mp', modeId: 'ntr:answer-only' }))
      .resolves.toEqual({ ok: true, value: { done: true } })
    // The synthetic pick is persisted, while the AGENT runs in its read-only
    // mode (this mock publishes both `read-only` and `plan`; `plan` wins the
    // documented preference order).
    expect(manager.chatChoice('dsh-mp')?.mode).toBe('ntr:answer-only')
    expect(manager.chatSessions('dsh-mp')[0]?.modes?.currentModeId).toBe('plan')

    const since = events.length
    const echo = await turn('PERM keep answering')
    // Refused host-side: no card frame, and the agent got its reject option.
    expect(events.slice(since).some(event => event.type === 'permission/request')).toBe(false)
    expect(echo).toContain('perm=reject1')

    // A harmless READ ask is allowed: the task must finish, not die at a gate.
    const sinceRead = events.length
    const readEcho = await turn('PERMREAD read only')
    expect(events.slice(sinceRead).some(event => event.type === 'permission/request')).toBe(false)
    expect(readEcho).toContain('perm=allow1')
  }, 40_000)

  it('captures an ExitPlanMode submission as a plan revision readable through plan-get', async () => {
    // Ordinary plan mode (not answer-only) so the exit ask reaches the ledger.
    await expect(dispatchRpc(manager, 'session/chat-mode-set', { dshSessionId: 'dsh-mp', modeId: 'plan' }))
      .resolves.toEqual({ ok: true, value: { done: true } })
    await turn('PERMPLAN please approve')

    const plans = manager.chatSessions('dsh-mp')[0]?.plans ?? []
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({ index: 1, title: 'Mock plan' })

    const fetched = await dispatchRpc(manager, 'session/plan-get', { dshSessionId: 'dsh-mp', revisionId: plans[0]?.id })
    expect(fetched).toMatchObject({
      ok: true,
      value: { revision: { title: 'Mock plan', markdown: '# Mock plan\n- step one' } },
    })
  }, 40_000)

  it('keeps the revision list bounded when a later plan replaces it', async () => {
    await turn('PERMPLAN second version')
    const plans = manager.chatSessions('dsh-mp')[0]?.plans ?? []
    // The mock sends the same markdown, so the capture dedupes instead of
    // inventing a new version: the guard against plan-card spam.
    expect(plans).toHaveLength(1)
  }, 40_000)

  it('finishes', async () => {
    answers()
    await manager.shutdownAll()
    expect(tmpdir()).toBeTruthy()
  })
})
