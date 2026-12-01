/**
 * Capture one plan revision from what the agent produced, and keep the bounded
 * history on the live session.
 *
 * ACP agents own plan mode. codebuddy submits a plan by calling
 * `ExitPlanMode`: its arguments are empty and the plan markdown is the assistant
 * prose immediately before that tool call (verified against codebuddy's own
 * session log). Other agents may put the plan on `toolCall.rawInput`, and a few
 * only publish structured `plan` entries — this module accepts all three,
 * preferring the most complete form.
 *
 * Kept out of `agent-bridge.ts` because that file is locked to a line budget;
 * the bridge only calls {@link capturePlanRevision} and persists/broadcasts.
 * Pure logic: no Node APIs, transcript entries are passed in, so tests can
 * drive it without a process.
 */
import type { PlanRevision } from '../protocol.ts'
import {
  PLAN_HISTORY_LIMIT,
  PLAN_MARKDOWN_MAX,
  PLAN_TOTAL_MAX,
} from '../protocol.ts'
import type { LiveSession } from './live-session.ts'

/** One entry as `Transcript.since()` returns it. */
export interface PlanTranscriptEntry {
  seq: number
  update: unknown
}

const rawInputOf = (toolCall: unknown): Record<string, unknown> | undefined => {
  const row = (typeof toolCall === 'object' && toolCall !== null ? toolCall : {}) as Record<string, unknown>
  const raw = (typeof row.rawInput === 'object' && row.rawInput !== null ? row.rawInput : undefined)
    ?? (typeof row.input === 'object' && row.input !== null ? row.input : undefined)
  return raw as Record<string, unknown> | undefined
}

/** The plain text of one ACP content block (text block, `{text}`, or a string). */
export function planContentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (content === null || typeof content !== 'object') return ''
  const row = content as Record<string, unknown>
  if (typeof row.text === 'string') return row.text
  return ''
}

/**
 * A plan carried on the ask's own arguments (`rawInput.plan` /
 * `planMarkdown` / `plan`) — the most authoritative form when present.
 */
export function planMarkdownFromAsk(toolCall: unknown): string | undefined {
  const raw = rawInputOf(toolCall)
  if (raw === undefined) return undefined
  for (const key of ['plan', 'planMarkdown', 'plan_markdown', 'markdown']) {
    const value = raw[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  return undefined
}

/**
 * The assistant prose of the current turn: every `agent_message_chunk` after the
 * last `user_message_chunk`. In codebuddy's plan flow that is exactly the plan
 * document presented for approval.
 */
export function planMarkdownFromTranscript(entries: readonly PlanTranscriptEntry[]): string | undefined {
  const parts: string[] = []
  let collecting = false
  for (let i = entries.length - 1; i >= 0; i--) {
    const update = (entries[i] as PlanTranscriptEntry).update as Record<string, unknown> | undefined
    if (update === undefined) continue
    const kind = update.sessionUpdate
    if (kind === 'agent_message_chunk') {
      const text = planContentText(update.content)
      // Skip empty chunks without ending the block (a marker-only chunk can sit
      // between two text chunks of the same message).
      if (text !== '') { parts.push(text); collecting = true }
      continue
    }
    // ACP transcripts carry no user-message frame: the turn boundary is the
    // first NON-prose frame (a tool card, reasoning block, or plan update). The
    // plan is the contiguous prose immediately before the exit ask, so the
    // first such frame ends the capture.
    if (collecting) break
  }
  const markdown = parts.reverse().join('').trim()
  return markdown === '' ? undefined : markdown
}

/**
 * A markdown checklist built from the agent's structured `plan` entries, used
 * only when neither the ask nor the prose carries the document.
 */
export function planMarkdownFromEntries(plan: unknown): string | undefined {
  if (!Array.isArray(plan) || plan.length === 0) return undefined
  const lines: string[] = []
  for (const entry of plan) {
    if (entry === null || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const content = typeof row.content === 'string' ? row.content.trim() : ''
    if (content === '') continue
    const status = typeof row.status === 'string' ? row.status : 'pending'
    const box = status === 'completed' ? '- [x] ' : '- [ ] '
    lines.push(box + content.replace(/\s*\n\s*/g, ' '))
  }
  return lines.length === 0 ? undefined : lines.join('\n')
}

/** The plan title: first ATX heading, else first non-empty line, else "Plan". */
export function planTitleOf(markdown: string): string {
  const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*$/m.exec(markdown)
  if (heading?.[1] !== undefined && heading[1].trim() !== '') return heading[1].trim().slice(0, 120)
  for (const line of markdown.split('\n')) {
    const trimmed = line.trim()
    if (trimmed !== '') return trimmed.slice(0, 120)
  }
  return 'Plan'
}

/** FNV-1a over the markdown, used to skip an unchanged plan submission. */
export function planFingerprint(markdown: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < markdown.length; i++) {
    hash ^= markdown.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/**
 * Append one revision, or return `undefined` when the plan is empty or identical
 * to the newest stored version. Enforces the history/size caps by dropping the
 * OLDEST revisions (the newest one is always kept).
 */
export function appendPlanRevision(session: LiveSession, markdown: string, now = Date.now()): PlanRevision | undefined {
  const trimmed = markdown.trim()
  if (trimmed === '') return undefined
  const clipped = trimmed.length > PLAN_MARKDOWN_MAX ? trimmed.slice(0, PLAN_MARKDOWN_MAX) : trimmed
  const existing = session.plans ?? []
  const newest = existing[existing.length - 1]
  if (newest !== undefined && newest.markdown === clipped) return undefined
  const index = (newest?.index ?? 0) + 1
  const revision: PlanRevision = {
    id: `r${String(index)}-${String(now)}`,
    index,
    title: planTitleOf(clipped),
    updatedAt: now,
    chars: clipped.length,
    markdown: clipped,
  }
  const next = [...existing, revision]
  let total = next.reduce((sum, entry) => sum + entry.markdown.length, 0)
  while (next.length > PLAN_HISTORY_LIMIT || total > PLAN_TOTAL_MAX) {
    if (next.length <= 1) break
    const dropped = next.shift() as PlanRevision
    total -= dropped.markdown.length
  }
  session.plans = next
  return revision
}

/**
 * Build and store the revision for one `ExitPlanMode` submission.
 *
 * `entries` is the current transcript tail (`Transcript.since(0)`); the session's
 * own structured `plan` list is the last-resort fallback.
 */
export function capturePlanRevision(session: LiveSession, toolCall: unknown, entries: readonly PlanTranscriptEntry[], now = Date.now()): PlanRevision | undefined {
  const markdown = planMarkdownFromAsk(toolCall)
    ?? planMarkdownFromTranscript(entries)
    ?? planMarkdownFromEntries(session.plan)
  if (markdown === undefined) return undefined
  return appendPlanRevision(session, markdown, now)
}
