import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { brokenLinks, canFollow, MAKES, nextTools } from '../lib/pipelineFlow'
import { missingSteps, runsByItself } from '../lib/pipelines'
import { getTool } from '../registry'

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : []
  })
}

const code = sources('src/tools').map((path) => ({ path, text: readFileSync(path, 'utf8') }))

describe('which tool can follow which', () => {
  it('knows only real tools', () => {
    expect([...MAKES.keys()].filter((id) => !getTool(id))).toEqual([])
  })

  it('knows every tool that offers Send to', () => {
    const senders = new Set(
      code.flatMap(({ text }) =>
        [...text.matchAll(/<Send(?:To|Made)\b[^>]*?\bfrom="([^"]+)"/g)].map((match) => match[1]),
      ),
    )
    expect(senders.size).toBeGreaterThan(40)
    const unknown = [...senders].filter((id) => id !== 'pipelines' && !MAKES.has(id))
    expect(unknown).toEqual([])
  })

  it('offers only tools that can open the last result', () => {
    const after = nextTools('shrink')
    expect(after.length).toBeGreaterThan(3)
    expect(after.every((tool) => tool.accepts?.includes('pdf'))).toBe(true)
    expect(after.some((tool) => tool.id === 'compress')).toBe(false)
    expect(after.some((tool) => tool.id === 'shrink')).toBe(false)
  })

  it('starts only with a tool that passes something on', () => {
    expect(nextTools(null).some((tool) => tool.id === 'timezone' || tool.id === 'pipelines')).toBe(false)
  })

  it('finds the broken links of an old pipeline, and keeps missing tools apart', () => {
    const steps = [{ toolId: 'compress' }, { toolId: 'pages' }, { toolId: 'gone' }, { toolId: 'shrink' }]
    expect(brokenLinks(steps)).toEqual([1])
    expect(missingSteps({ steps })).toEqual(['gone'])
    expect(runsByItself({ steps: steps.slice(0, 2) })).toBe(false)
    expect(canFollow('compress', 'image-pdf')).toBe(true)
  })
})
