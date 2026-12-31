import { describe, expect, it } from 'vitest'
import { DEFAULT_SVG_OPTIONS, optimizeSvg } from '../lib/svgOptimize'

const svg = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`
const styleOf = (inner: string) => /<style>([\s\S]*?)<\/style>/.exec(optimizeSvg(svg(inner)).output)?.[1]
const attrOf = (style: string) =>
  /style="([^"]*)"/.exec(optimizeSvg(svg(`<rect width="4" height="4" style="${style}"/>`)).output)?.[1]

describe('SVG optimizer and CSS', () => {
  it('keeps a space that means "inside"', () => {
    expect(styleOf('<style>a :hover { fill : red ; }</style>')).toBe('a :hover{fill:red}')
    expect(styleOf('<style>g > rect , g + a { fill: red }</style>')).toBe('g&gt;rect,g+a{fill:red}')
  })

  it('leaves quoted text and calc() alone', () => {
    expect(styleOf('<style>text::after { content: "a ;  b > c" }</style>')).toBe('text::after{content:"a ;  b &gt; c"}')
    expect(styleOf('<style>rect { width: calc( 1px + 2px ) }</style>')).toBe('rect{width:calc(1px + 2px)}')
  })

  it('keeps a style sheet it cannot read', () => {
    const broken = 'a { fill: red; content: "open }'
    expect(styleOf(`<style>${broken}</style>`)).toBe(broken)
  })

  it('tidies a style attribute without touching text or ids', () => {
    expect(attrOf("fill : #FF0000 ; font-family : 'A ;  B: C' ;")).toBe("fill:#f00;font-family:'A ;  B: C'")
    expect(attrOf('fill: url(#aabbcc); stroke: #aabbcc')).toBe('fill:url(#aabbcc);stroke:#abc')
  })

  it('changes no style when whitespace is off', () => {
    const { output } = optimizeSvg(svg('<style>a :hover { fill: red }</style>'), {
      ...DEFAULT_SVG_OPTIONS,
      whitespace: false,
    })
    expect(output).toContain('a :hover { fill: red }')
  })
})
