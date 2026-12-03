/**
 * The plan card in the conversation's turn tail, and the chat-turn watcher that
 * anchors it.
 *
 * A plan revision is captured mid-turn (the `ExitPlanMode` ask); the card must
 * appear at the END of that answer, not above the composer. The host broadcasts
 * `plan/updated` on capture; a small session-scoped watcher keeps the store's
 * `latestChatTurn` current, and the store pins `planTurn` to that turn. The
 * turn-tail entry renders one card only on the matching turn, with a version
 * picker for older revisions.
 *
 * Opening is defensive: the sidebar is an optional host capability and
 * `openResource` THROWS when no tab type claims the address (or the service is
 * missing). A failed sidebar open falls back to an inline Markdown preview, so
 * "查看" always works and the button shows its state instead of looking dead.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-primitives'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PlanRevision, PlanRevisionMeta } from '../protocol.ts'
import type { AcpStore } from './store.ts'

/** What the sidebar open attempt did; `failed` switches the card to inline. */
export type PlanOpenResult = 'sidebar' | 'failed'

interface PlanTurnProps {
  acp: AcpStore
  sessionId: string
  /** Open ONE revision in the sidebar; `title` fills the tab chip. */
  openPlan: (revisionId: string, title: string) => PlanOpenResult
}

const DISMISS_KEY = 'ntr-plan-dismissed:'

function useUi(acp: AcpStore) {
  return useSyncExternalStore(cb => acp.subscribe(cb), () => acp.getSnapshot())
}

/** Session-scoped, renders nothing: reports the chat rail's latest turn number. */
export function PlanTurnWatch({ acp, sessionId, useChat }: PlanTurnProps & { useChat: (selector: (snapshot: { navigation: { items(): readonly { turn: number }[] } }) => readonly { turn: number }[]) => readonly { turn: number }[] }) {
  const items = useChat(snapshot => snapshot.navigation.items())
  const turn = items.length === 0 ? 0 : (items[items.length - 1] as { turn: number }).turn
  useEffect(() => { acp.noteLatestChatTurn(sessionId, turn) }, [acp, sessionId, turn])
  return null
}

/** The turn-tail card: names the newest plan revision and opens any version. */
export function PlanTurnCard({ acp, sessionId, openPlan, turn }: PlanTurnProps & { turn: { turn: number } }) {
  const ui = useUi(acp)
  const dshSessionId = String(sessionId)
  const plans: readonly PlanRevisionMeta[] = ui.chatSessionsFor === dshSessionId
    ? ui.chatSessions.find(session => session.released !== true)?.plans ?? ui.chatSessions[0]?.plans ?? []
    : []
  // A watcher failure must not hide the card: fall back to the latest turn.
  const pinned = ui.planTurn[dshSessionId] ?? 0
  const effectiveTurn = pinned !== 0 ? pinned : (ui.latestChatTurn[dshSessionId] ?? 0)
  const [dismissed, setDismissed] = useState<string | undefined>(() => {
    try { return sessionStorage.getItem(DISMISS_KEY + dshSessionId) ?? undefined } catch { return undefined }
  })
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [inline, setInline] = useState<PlanRevision | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [openState, setOpenState] = useState<'idle' | 'opened' | 'inline' | 'failed'>('idle')
  const latestId = plans[plans.length - 1]?.id
  useEffect(() => {
    if (dismissed !== undefined && latestId !== undefined && dismissed !== latestId) setDismissed(undefined)
  }, [dismissed, latestId])
  if (turn.turn !== effectiveTurn || plans.length === 0) return null
  const latest = plans[plans.length - 1] as PlanRevisionMeta | undefined
  if (latest === undefined || dismissed === latest.id) return null
  const label = (zh: string, en: string): string => acp.label(zh, en)
  const activeId = selected ?? latest.id
  const active = plans.find(entry => entry.id === activeId) ?? latest

  const read = async (revisionId: string): Promise<void> => {
    setLoading(true)
    try {
      const result = await acp.call<{ revision?: PlanRevision }>('session/plan-get', { dshSessionId, revisionId })
      const revision = result.revision
      if (revision !== undefined) { setInline(revision); setOpenState('inline') } else { setOpenState('failed') }
    } catch {
      setOpenState('failed')
    } finally {
      setLoading(false)
    }
  }
  const openRevision = (revision: PlanRevisionMeta): void => {
    setSelected(revision.id)
    const result = openPlan(revision.id, revision.title)
    if (result === 'sidebar') {
      setInline(undefined)
      setOpenState('opened')
      window.setTimeout(() => setOpenState('idle'), 1500)
      return
    }
    // Sidebar missing or the address unclaimed: show the plan here instead.
    void read(revision.id)
  }

  return (
    <div className="ntr-plan-card">
      <span className="ntr-plan-icon" aria-hidden="true">▤</span>
      <span className="ntr-plan-title" title={active.title}>{active.title}</span>
      <span className="ntr-plan-meta">
        {label('计划', 'Plan')} · v{active.index} · Markdown
      </span>
      {plans.length > 1 && (
        <select
          className="ntr-plan-version"
          aria-label={label('计划版本', 'plan version')}
          value={activeId}
          onChange={event => {
            const revision = plans.find(entry => entry.id === event.target.value)
            if (revision === undefined) return
            setSelected(revision.id)
            if (inline !== undefined) void read(revision.id)
            else openRevision(revision)
          }}
        >
          {plans.map(revision => (
            <option key={revision.id} value={revision.id}>
              {`v${String(revision.index)} · ${revision.title}`}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        className="ntr-plan-open"
        aria-live="polite"
        disabled={loading}
        onClick={() => { openRevision(active) }}
      >
        {loading
          ? label('读取中…', 'Loading…')
          : openState === 'opened'
            ? label('已打开', 'Opened')
            : openState === 'inline'
              ? label('收起', 'Hide')
              : label('打开', 'Open')}
      </button>
      <button
        type="button"
        className="ntr-plan-dismiss"
        aria-label={label('收起计划卡', 'Dismiss the plan card')}
        onClick={() => {
          setDismissed(latest.id)
          try { sessionStorage.setItem(DISMISS_KEY + dshSessionId, latest.id) } catch { /* private mode */ }
        }}
      >×</button>
      {openState === 'failed' && inline === undefined && (
        <div className="ntr-plan-inline is-empty" role="status">
          {label('侧栏打不开，且计划读取失败，请重新打开。', 'Could not open the sidebar or read this plan; try again.')}
        </div>
      )}
      {inline !== undefined && openState === 'inline' && (
        <div className="ntr-plan-inline">
          {MarkdownText === undefined
            ? <pre className="ntr-plan-pane-pre">{inline.markdown}</pre>
            : <MarkdownText text={inline.markdown} labels={{
              code: {
                copyLabel: label('复制', 'Copy'),
                copiedLabel: label('已复制', 'Copied'),
                toolbarLabels: {
                  codeLabel: label('代码', 'Code'),
                  wrapLabel: label('自动换行', 'Wrap lines'),
                  unwrapLabel: label('不换行', 'No wrap'),
                },
              },
              footnotes: label('脚注', 'Footnotes'),
            }} />}
        </div>
      )}
    </div>
  )
}
