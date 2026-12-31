// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  endRun,
  followSend,
  noteSavedFile,
  outputsOf,
  readRun,
  reportPipelineOutput,
  startRun,
} from '../lib/pipelineRun'
import { continueRun, handOver, newPipeline, stepResult, upsertPipeline } from '../lib/pipelines'
import { stepTool } from '../lib/pipelineFlow'

const png = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' })
const steps = [{ toolId: 'compress' }, { toolId: 'devicemock' }, { toolId: 'pages' }]
const frame = stepTool('devicemock')!
const pages = stepTool('pages')!
const at = (path: string) => window.history.replaceState(null, '', path)

beforeEach(() => {
  endRun()
  reportPipelineOutput('row', null)
  at('/')
})

describe('what a pipeline hands on', () => {
  it('forgets what was made before the pipeline started', () => {
    reportPipelineOutput('row', { from: 'compress', files: [png('old.png')] })
    startRun({ id: 'p', steps })
    expect(stepResult('compress', frame).state).toBe('none')
  })

  it('never passes on what an unrelated tool made in between', () => {
    startRun({ id: 'p', steps })
    reportPipelineOutput('row', { from: 'qr', files: [png('qr.png')] })
    expect(stepResult('compress', frame)).toEqual({ state: 'none' })
  })

  it('forgets the result of one step when the next one starts', async () => {
    const pipeline = { ...newPipeline('walk'), steps }
    await upsertPipeline(pipeline)
    startRun(pipeline)
    reportPipelineOutput('row', { from: 'compress', files: [png('small.png')] })
    expect(stepResult('compress', frame).state).toBe('ready')
    expect(await continueRun()).toEqual({ path: '/device-mockup' })
    expect(outputsOf('compress', () => true)).toEqual([])
    expect(stepResult('devicemock', pages).state).toBe('none')
  })

  it('takes a result back when the tool no longer has one', () => {
    startRun({ id: 'p', steps })
    reportPipelineOutput('row', { from: 'compress', files: [png('small.png')] })
    reportPipelineOutput('row', { from: 'compress', files: [] })
    expect(stepResult('compress', frame).state).toBe('none')
  })

  it('tells an untouched file from a result, and prefers the result', () => {
    startRun({ id: 'p', steps })
    reportPipelineOutput('input', { from: 'compress', files: [png('mine.png')], original: true })
    expect(stepResult('compress', frame).state).toBe('original')
    reportPipelineOutput('row', { from: 'compress', files: [png('small.png')] })
    const result = stepResult('compress', frame)
    expect(result.state === 'ready' && result.output.files?.[0].name).toBe('small.png')
  })

  it('uses a download when a tool gives its result in no other way, in both languages', () => {
    startRun({ id: 'p', steps })
    at('/hi/compress')
    noteSavedFile(new Blob(['x'], { type: 'image/png' }), 'saved.png')
    const result = stepResult('compress', frame)
    expect(result.state === 'ready' && result.output.files?.[0].name).toBe('saved.png')
    at('/qr')
    noteSavedFile(new Blob(['x'], { type: 'image/png' }), 'other.png')
    expect(stepResult('compress', frame).state).toBe('none')
  })

  it('keeps no downloads outside a run', () => {
    at('/compress')
    noteSavedFile(new Blob(['x'], { type: 'image/png' }), 'saved.png')
    expect(outputsOf('compress', () => true)).toEqual([])
  })

  it('says so when the next tool cannot open the result', () => {
    startRun({ id: 'p', steps })
    reportPipelineOutput('row', { from: 'devicemock', files: [png('framed.png')] })
    expect(stepResult('devicemock', pages).state).toBe('unfit')
  })

  it('does not offer the untouched file once something else was made', () => {
    startRun({ id: 'p', steps })
    reportPipelineOutput('input', { from: 'pages', files: [new File(['%PDF'], 'mine.pdf')], original: true })
    at('/pages')
    noteSavedFile(new Blob(['x'], { type: 'application/zip' }), 'pages.zip')
    expect(stepResult('pages', stepTool('stamp')!).state).toBe('unfit')
  })

  it('stops when the files cannot be made', async () => {
    expect(await handOver({ from: 'compress', files: [png('a.png')], prepare: async () => null }, frame)).toBeNull()
    const made = await handOver({ from: 'compress', files: [png('a.png')], prepare: async () => [png('b.png')] }, frame)
    expect(made?.files?.map((file) => file.name)).toEqual(['b.png'])
  })

  it('moves on when Send to leads to the next step, and only then', () => {
    startRun({ id: 'p', steps })
    followSend('compress', 'ocr')
    expect(readRun()?.index).toBe(0)
    followSend('compress', 'devicemock')
    expect(readRun()?.index).toBe(1)
  })
})
