/**
 * The right-sidebar plan pane: one captured NTR plan revision rendered as a
 * Markdown document.
 *
 * Registered as an EXTENSION tab type (`ntr-plan`) with an address per revision
 * (`dsh-resource://ntr-plan/<dshSessionId>/<revisionId>/<title>`), so every
 * version keeps its own tab and an old version stays one click away. The body
 * reads the markdown through `session/plan-get` — the revision list in the chat
 * row only carries metadata — and renders it with the host's Markdown renderer
 * (copyable code blocks included; the mermaid plugin renders fences here too).
 *
 * The sidebar services are OPTIONAL host capabilities: `index.tsx` reads them
 * with `ctx.get` and only registers this type when they exist, so a deployment
 * without the right sidebar simply never opens this pane.
 */
import { useEffect, useState } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-primitives'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PlanRevision } from '../protocol.ts'

/** This tab type's implementation id (also the body's slot key). */
export const NTR_PLAN_TAB_ID = 'dsh-ntr-plan-pane'
/** The page kind (and resource protocol) this plugin owns. */
export const NTR_PLAN_KIND = 'ntr-plan'
/** Address glob claimed by the type. */
export const NTR_PLAN_PATTERN = 'dsh-resource://ntr-plan/**'
const ADDRESS_PREFIX = 'dsh-resource://ntr-plan/'

/** One plan tab address, parsed. */
export interface PlanAddress {
  dshSessionId: string
  revisionId: string
  title?: string
}

/**
 * Build the stable address of one revision. Session id, revision id and title
 * are encoded per segment; the title is a convenience only (the chip text can
 * always be recovered from the address, even after a reload).
 */
export function planAddress(dshSessionId: string, revisionId: string, title?: string): string {
  const segments = [dshSessionId, revisionId, title ?? ''].map(part => encodeURIComponent(part))
  return ADDRESS_PREFIX + segments.join('/')
}

/** Parse an address of this type; anything else answers `undefined`. */
export function parsePlanAddress(address: string): PlanAddress | undefined {
  if (typeof address !== 'string' || !address.startsWith(ADDRESS_PREFIX)) return undefined
  // Tolerate a trailing slash (hosts may normalize resource addresses).
  const rest = address.slice(ADDRESS_PREFIX.length).replace(/\/+$/, '')
  const parts = rest.split('/')
  if (parts.length < 2 || parts.length > 3) return undefined
  let dshSessionId: string
  let revisionId: string
  try {
    dshSessionId = decodeURIComponent(parts[0] as string)
    revisionId = decodeURIComponent(parts[1] as string)
  } catch {
    return undefined
  }
  if (dshSessionId === '' || revisionId === '') return undefined
  let title = ''
  if (parts.length === 3) {
    try { title = decodeURIComponent(parts[2] as string) } catch { title = '' }
  }
  return { dshSessionId, revisionId, ...(title === '' ? {} : { title }) }
}

/** The tab chip's text: the plan title, or a plain "Plan" fallback. */
export function planTabTitle(address: string, fallback: string): string {
  return parsePlanAddress(address)?.title ?? fallback
}

/** Where the markdown comes from (wired by `index.tsx` over the plugin's RPC). */
export type PlanRevisionReader = (dshSessionId: string, revisionId: string) => Promise<PlanRevision | undefined>

interface PlanPaneServices {
  read: PlanRevisionReader
  label: (zh: string, en: string) => string
}

let services: PlanPaneServices | undefined

/** Called once by the client entry; the pane body reads it lazily. */
export function setPlanPaneServices(next: PlanPaneServices): void {
  services = next
}

/** The standard kit props this slot entry declares structurally. */
export interface PlanPaneProps {
  useTabInfo: () => { tab: { navigation: { address: string } } }
}

type PaneState =
  | { status: 'loading' }
  | { status: 'ready'; revision: PlanRevision }
  | { status: 'missing' }
  | { status: 'failed' }

export function PlanPane({ useTabInfo }: PlanPaneProps) {
  const info = useTabInfo()
  const address = info?.tab?.navigation?.address ?? ''
  const parsed = parsePlanAddress(address)
  const [state, setState] = useState<PaneState>({ status: 'loading' })

  useEffect(() => {
    if (parsed === undefined || services === undefined) {
      setState({ status: 'failed' })
      return
    }
    let alive = true
    setState({ status: 'loading' })
    services.read(parsed.dshSessionId, parsed.revisionId)
      .then(revision => {
        if (!alive) return
        setState(revision === undefined ? { status: 'missing' } : { status: 'ready', revision })
      })
      .catch(() => { if (alive) setState({ status: 'failed' }) })
    return () => { alive = false }
  }, [address])

  const label = (zh: string, en: string): string => services?.label(zh, en) ?? zh
  if (parsed === undefined) {
    return <div className="ntr-plan-pane is-empty">{label('这个计划地址无效。', 'This plan address is invalid.')}</div>
  }
  if (state.status !== 'ready') {
    const text = state.status === 'loading'
      ? label('正在读取计划…', 'Loading plan…')
      : state.status === 'missing'
        ? label('该计划版本已被清理，可在对话上方的计划卡里查看其他版本。', 'This plan version was trimmed; use the plan card above the composer for other versions.')
        : label('计划读取失败，请重新打开。', 'Could not load this plan; open it again.')
    return <div className="ntr-plan-pane is-empty" role="status">{text}</div>
  }
  const markdownLabels = {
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
  }
  return (
    <div className="ntr-plan-pane">
      <div className="ntr-plan-pane-head">{state.revision.title}</div>
      <div className="ntr-plan-pane-body">
        {/* An older host may not ship `MarkdownText`; preformatted text keeps
            the plan readable instead of rendering nothing. */}
        {MarkdownText === undefined
          ? <pre className="ntr-plan-pane-pre">{state.revision.markdown}</pre>
          : <MarkdownText text={state.revision.markdown} labels={markdownLabels} />}
      </div>
    </div>
  )
}
