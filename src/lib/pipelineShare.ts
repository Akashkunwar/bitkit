import type { Copy } from './outsideConnections'
import { jobFor } from './pipelineJobs'
import { NAME_LIMIT, newPipeline, STEP_LIMIT, tidyStep, type Pipeline, type PipelineStep } from './pipelines'
import { packShare, unpackShare } from './shareLink'

/** One pipeline as a file or a link: its name and steps, never files, run counts or passwords. */

const KIND = 'bitkit-pipeline'
const VERSION = 1
const PREFIX = '#pipeline='

type Shared = { name: string; steps: PipelineStep[] }

/** Says in both languages why a file or link could not be used. */
export class PipelineFileError extends Error {
  readonly copy: Copy
  constructor(en: string, hi: string) {
    super(en)
    this.name = 'PipelineFileError'
    this.copy = { en, hi }
  }
}

const plain = ({ name, steps }: Shared): Shared => ({
  name,
  steps: steps.map(({ toolId, note, settings }) => ({
    toolId,
    ...(note ? { note } : {}),
    ...(settings && Object.keys(settings).length ? { settings } : {}),
  })),
})

export function pipelineFile(pipeline: Shared): File {
  const body = JSON.stringify({ kind: KIND, version: VERSION, ...plain(pipeline) }, null, 2)
  const name = pipeline.name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'pipeline'
  return new File([body], `${name}.json`, { type: 'application/json' })
}

export async function pipelineLink(pipeline: Shared, page: string): Promise<string> {
  // A link value can hold flat things only, so the steps travel as text.
  return page.replace(/#.*$/, '') + PREFIX + (await packShare({ body: JSON.stringify(plain(pipeline)) }))
}

export const isPipelineLink = (hash: string) => hash.startsWith(PREFIX)

function fromParts(value: unknown): Pipeline {
  const { name, steps } = (value ?? {}) as Record<string, unknown>
  const found = Array.isArray(steps) ? steps.map(tidyStep).filter((step): step is PipelineStep => !!step) : []
  if (!found.length) {
    throw new PipelineFileError('There are no steps in it.', 'इसमें कोई चरण नहीं है।')
  }
  if (found.length > STEP_LIMIT) {
    throw new PipelineFileError(
      `It has ${found.length} steps. The most a pipeline can have is ${STEP_LIMIT}.`,
      `इसमें ${found.length} चरण हैं। एक पाइपलाइन में ज़्यादा से ज़्यादा ${STEP_LIMIT} हो सकते हैं।`,
    )
  }
  const title = typeof name === 'string' ? name.trim().slice(0, NAME_LIMIT) : ''
  return { ...newPipeline(title || 'Pipeline'), steps: found }
}

export function readPipelineFile(text: string): Pipeline {
  let value: Record<string, unknown> | null
  try {
    value = JSON.parse(text) as Record<string, unknown> | null
  } catch {
    value = null
  }
  if (value && typeof value === 'object' && value.app === 'bitkit') {
    throw new PipelineFileError(
      'This is a full BitKit backup, not one pipeline. Restore it in Data & settings.',
      'यह BitKit का पूरा बैकअप है, एक पाइपलाइन नहीं। इसे डेटा और सेटिंग में जाकर वापस लाएँ।',
    )
  }
  if (!value || typeof value !== 'object' || value.kind !== KIND) {
    throw new PipelineFileError(
      'This is not a pipeline file. Choose a file saved with “Save as a file” on this page.',
      'यह पाइपलाइन की फ़ाइल नहीं है। वह फ़ाइल चुनें जो इस पेज पर “फ़ाइल में सेव करें” से बनी हो।',
    )
  }
  if (typeof value.version !== 'number' || value.version > VERSION) {
    throw new PipelineFileError(
      'This file comes from a newer BitKit. Reload this page to update, then try again.',
      'यह फ़ाइल नए BitKit से आई है। अपडेट के लिए यह पेज फिर से लोड करें, फिर कोशिश करें।',
    )
  }
  return fromParts(value)
}

export async function readPipelineLink(hash: string): Promise<Pipeline> {
  const found = await unpackShare(hash.slice(PREFIX.length))
  try {
    if (typeof found?.body === 'string') return fromParts(JSON.parse(found.body))
  } catch (err) {
    if (err instanceof PipelineFileError) throw err
  }
  throw new PipelineFileError(
    'This link is damaged or was cut short. Ask for it again, or for the file.',
    'यह लिंक ख़राब है या अधूरा है। इसे दोबारा मँगाएँ, या फ़ाइल मँगाएँ।',
  )
}

/** What the sender typed: reminders, and texts such as a watermark. Worth a look before sharing. */
export function typedWords(pipeline: Shared): string[] {
  return pipeline.steps.flatMap(({ toolId, note, settings = {} }) => {
    const texts = (jobFor(toolId)?.fields ?? []).flatMap((field) =>
      field.kind === 'text' && settings[field.key] !== field.standard ? [String(settings[field.key] ?? '')] : [],
    )
    return [note ?? '', ...texts].filter((words) => words.trim())
  })
}
