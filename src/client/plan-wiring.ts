/**
 * Plan UI wiring: the composer's plan card and the right-sidebar plan
 * documents.
 *
 * Kept out of `index.tsx` (line ratchet): this is the optional-capability half
 * of the plan feature. The card works from the chat row alone; the document
 * pane is registered only when the host exposes the right sidebar
 * (`ctx.get('sidebarRightTabs')` / `sidebarRight`), so a deployment without it
 * keeps working instead of failing to activate.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SlotComponent } from '@deepseek-ai/dsh-client-ui-slots'
import type { PlanRevision } from '../protocol.ts'
import type { AcpChatInjected } from './acp-ui.tsx'
import type { AcpStore } from './store.ts'
import { PlanDock } from './plan-dock.tsx'
import {
  PlanPane, NTR_PLAN_KIND, NTR_PLAN_PATTERN, NTR_PLAN_TAB_ID,
  parsePlanAddress, planAddress, planTabTitle, setPlanPaneServices,
} from './plan-pane.tsx'

/** Structural view of the optional right-sidebar navigation service. */
interface SidebarRightFace {
  openResource(address: string, options?: { kind?: string }): void
}

/** Structural view of the optional right-sidebar tab-type registry. */
interface SidebarTabsFace {
  register(definition: {
    id: string
    kind: string
    patterns?: readonly string[]
    priority?: string
    canOpen?: (address: string) => boolean
    title: (address: string) => string
  }): () => void
}

/** The keyed sidebar body seat (declared by the optional sidebar package). */
interface SidebarSlots {
  inject(name: string, factory: () => () => void): () => void
  register(options: { name: string; key?: string }, component: unknown): () => void
}

/** What the plan UI needs from the plugin entry. */
export interface PlanWiringDeps {
  ctx: Context
  store: AcpStore
  label: (zh: string, en: string) => string
  chatFace: (sessionId: unknown) => AcpChatInjected & { sessionId: string }
  service: <T>(name: string) => T | undefined
}

export function installPlanWiring(deps: PlanWiringDeps): void {
  const { ctx, store, label, chatFace, service } = deps
  // The pane body reads its markdown through the plugin's own RPC (the chat row
  // carries revision metadata only).
  setPlanPaneServices({
    read: async (dshSessionId, revisionId) => {
      const result = await store.call<{ revision?: PlanRevision }>('session/plan-get', { dshSessionId, revisionId })
      return result.revision
    },
    label,
  })
  const openPlan = (dshSessionId: string, revisionId: string, title: string): void => {
    service<SidebarRightFace>('sidebarRight')?.openResource(planAddress(dshSessionId, revisionId, title), { kind: NTR_PLAN_KIND })
  }
  ctx.effect(() => {
    const tabs = service<SidebarTabsFace>('sidebarRightTabs')
    if (tabs === undefined) return () => {}
    return tabs.register({
      id: NTR_PLAN_TAB_ID,
      kind: NTR_PLAN_KIND,
      patterns: [NTR_PLAN_PATTERN],
      priority: 'extension',
      canOpen: address => parsePlanAddress(address) !== undefined,
      title: address => planTabTitle(address, label('计划', 'Plan')),
    })
  }, 'dsh-ntr: plan sidebar type')
  ctx.effect(() => {
    if (service<SidebarTabsFace>('sidebarRightTabs') === undefined) return () => {}
    const slots = ctx.slots as unknown as SidebarSlots
    return slots.inject('sidebar.right.pane.tab', () => slots.register({
      name: 'sidebar.right.pane.tab',
      key: NTR_PLAN_TAB_ID,
    }, PlanPane))
  }, 'dsh-ntr: plan sidebar body')
  ctx.effect(() => ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock',
    id: 'acp-plan',
    order: 5,
    inject: (sessionId: unknown) => {
      const dshSessionId = String(sessionId)
      return {
        ...chatFace(sessionId),
        openPlan: (revisionId: string, title: string) => { openPlan(dshSessionId, revisionId, title) },
      }
    },
  }, PlanDock as unknown as SlotComponent<any>)), 'dsh-ntr: conversation plan dock')
}
