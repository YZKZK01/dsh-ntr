/**
 * The plan card above the composer (`conversation.input.dock`).
 *
 * NTR plan mode is the agent's own: the host captures the submitted plan into
 * numbered revisions on the conversation record. This card names the newest
 * revision, offers `打开` (opens that revision's document in the right sidebar)
 * and — when more than one version exists — a version picker listing every
 * captured version, so an older plan is never lost when the agent revises it.
 * It never opens by itself (user decision: no auto-open); dismissing hides the
 * card for the newest revision only, and a new revision brings it back.
 */
import { useEffect, useSyncExternalStore, useState } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { AcpStore } from './store.ts'

export interface PlanDockProps {
  acp: AcpStore
  sessionId: string
  /** Open ONE revision in the sidebar; `title` fills the tab chip. */
  openPlan: (revisionId: string, title: string) => void
}

const DISMISS_KEY = 'ntr-plan-dismissed:'

function useUi(acp: AcpStore) {
  return useSyncExternalStore(cb => acp.subscribe(cb), () => acp.getSnapshot())
}

export function PlanDock({ acp, sessionId, openPlan }: PlanDockProps) {
  const ui = useUi(acp)
  const dshSessionId = String(sessionId)
  const row = ui.chatSessionsFor === dshSessionId
    ? ui.chatSessions.find(session => session.released !== true) ?? ui.chatSessions[0]
    : undefined
  const plans = row?.plans ?? []
  const latest = plans[plans.length - 1]
  const [dismissed, setDismissed] = useState<string | undefined>(() => {
    try { return sessionStorage.getItem(DISMISS_KEY + dshSessionId) ?? undefined } catch { return undefined }
  })
  // A newer revision un-dismisses the card; the stored id only silences the
  // version it was written for.
  useEffect(() => {
    if (latest === undefined) return
    if (dismissed !== undefined && dismissed !== latest.id) setDismissed(undefined)
  }, [latest?.id])
  if (latest === undefined) return null
  if (dismissed === latest.id) return null
  const preferZh = acp.prefersZh()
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
        onClick={() => {
          setDismissed(latest.id)
          try { sessionStorage.setItem(DISMISS_KEY + dshSessionId, latest.id) } catch { /* private mode */ }
        }}
      >×</button>
    </div>
  )
}
