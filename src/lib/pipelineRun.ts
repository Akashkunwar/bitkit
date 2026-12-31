import { MOVED_IDS } from '../catalog/moved'

/**
 * Walking through a pipeline by hand: which step it is at, and what the open
 * tool has made so far. Every download and every Send to row comes through
 * here, so this file stays small; the pipelines themselves are in pipelines.ts.
 */

export type RunState = {
  pipelineId: string
  index: number
  startedAt: number
  /** The tool of each step, to notice when Send to does what Continue would have done. */
  tools?: string[]
}

export type PipelineOutput = {
  files?: File[]
  text?: string
  /** Makes the files on demand. Null means they could not be made, so nothing should be sent. */
  prepare?: () => Promise<File[] | null>
}

export type StepOutput = PipelineOutput & {
  /** The id of the tool it is in. */
  from: string
  /** Still what the visitor put in, not something the tool made. */
  original?: boolean
}

const RUN_KEY = 'bitkit-pipeline-run'
const CHANGED = 'bitkit-pipeline'

/** One entry per place that offers something, the newest last. */
const offered = new Map<unknown, StepOutput>()
/** Downloads made during a run. Many tools hand over their result in no other way. */
let saved: { path: string; files: File[] } | null = null

/** `owner` is whoever offers it. Offering nothing takes back what that owner offered before. */
export function reportPipelineOutput(owner: unknown, output: StepOutput | null): void {
  offered.delete(owner)
  if (output && (output.files?.length || output.text?.trim())) offered.set(owner, output)
}

export function noteSavedFile(blob: Blob, name: string): void {
  if (!readRun()) return
  const path = window.location.pathname
  const before = saved?.path === path ? saved.files.filter((file) => file.name !== name) : []
  saved = { path, files: [...before, new File([blob], name, { type: blob.type })] }
}

/** Everything made in one tool, best first: its results, then its downloads, then what was put into it. */
export function outputsOf(toolId: string, isItsPath: (path: string) => boolean): StepOutput[] {
  const here = [...offered.values()].reverse().filter((output) => output.from === toolId)
  return [
    ...here.filter((output) => !output.original),
    ...(saved && isItsPath(saved.path) ? [{ from: toolId, files: saved.files }] : []),
    ...here.filter((output) => output.original),
  ]
}

/** Kept in sessionStorage so a reload does not lose the place. */
export function readRun(): RunState | null {
  try {
    const raw = sessionStorage.getItem(RUN_KEY)
    const state = raw ? (JSON.parse(raw) as RunState) : null
    return state && typeof state.pipelineId === 'string' && Number.isInteger(state.index) ? state : null
  } catch {
    return null
  }
}

/** Every start, step and stop goes through here, so nothing made earlier can slip into the next step. */
export function writeRun(state: RunState | null): void {
  offered.clear()
  saved = null
  try {
    if (state) sessionStorage.setItem(RUN_KEY, JSON.stringify(state))
    else sessionStorage.removeItem(RUN_KEY)
  } catch {
    /* private mode */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED))
}

export function watchRun(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange)
  return () => window.removeEventListener(CHANGED, onChange)
}

let visit = 0

/** Changes when a tool has to start afresh although its address stays the same. The app shell uses it as a key. */
export const toolVisit = () => visit

/** Two steps in a row can use one tool. Its page would stay open with the files of the step before still in it. */
export function openAfresh(): void {
  visit += 1
  window.dispatchEvent(new Event(CHANGED))
}

export function startRun(pipeline: { id: string; steps: readonly { toolId: string }[] }): RunState {
  const state: RunState = {
    pipelineId: pipeline.id,
    index: 0,
    startedAt: Date.now(),
    tools: pipeline.steps.map((step) => step.toolId),
  }
  writeRun(state)
  return state
}

export function advanceRun(state: RunState): RunState {
  const next = { ...state, index: state.index + 1 }
  writeRun(next)
  return next
}

export function endRun(): void {
  writeRun(null)
}

/** Send to was pressed. When it leads to the next step, the pipeline moves on as well. */
export function followSend(from: string, to: string): void {
  const run = readRun()
  const is = (index: number, id: string) => {
    const saved = run?.tools?.[index]
    return !!saved && (MOVED_IDS[saved] ?? saved) === id
  }
  if (run && is(run.index, from) && is(run.index + 1, to)) advanceRun(run)
}
