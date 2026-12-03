/**
 * Plan UI wiring: the turn-tail plan card and the right-sidebar plan documents.
 *
 * Kept out of `index.tsx` (line ratchet): this is the optional-capability half
 * of the plan feature. The card works from the chat row alone; the document
 * pane is registered only when the host exposes the right sidebar
 * (`ctx.get('sidebarRightTabs')` / `sidebarRight`), so a deployment without it
 * keeps working instead of failing to activate.
 *
 * The sidebar services may arrive AFTER this plugin is applied. A one-shot
 * `service === undefined` guard would then never register the tab type, and
 * `openResource` would throw "no registered tab type claims" forever — exactly
 * the "plan button does nothing" failure. Registration therefore retries on
 * `internal/service`, and `openPlan` reports its outcome so the card can fall
 * back to an inline preview.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SlotComponent } from '@deepseek-ai/dsh-client-ui-slots'
import type { PlanRevision } from '../protocol.ts'
import type { AcpChatInjected } from './acp-ui.tsx'
import type { AcpStore } from './store.ts'
import { PlanTurnCard, PlanTurnWatch, type PlanOpenResult } from './plan-turn.tsx'
import {
  PlanPane, NTR_PLAN_KIND, NTR_PLAN_PATTERN, NTR_PLAN_TAB_ID,
  parsePlanAddress, planAddress, planTabTitle, setPlanPaneServices,
} from './plan-pane.tsx'

/** Structural view of the optional right-sidebar navigation service. */
interface SidebarRightFace {
  openResource(address: string): void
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

/**
 * The turn-tail seat in the running host (0.2.1-rc.5) is a LIST seat keyed by
 * `id` + `inject`; the repo's chat typings (0.1.5-rc.1) still call it a
 * `chain`. Register through a structural face so the runtime contract matches
 * the host the bundle is actually served by.
 */
interface TurnTailSlots {
  inject(name: string, factory: () => () => void): () => void
  register(options: { name: string; id?: string; order?: number; inject?: (sessionId: unknown) => unknown }, component: unknown): () => void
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
  // Omit `kind`: the tab type claims the address by pattern, and naming a kind
  // that is not "in force" would refuse the open. Throws when unclaimed → tell
  // the card so it can show the plan inline instead of a dead button.
  const openPlan = (dshSessionId: string, revisionId: string, title: string): PlanOpenResult => {
    const nav = service<SidebarRightFace>('sidebarRight')
    if (nav === undefined) return 'failed'
    try {
      nav.openResource(planAddress(dshSessionId, revisionId, title))
      return 'sidebar'
    } catch {
      return 'failed'
    }
  }
  ctx.effect(() => {
    let disposeType: (() => void) | undefined
    let disposeBody: (() => void) | undefined
    const attach = (): void => {
      if (disposeType !== undefined) return
      const tabs = service<SidebarTabsFace>('sidebarRightTabs')
      if (tabs === undefined) return
      try {
        disposeType = tabs.register({
          id: NTR_PLAN_TAB_ID,
          kind: NTR_PLAN_KIND,
          patterns: [NTR_PLAN_PATTERN],
          priority: 'extension',
          canOpen: address => parsePlanAddress(address) !== undefined,
          title: address => planTabTitle(address, label('计划', 'Plan')),
        })
        const slots = ctx.slots as unknown as SidebarSlots
        disposeBody = slots.inject('sidebar.right.pane.tab', () => slots.register({
          name: 'sidebar.right.pane.tab',
          key: NTR_PLAN_TAB_ID,
        }, PlanPane))
      } catch {
        disposeBody?.(); disposeBody = undefined
        disposeType?.(); disposeType = undefined
      }
    }
    const stopService = ctx.on('internal/service', attach)
    attach()
    return () => { stopService(); disposeBody?.(); disposeType?.() }
  }, 'dsh-ntr: plan sidebar type + body')
  // The chat-turn watcher reports the latest turn (plan-card anchoring); it
  // renders nothing, riding the session-scoped overlay seat for `useChat`.
  ctx.effect(() => ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay',
    id: 'acp-plan-turn-watch',
    order: 0,
    inject: (sessionId: unknown) => chatFace(sessionId),
  }, PlanTurnWatch as unknown as SlotComponent<any>)), 'dsh-ntr: plan turn watch')
  // The plan card lives in the conversation's TURN TAIL: it appears at the end
  // of the answer that produced the plan, not above the composer.
  ctx.effect(() => {
    const slots = ctx.slots as unknown as TurnTailSlots
    return slots.inject('conversation.chat.turnTail', () => slots.register({
      name: 'conversation.chat.turnTail',
      id: 'acp-plan',
      order: 10,
      inject: (sessionId: unknown) => {
        const dshSessionId = String(sessionId)
        return {
          ...chatFace(sessionId),
          openPlan: (revisionId: string, title: string) => openPlan(dshSessionId, revisionId, title),
        }
      },
    }, PlanTurnCard))
  }, 'dsh-ntr: plan turn card')
}
