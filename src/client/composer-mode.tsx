/**
 * ACP-native mode control for the conversation composer
 * (`conversation.input.left` — the seat the slot contract reserves for a small
 * native control).
 *
 * THE TWO MODE CONTROLS NEVER SHARE A SCREEN (audit finding F27): the ACP-mode
 * gate that lets this entry render also occupies the host's Access mode seat
 * with a claim that renders nothing — the host's write policy says nothing
 * about an external agent process, so in the only conversation where this
 * appears this IS the mode switch. What it switches is the agent's own
 * `session/set_mode` vocabulary plus the plugin-level "answer only" pick.
 *
 * The CHIP is just the trigger: the mode MENU is drawn by the shared composer
 * overlay (`openAcpMenu('mode')` in acp-ui.tsx), the same single-open menu the
 * agent/model/thought chips use. Keeping the popup in that one system means
 * two mode menus can never stack, and the mode popup can no longer be painted
 * over/under the agent tag or the dock cards (the reported visual conflict).
 */
import { useEffect, useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { isAnswerOnlyModeId, isPlanExitToolName } from '../protocol.ts'
import { openAcpMenu, useAcpMenu } from './acp-ui.tsx'
import type { AcpSessionHook } from './acp-ui.tsx'
import { answerOnlyModeName, bilingualModeName, planApprovalHint, planApprovalPendingLabel } from './mode-labels.ts'
import { permissionsForSession } from './store.ts'
import type { AcpStore } from './store.ts'

/**
 * The props this occupant actually receives: our injected face plus the
 * framework's session standard kit, of which only `useSession` is read. The
 * session id rides the injected face because the kit's top-level `sessionId`
 * is a newer renderer addition, while the positional inject argument is the
 * contract every version in play honors.
 */
export interface ComposerModeProps {
  /** Injected face: the chat session id this control belongs to. */
  sessionId: string
  /** Framework-bound conversation snapshot hook (`SessionStandardProps.useSession`). */
  useSession: AcpSessionHook
  acp: AcpStore
}

function useUi(acp: AcpStore) {
  return useSyncExternalStore(cb => acp.subscribe(cb), () => acp.getSnapshot())
}

/** The mode control's tooltip (audit finding F27 — never calls the host Access mode "complementary"). */
export function agentModeTitle(agentId: string | undefined, acp: AcpStore): string {
  return acp.label(
    `agent 模式（${agentId ?? 'agent'}）：由 agent 自己定义。NTR 会话里 DSH 的 Access mode 不显示，模式就在此切换。`,
    `agent mode (${agentId ?? 'agent'}): defined by the agent. In an NTR conversation the DSH access mode is not shown, so this is where the mode is switched.`,
  )
}

/**
 * Whether this conversation is one the agent-mode control may serve.
 *
 * An EXPLICIT non-ACP verdict outranks a lingering session row; only while the
 * host has not answered (`undefined`) does a bound session count as proof.
 */
export function agentModeVisible(
  acpMode: boolean | undefined,
  hasBoundSession: boolean,
): boolean {
  if (acpMode === false) return false
  return acpMode === true || hasBoundSession
}

/**
 * The mode the chip shows as in force: a LIVE session is the authority; a
 * RELEASED row only describes the mode the agent was parked ON, so a newer pick
 * (applied by `applyChatChoice` on resume) outranks it, and the configured
 * default outranks the parked row.
 */
export function modeInForce(
  target: { released?: boolean; modes?: { currentModeId?: string } } | undefined,
  persisted: string | undefined,
  fallback?: string,
  configuredDefault?: string,
): string {
  const live = target !== undefined && target.released !== true ? target.modes?.currentModeId : undefined
  return live ?? persisted ?? configuredDefault ?? target?.modes?.currentModeId ?? fallback ?? ''
}

export function AcpComposerMode({ acp, sessionId, useSession }: ComposerModeProps) {
  const ui = useUi(acp)
  const menu = useAcpMenu()
  const dshSessionId = String(sessionId)
  // A fresh chat session has no binding until its first turn creates one, so
  // re-read whenever the running flag settles.
  const running = useSession(snapshot => snapshot.running)

  useEffect(() => {
    void acp.loadChatSessions(dshSessionId)
  }, [acp, dshSessionId, running])

  const bound = ui.chatSessionsFor === dshSessionId ? ui.chatSessions : []
  const target = bound.find(session => session.released !== true) ?? bound[0]
  const isAcp = agentModeVisible(ui.acpMode[dshSessionId], target !== undefined)
  const agentId = target?.agentId
    ?? ui.chatLockedAgent[dshSessionId]
    ?? ui.chatBoundAgent[dshSessionId]
    ?? ui.chatChoice[dshSessionId]?.agentId
    ?? (isAcp ? ui.defaultAgent : undefined)
  const catalog = agentId === undefined ? undefined : ui.seatCatalogs[agentId]
  useEffect(() => {
    if (!isAcp || agentId === undefined || target !== undefined) return
    void acp.loadAgentCatalog(agentId)
  }, [acp, agentId, isAcp, target])

  if (!isAcp) return null
  const modes = target?.modes?.availableModes !== undefined && target.modes.availableModes.length > 0
    ? target.modes.availableModes
    : (catalog?.mode?.choices ?? []).map(choice => ({ id: choice.id, name: choice.name, description: choice.description }))
  if (modes.length === 0) return null
  const persisted = ui.chatChoice[dshSessionId]?.agentId === agentId
    ? ui.chatChoice[dshSessionId]?.mode
    : undefined
  const configuredDefault = agentId === undefined
    ? undefined
    : ui.detectedAgents.find(info => info.id === agentId)?.currentConfig?.defaultMode
  const shownDefault = configuredDefault !== undefined && modes.some(mode => mode.id === configuredDefault)
    ? configuredDefault
    : undefined
  const current = modeInForce(target, persisted, catalog?.mode?.currentValue ?? modes[0]?.id, shownDefault)
  const answerOnly = isAnswerOnlyModeId(current)
  // An ExitPlanMode ask IS a mode decision: while it is parked the chip says the
  // agent is waiting to LEAVE plan mode. Answer-only mode has no such asks (they
  // are refused host-side), so the badge is suppressed there.
  const pendingPlanAsk = !answerOnly && permissionsForSession(ui.permissions, dshSessionId)
    .some(ask => isPlanExitToolName(ask.toolName))
  const preferZh = acp.prefersZh()
  const currentName = modes.find(mode => mode.id === current)?.name
  const currentLabel = answerOnly ? answerOnlyModeName(preferZh) : bilingualModeName(current, currentName, preferZh)
  const chipLabel = pendingPlanAsk ? `${currentLabel} · ${planApprovalPendingLabel(preferZh)}` : currentLabel
  const title = pendingPlanAsk ? `${agentModeTitle(agentId, acp)} ${planApprovalHint(preferZh)}` : agentModeTitle(agentId, acp)
  const open = menu !== null && menu.sessionId === dshSessionId && menu.kind === 'mode'

  return (
    <button
      type="button"
      className={`ntr-mode-button${pendingPlanAsk ? ' is-plan-pending' : ''}${open ? ' is-open' : ''}`}
      aria-label={acp.label('agent 模式', 'agent mode')}
      aria-haspopup="menu"
      aria-expanded={open}
      title={title}
      onClick={(event) => {
        // ONE popup at a time: this is the shared overlay store the agent /
        // model / thought chips already use, so opening it closes theirs.
        openAcpMenu(dshSessionId, 'mode', event.currentTarget)
      }}
    >
      <span className="ntr-mode-value">{chipLabel}</span>
      <span className="ntr-mode-caret" aria-hidden="true">▾</span>
    </button>
  )
}
