import { getPref, setPref, updatePref, watchPref } from './db'
import { payloadFor } from './fileRoutes'
import { fileKind, type HandoffPayload } from './handoff'
import { toolText } from './hiTools'
import type { Language } from './i18n'
import { splitLanguage } from './localePath'
import { brokenLinks, stepTool } from './pipelineFlow'
import { cleanSettings, jobFor, type StepSettings } from './pipelineJobs'
import { advanceRun, endRun, outputsOf, readRun, type StepOutput } from './pipelineRun'
import { toolForPath, tools, type ToolMeta } from '../registry'

/**
 * A pipeline is a saved sequence of tools with their settings. When every step
 * is one BitKit can do by itself (pipelineJobs.ts) it runs in one go. Any other
 * one is walked by hand: each tool opens in turn with the last result in it.
 *
 * It stores the route, never the files.
 */

const KEY = 'pipelines'

export type PipelineStep = {
  toolId: string
  /** A reminder in the visitor's own words, shown when the step comes up. */
  note?: string
  /** Only for steps that can run by themselves. Passwords are never in here. */
  settings?: StepSettings
}

export type Pipeline = {
  id: string
  name: string
  steps: PipelineStep[]
  createdAt: number
  runs: number
}

export const NAME_LIMIT = 80
export const NOTE_LIMIT = 200
export const STEP_LIMIT = 20

export function newPipeline(name = 'New pipeline'): Pipeline {
  return { id: crypto.randomUUID(), name, steps: [], createdAt: Date.now(), runs: 0 }
}

/** A step from storage, a file or a link, with anything unknown or out of range taken out. Null when it is no step. */
export function tidyStep(value: unknown): PipelineStep | null {
  if (!value || typeof value !== 'object') return null
  const { toolId, note, settings } = value as Record<string, unknown>
  if (typeof toolId !== 'string' || !toolId) return null
  const step: PipelineStep = { toolId }
  if (typeof note === 'string' && note.trim()) step.note = note.slice(0, NOTE_LIMIT)
  const job = jobFor(toolId)
  if (job) step.settings = cleanSettings(job, settings)
  return step
}

function tidyList(stored: unknown): Pipeline[] {
  if (!Array.isArray(stored)) return []
  return stored.flatMap((item: Partial<Pipeline> | null) =>
    item && typeof item.id === 'string' && Array.isArray(item.steps)
      ? [
          {
            id: item.id,
            name: String(item.name ?? '').slice(0, NAME_LIMIT),
            steps: item.steps.map(tidyStep).filter((step): step is PipelineStep => !!step),
            createdAt: Number(item.createdAt) || 0,
            runs: Number(item.runs) || 0,
          },
        ]
      : [],
  )
}

export async function listPipelines(): Promise<Pipeline[]> {
  return tidyList(await getPref<unknown>(KEY, []))
}

/** Calls back with the list now and whenever this tab or another one changes it. */
export function watchPipelines(onList: (list: Pipeline[]) => void, onError?: (error: unknown) => void): () => void {
  return watchPref<unknown>(KEY, [], (stored) => onList(tidyList(stored)), onError)
}

export async function savePipelines(list: Pipeline[]): Promise<void> {
  await setPref(KEY, list)
}

/** Changes the stored list itself, so a pipeline added in another tab is not lost. */
export async function changePipelines(change: (list: Pipeline[]) => Pipeline[]): Promise<Pipeline[]> {
  return updatePref<unknown>(KEY, [], (stored) => change(tidyList(stored))).then(tidyList)
}

/** `at` puts a deleted pipeline back where it was. */
export function upsertPipeline(pipeline: Pipeline, at = Infinity): Promise<Pipeline[]> {
  return changePipelines((list) =>
    list.some((item) => item.id === pipeline.id)
      ? list.map((item) => (item.id === pipeline.id ? pipeline : item))
      : [...list.slice(0, at), pipeline, ...list.slice(at)],
  )
}

export function deletePipeline(id: string): Promise<Pipeline[]> {
  return changePipelines((list) => list.filter((item) => item.id !== id))
}

export function countRun(id: string): Promise<Pipeline[]> {
  return changePipelines((list) => list.map((item) => (item.id === id ? { ...item, runs: item.runs + 1 } : item)))
}

/** Steps whose tool no longer exists, so a stale pipeline fails loudly. */
export function missingSteps(pipeline: Pick<Pipeline, 'steps'>): string[] {
  return pipeline.steps.filter((step) => !stepTool(step.toolId)).map((step) => step.toolId)
}

/** True when BitKit can do the whole pipeline without opening a tool. */
export function runsByItself(pipeline: Pick<Pipeline, 'steps'>): boolean {
  const { steps } = pipeline
  return steps.length > 0 && steps.every((step) => !!jobFor(step.toolId)) && !brokenLinks(steps).length
}

export function pathForStep(step: PipelineStep): string | null {
  return stepTool(step.toolId)?.path ?? null
}

export function titleForStep(step: PipelineStep, language: Language = 'en'): string {
  const tool = stepTool(step.toolId)
  if (tool) return toolText(language, tool).title
  return language === 'hi' ? `अनजान उपकरण (${step.toolId})` : `Unknown tool (${step.toolId})`
}

// --- walking through one by hand ---

export async function continueRun(): Promise<{ path: string } | { done: true } | { gone: string } | null> {
  const run = readRun()
  if (!run) return null
  const pipeline = (await listPipelines()).find((p) => p.id === run.pipelineId)
  if (!pipeline) {
    endRun()
    return null
  }
  const step = pipeline.steps[run.index + 1]
  if (!step) {
    endRun()
    return { done: true }
  }
  const path = pathForStep(step)
  if (!path) return { gone: step.toolId }
  advanceRun(run)
  return { path }
}

/** What Continue would hand over: a result, only the untouched original, something the next tool cannot open, or nothing. */
export type StepResult = { state: 'ready' | 'original'; output: StepOutput } | { state: 'unfit' | 'none' }

function fitTo(output: StepOutput, tool: ToolMeta): StepOutput | null {
  const accepts = tool.accepts ?? []
  const files = output.files?.filter((file) => {
    const kind = fileKind(file)
    return !!kind && accepts.includes(kind)
  })
  const text = accepts.includes('text') ? output.text : undefined
  return files?.length || text?.trim() ? { ...output, files: files?.length ? files : undefined, text } : null
}

/** Only ever looks at what the tool of this step made, never at another tool that was open in between. */
export function stepResult(toolId: string, next: ToolMeta): StepResult {
  const id = stepTool(toolId)?.id ?? toolId
  const found = outputsOf(id, (path) => toolForPath(splitLanguage(path).path)?.id === id)
  const made = found.filter((output) => !output.original)
  // With something made that the next tool cannot open, the untouched file is no answer: it would undo the step.
  for (const output of made.length ? made : found) {
    const fit = fitTo(output, next)
    if (fit) return { state: fit.original ? 'original' : 'ready', output: fit }
  }
  return { state: made.length ? 'unfit' : 'none' }
}

/** The payload for the next tool, or null when the files could not be made. */
export async function handOver(output: StepOutput, next: ToolMeta): Promise<HandoffPayload | null> {
  const made = output.prepare && output.files ? await output.prepare() : output.files
  if (made === null) return null
  return { ...(await payloadFor(next, made ?? [], output.text)), from: 'pipeline' }
}

/** Suggests a pipeline from the tools you have just moved between. */
export function suggestFromTrail(trail: string[]): PipelineStep[] {
  const steps: PipelineStep[] = []
  for (const toolId of trail) {
    if (steps[steps.length - 1]?.toolId === toolId) continue
    if (tools.some((t) => t.id === toolId)) steps.push({ toolId })
  }
  return steps
}

export { advanceRun, endRun, readRun, reportPipelineOutput, startRun } from './pipelineRun'
