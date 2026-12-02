/**
 * The plan card in the conversation's turn tail, and the chat-turn watcher that
 * anchors it.
 *
 * A plan revision is captured mid-turn (the `ExitPlanMode` ask); the card must
 * appear at the END of that answer, not above the composer. The host broadcasts
 * `plan/updated` on capture; a small session-scoped watcher keeps the store's
 * `latestChatTurn` current, and the store pins `planTurn` to that turn. The
 * turn-tail entry then renders one card only on the matching turn, with a
 * version picker for older revisions (same behaviour the dock card had).
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { AcpStore } from './store.ts'

interface PlanTurnProps {
  acp: AcpStore
  sessionId: string
  /** Open ONE revision in the sidebar; `title` fills the tab chip. */
  openPlan: (revisionId: string, title: string) => void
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
  const plans = ui.chatSessionsFor === dshSessionId
    ? ui.chatSessions.find(session => session.released !== true)?.plans ?? ui.chatSessions[0]?.plans ?? []
    : []
  const planTurn = ui.planTurn[dshSessionId] ?? 0
  if (turn.turn !== planTurn || plans.length === 0) return null
  const latest = plans[plans.length - 1] as (typeof plans)[number] | undefined
  if (latest === undefined) return null
  const [dismissed, setDismissed] = useSyncDismissed(dshSessionId, latest.id)
  if (dismissed === latest.id) return null
  const label = (zh: string, en: string): string => acp.label(zh, en)
  return (
    <div className="ntr-plan-card">
      <span className="ntr-plan-icon" aria-hidden="true">▤</span>
      <span className="ntr-plan-title" title={latest.title}>{latest.title}</span>
      <span className="ntr-plan-meta">
        {label('计划', 'Plan')} · v{latest.index} · Markdown
      </span>
      {plans.length > 1 && (
        <select
          className="ntr-plan-version"
          aria-label={label('计划版本', 'plan version')}
          value={latest.id}
          onChange={event => {
            const revision = plans.find(entry => entry.id === event.target.value)
            if (revision !== undefined) openPlan(revision.id, revision.title)
          }}
        >
          {plans.map(revision => (
            <option key={revision.id} value={revision.id}>
              {`v${String(revision.index)} · ${revision.title}`}
            </option>
          ))}
        </select>
      )}
      <button type="button" className="ntr-plan-open" onClick={() => { openPlan(latest.id, latest.title) }}>
        {label('打开', 'Open')}
      </button>
      <button
        type="button"
        className="ntr-plan-dismiss"
        aria-label={label('收起计划卡', 'Dismiss the plan card')}
        onClick={() => { dismiss(dshSessionId, latest.id, setDismissed) }}
      >×</button>
    </div>
  )
}

/** Tiny sessionStorage-backed dismissal; mirrors the dock card's contract. */
function useSyncDismissed(sessionId: string, latestId: string) {
  const [dismissed, setDismissed] = useState<string | undefined>(() => {
    try { return sessionStorage.getItem(DISMISS_KEY + sessionId) ?? undefined } catch { return undefined }
  })
  useEffect(() => {
    if (dismissed !== undefined && dismissed !== latestId) setDismissed(undefined)
  }, [latestId])
  return [dismissed, setDismissed] as const
}

function dismiss(sessionId: string, id: string, set: (v: string | undefined) => void): void {
  set(id)
  try { sessionStorage.setItem(DISMISS_KEY + sessionId, id) } catch { /* private mode */ }
}
