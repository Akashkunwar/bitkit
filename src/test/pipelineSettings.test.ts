// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument } from '@cantoo/pdf-lib'
import { cleanSettings, describeSettings, jobFor, JOBS, readNumber } from '../lib/pipelineJobs'
import { stepTool } from '../lib/pipelineFlow'
import {
  isPipelineLink,
  pipelineFile,
  pipelineLink,
  readPipelineFile,
  readPipelineLink,
  typedWords,
} from '../lib/pipelineShare'
import { fromStarter, STARTERS } from '../lib/pipelineStarters'
import { runSteps, StepFailure, WORKING_STEPS } from '../lib/pipelineSteps'
import { newPipeline, runsByItself, tidyStep, type PipelineStep } from '../lib/pipelines'
import { pdfPageCount } from '../lib/pdfPages'

const pdf = async (pages: number, name: string) => {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i += 1) doc.addPage([200, 300])
  return new File([(await doc.save()).slice().buffer as ArrayBuffer], name, { type: 'application/pdf' })
}
const step = (toolId: string, settings = {}): PipelineStep => tidyStep({ toolId, settings })!
const count = async (file: File) => pdfPageCount(new Uint8Array(await file.arrayBuffer()))

describe('settings of a step', () => {
  it('has work for every step it describes, each under a real tool', () => {
    expect([...WORKING_STEPS].sort()).toEqual(Object.keys(JOBS).sort())
    expect(Object.keys(JOBS).filter((id) => stepTool(id)?.id !== id)).toEqual([])
  })

  it('replaces what it cannot use with the standard setting', () => {
    const job = jobFor('compress')!
    const clean = cleanSettings(job, { size: 'huge', longest: 1e9, limit: '', format: 'png', extra: 'x', __proto__: 1 })
    expect(clean).toMatchObject({ size: 'longest', longest: 1600, limit: '', format: 'png' })
    expect(clean).not.toHaveProperty('extra')
    expect(jobFor('constructor')).toBeNull()
  })

  it('never keeps a password', () => {
    expect(cleanSettings(jobFor('pdflock')!, { password: 'hunter2' })).toEqual({})
  })

  it('reads numbers in other scripts and with a comma', () => {
    const mb = jobFor('shrink')!.fields.find((field) => field.key === 'limit')!
    if (mb.kind !== 'number') throw new Error('not a number')
    expect(readNumber(mb, '१,५')).toBe(1.5)
    expect(readNumber(mb, '')).toBe('')
    expect(readNumber(mb, 'abc')).toBeNull()
    expect(readNumber(mb, '0')).toBeNull()
  })

  it('has every word in both languages', () => {
    for (const job of Object.values(JOBS)) {
      for (const field of job.fields) {
        expect(field.label.hi).not.toBe(field.label.en)
        if (field.hint) expect(field.hint.hi).toMatch(/[ऀ-ॿ]/)
      }
    }
    const job = jobFor('compress')!
    expect(describeSettings(job, cleanSettings(job, { limit: 200 }), 'en')).toContain('200')
  })
})

describe('ready-made pipelines', () => {
  it('there are at least five, and all of them run by themselves with the settings as written', () => {
    expect(STARTERS.length).toBeGreaterThanOrEqual(5)
    for (const starter of STARTERS) {
      const made = fromStarter(starter, 'hi')
      expect(made.name).toBe(starter.name.hi)
      expect(runsByItself(made), starter.id).toBe(true)
      starter.steps.forEach(({ settings = {} }, index) => expect(made.steps[index].settings).toMatchObject(settings))
    }
  })
})

describe('sharing one pipeline', () => {
  const pipeline = {
    ...newPipeline('प्लान A/B'),
    runs: 7,
    steps: [{ ...step('stamp', { mark: 'Asha' }), note: 'नीला लोगो' }, step('pdflock')],
  }

  it('comes back the same from a file, as a new pipeline', async () => {
    const file = pipelineFile(pipeline)
    expect(file.name).toBe('प्लान A B.json')
    const back = readPipelineFile(await file.text())
    expect(back.steps).toEqual(pipeline.steps)
    expect(back.name).toBe(pipeline.name)
    expect(back.id).not.toBe(pipeline.id)
    expect(back.runs).toBe(0)
  })

  it('comes back the same from a link, and says when the link is cut short', async () => {
    const link = await pipelineLink(pipeline, 'https://example.test/hi/pipelines')
    const hash = new URL(link).hash
    expect(isPipelineLink(hash)).toBe(true)
    expect((await readPipelineLink(hash)).steps).toEqual(pipeline.steps)
    await expect(readPipelineLink(hash.slice(0, 30))).rejects.toMatchObject({ name: 'PipelineFileError' })
  })

  it('explains every file it cannot use', () => {
    expect(() => readPipelineFile('{')).toThrow(/not a pipeline file/)
    expect(() => readPipelineFile('null')).toThrow(/not a pipeline file/)
    expect(() => readPipelineFile('{"app":"bitkit","prefs":{}}')).toThrow(/full BitKit backup/)
    expect(() => readPipelineFile('{"kind":"bitkit-pipeline","version":2,"steps":[]}')).toThrow(/newer/)
    expect(() => readPipelineFile('{"kind":"bitkit-pipeline","version":1,"steps":[{"x":1}]}')).toThrow(/no steps/)
    const many = JSON.stringify({ kind: 'bitkit-pipeline', version: 1, steps: Array(21).fill({ toolId: 'strip' }) })
    expect(() => readPipelineFile(many)).toThrow(/21 steps/)
  })

  it('points out what the sender typed', () => {
    expect(typedWords(pipeline)).toEqual(['नीला लोगो', 'Asha'])
  })
})

describe('running PDF steps', () => {
  it('merges, numbers and keeps the text in one go', async () => {
    const seen: number[] = []
    const { files, notes } = await runSteps(
      [step('pages', { what: 'merge' }), step('stamp'), step('shrink', { how: 'text' })],
      [await pdf(2, 'a.pdf'), await pdf(3, 'b.pdf')],
      { onProgress: (at) => seen.push(at) },
    )
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('merged.pdf')
    expect(await count(files[0])).toBe(5)
    expect(notes).toEqual([])
    expect(new Set(seen)).toEqual(new Set([0, 1, 2]))
  })

  it('cuts and splits, reads a range in Hindi digits, and does not reuse the name of the original', async () => {
    const kept = await runSteps([step('pages', { what: 'remove', range: '१-२' })], [await pdf(5, 'a.pdf')])
    expect(kept.files.map((file) => file.name)).toEqual(['a-ready.pdf'])
    expect(await count(kept.files[0])).toBe(3)
    const split = await runSteps([step('pages', { what: 'split' }), step('archive')], [await pdf(3, 'a.pdf')])
    expect(split.files.map((file) => file.name)).toEqual(['files.zip'])
  })

  it('names the step and the file that failed, and gives nothing half done', async () => {
    const run = runSteps(
      [step('stamp'), step('pages', { what: 'keep', range: '4-9' })],
      [await pdf(9, 'long.pdf'), await pdf(2, 'short.pdf')],
    )
    const error = await run.catch((err: unknown) => err)
    expect(error).toBeInstanceOf(StepFailure)
    expect(error).toMatchObject({ step: 1, file: 'short.pdf' })
    expect((error as StepFailure).copy?.hi).toContain('4-9')
  })

  it('refuses a locked PDF instead of making empty pages, and locks with the password given', async () => {
    const locked = await runSteps([step('pdflock')], [await pdf(1, 'a.pdf')], { secrets: { 0: 'open sesame' } })
    await expect(runSteps([step('stamp')], locked.files)).rejects.toMatchObject({
      step: 0,
      copy: { en: expect.stringContaining('has a password') },
    })
    await expect(runSteps([step('pdflock')], [await pdf(1, 'a.pdf')])).rejects.toBeInstanceOf(StepFailure)
  })

  it('writes a watermark in Hindi', async () => {
    const { files } = await runSteps([step('stamp', { mark: 'गोपनीय' })], [await pdf(1, 'a.pdf')])
    expect(files).toHaveLength(1)
  })

  it('stops when told to', async () => {
    const control = new AbortController()
    const run = runSteps(
      [step('stamp'), step('shrink', { how: 'text' })],
      [await pdf(1, 'a.pdf'), await pdf(1, 'b.pdf')],
      {
        signal: control.signal,
        onProgress: (at) => at === 1 && control.abort(),
      },
    )
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })
})
