/**
 * The composer's agent-mode menu model.
 *
 * Split out of `session-controls.tsx` (line-ratchet) so the picker itself stays
 * wiring: this module owns the row list (the agent's own modes) and the inputs
 * the chip and the menu share.
 */
import type { AcpChatInjected, AcpMenuItem, AcpMenuSection } from './acp-ui.tsx'
import type { AcpConversationChoice, AgentCatalogResult, ChatSessionView } from '../protocol.ts'
import { isPlanExitToolName } from '../protocol.ts'
import { bilingualModeOption } from './mode-labels.ts'
import { modeInForce } from './composer-mode.tsx'

/** Fields the mode picker adds to the shared `MenuContext`. */
export interface ModeMenuFields {
  modes?: readonly { id: string; name?: string; description?: string }[]
  /** The mode in force. */
  modeInForce?: string
  pendingPlanAsk?: boolean
}

/** What the menu and the chip compute from one conversation. */
export interface ModeMenuInputs {
  modes: readonly { id: string; name?: string; description?: string }[]
  modeInForce: string
  pendingPlanAsk: boolean
}

/**
 * Resolve the mode picker's inputs. The live session's `availableModes` win;
 * the probed catalog covers the window before a session exists.
 */
export function modeMenuInputs(args: {
  bound?: ChatSessionView
  catalog?: AgentCatalogResult
  choice?: AcpConversationChoice
  agentId?: string
  configuredDefault?: string
  sessionId: string
  pendingPermissions: readonly { toolName: string }[]
}): ModeMenuInputs {
  const liveModes = args.bound?.modes?.availableModes ?? []
  const modes = liveModes.length > 0 ? liveModes : (args.catalog?.mode?.choices ?? [])
  const persisted = args.choice?.agentId === args.agentId ? args.choice?.mode : undefined
  const shownDefault = args.configuredDefault !== undefined && modes.some(mode => mode.id === args.configuredDefault)
    ? args.configuredDefault
    : undefined
  const shown = modeInForce(args.bound, persisted, args.catalog?.mode?.currentValue ?? modes[0]?.id, shownDefault)
  return {
    modes,
    modeInForce: shown,
    pendingPlanAsk: args.pendingPermissions.some(perm => isPlanExitToolName(perm.toolName)),
  }
}

/** The mode picker's section: one row per mode the agent publishes. */
export function modeSection(context: { acp: AcpChatInjected['acp'] } & ModeMenuFields): AcpMenuSection {
  const preferZh = context.acp.prefersZh()
  const inForce = context.modeInForce ?? ''
  const items: AcpMenuItem[] = (context.modes ?? []).map(mode => ({
    id: mode.id,
    label: bilingualModeOption(mode.id, mode.name, preferZh),
    active: mode.id === inForce,
  }))
  return { id: 'mode', items }
}
