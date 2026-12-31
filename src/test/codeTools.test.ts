import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { runCode } from '../lib/code/run'
import { sqlLiterals } from '../lib/code/sqlFormat'
import {
  codeLangOf,
  CodeError,
  type CodeAction,
  type CodeLang,
  type CodeResult,
  type SqlDialect,
} from '../lib/code/types'

const full = (action: CodeAction, lang: CodeLang, source: string, dialect?: SqlDialect | 'auto'): Promise<CodeResult> =>
  runCode({ action, lang, source, dialect })
const run = async (action: CodeAction, lang: CodeLang, source: string) => (await full(action, lang, source)).text
const failure = async (job: Promise<unknown>) => {
  try {
    await job
  } catch (error) {
    if (error instanceof CodeError) return error.info
    throw error
  }
  throw new Error('It should have been refused.')
}

/** Runs a script and returns what it hands to out(). */
function output(code: string): unknown[] {
  const seen: unknown[] = []
  new Function('out', code)((...values: unknown[]) => seen.push(...values))
  return seen
}

describe('JavaScript minifier', () => {
  it('keeps statements apart when the code has no semicolons', async () => {
    const small = await run('minify', 'js', "let a = 'a  b'\nlet b = 2\nout(a, b)")
    expect(output(small)).toEqual(['a  b', 2])
  })

  it('leaves strings, templates and regular expressions alone', async () => {
    const source = [
      "const a = 'x , y = z  { }' // note",
      'const b = `p  q ${ a.length }  // not a comment`',
      'const c = /a  \\/ [/] b/.test("a  / / b")',
      "const url = 'https://example.com/*x*/'",
      'out(a, b, c, url)',
    ].join('\n')
    const small = await run('minify', 'js', source)
    expect(output(small)).toEqual(output(source))
    expect(small).not.toContain('note')
  })

  it('keeps a + +b and a line that starts after return', async () => {
    const source = 'let a = 1, b = 2\nout(a + +b, a - -b)\nfunction f() {\n  return\n  1\n}\nout(f())'
    expect(output(await run('minify', 'js', source))).toEqual([3, 3, undefined])
  })

  it('does not drop code that seems unused', async () => {
    expect(await run('minify', 'js', 'x => x + 1')).toMatch(/^(\w)=>\1\+1;$/)
    expect(await run('minify', 'js', 'await go()\nfunction usedByOnclick() {}')).toContain('function usedByOnclick()')
    expect(await run('minify', 'js', 'return 1 // rest of a function')).toBe('return 1;')
    expect(await run('minify', 'js', "javascript:(function () { alert('a  b') })()")).toMatch(/^javascript:\(function/)
  })

  it('gives the same answers after shrinking a real library', async () => {
    const source = readFileSync('node_modules/marked/lib/marked.umd.js', 'utf8')
    const small = await run('minify', 'js', source)
    expect(small.length).toBeLessThan(source.length * 0.7)
    const parse = (code: string) => {
      const module = { exports: {} as { parse?: (text: string) => string } }
      new Function('module', 'exports', code)(module, module.exports)
      return module.exports.parse?.(readFileSync('README.md', 'utf8'))
    }
    expect(parse(small)).toBe(parse(source))
  })

  it('says where broken code goes wrong instead of returning something', async () => {
    expect(await failure(run('minify', 'js', 'let a = 1\nlet b = ;'))).toMatchObject({ reason: 'syntax', line: 2 })
    expect(await failure(run('minify', 'js', 'let a: number = 1'))).toMatchObject({ reason: 'syntax', line: 1 })
  })
})

describe('CSS minifier', () => {
  const small = (source: string) => run('minify', 'css', source)

  it('keeps the space in "a :hover", which means something else without it', async () => {
    expect(await small('a :hover { color : red ; }')).toBe('a :hover{color:red}')
    expect(await small('a:hover > b , c + d { x: y }')).toBe('a:hover>b,c+d{x:y}')
    expect(await small('.a { & :hover { x: y } color: red; }')).toBe('.a{& :hover{x:y}color:red}')
    expect(await small('@scope (.a :hover) to (.b) { c { d: e } }')).toBe('@scope (.a :hover) to (.b){c{d:e}}')
    expect(await small('@supports selector(a :hover) { c { d: e } }')).toBe('@supports selector(a :hover){c{d:e}}')
  })

  it('leaves quoted text and addresses alone', async () => {
    expect(await small('a::before { content: " a : b ; c /* d */ " }')).toBe('a::before{content:" a : b ; c /* d */ "}')
    expect(await small('a { b: url(data:image/png;base64,AA==) }')).toBe('a{b:url(data:image/png;base64,AA==)}')
    expect(await small('a[title = "x  y" i] { b: c }')).toBe('a[title = "x  y" i]{b:c}')
  })

  it('keeps the spaces that calc, media queries and variables need', async () => {
    expect(await small('.x { width: calc( 100% - 2px ) ; margin : 0 , -1px }')).toBe(
      '.x{width:calc(100% - 2px);margin:0,-1px}',
    )
    expect(await small('@media screen and ( min-width : 1px ) { a { x: y } }')).toBe(
      '@media screen and (min-width:1px){a{x:y}}',
    )
    expect(await small(':root { --empty: ; --set: { x: y; z: w } ; --two: a/**/b }')).toBe(
      ':root{--empty: ;--set:{ x: y; z: w };--two:a/**/b}',
    )
  })

  it('keeps licence comments, drops others, and never glues two words', async () => {
    expect(await small('/*! licence */ a { b: c } /* note */')).toBe('/*! licence */a{b:c}')
    expect(await small('a/**/b { c: d }')).toBe('a/**/b{c:d}')
    expect(await small('color: red;\nmargin : 0 auto;')).toBe('color:red;margin:0 auto')
  })

  it('refuses Sass and unfinished CSS, with the line', async () => {
    expect(await failure(small('.a {\n  b: c; // note\n  d: e;\n}'))).toMatchObject({ reason: 'sass', line: 2 })
    expect(await failure(small("a {\n  b: 'c }"))).toMatchObject({ reason: 'syntax', line: 2 })
    expect(await failure(small('a { b: c'))).toMatchObject({ reason: 'syntax' })
    expect(await failure(small('a { b: c } }'))).toMatchObject({ reason: 'syntax' })
  })

  it('gives the same result when run twice on a large real stylesheet', async () => {
    const once = await small(readFileSync('src/styles/components.css', 'utf8'))
    expect(await small(once)).toBe(once)
  })
})

describe('HTML minifier', () => {
  const small = (source: string) => run('minify', 'html', source)

  it('leaves pre and textarea exactly as they are', async () => {
    const pre = '<pre>\n\n  a\n    b\n</pre>'
    const area = '<textarea>x   y\n  z</textarea>'
    expect(await small(`<p>a</p>\n\n${pre}\n${area}`)).toBe(`<p>a</p> ${pre} ${area}`)
    expect(await small('<div style="white-space: pre">a   b</div>')).toContain('a   b')
  })

  it('keeps the space between two words in different tags', async () => {
    expect(await small('<p><b>one</b>\n  <i>two</i> three</p>')).toBe('<p><b>one</b> <i>two</i> three</p>')
    expect(await small('<p>a <!-- note --> b</p>')).toBe('<p>a b</p>')
  })

  it('leaves attributes, conditional comments and template text alone', async () => {
    const source = '<!--[if IE]> x  y <![endif]--><a title="a  > b" href=x />{{ "a   b" }}</a>'
    expect(await small(source)).toBe(source)
  })

  it('shrinks a whole page, with its scripts and styles', async () => {
    const page = [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '  <title>Hi</title>',
      '  <!-- note -->',
      '  <style>\n    a :hover { color: red }\n  </style>',
      "  <script>\n    let a = 'x  y'\n    let b = 2\n  </script>",
      '  <script type="application/ld+json">{ "a":  "b  c" }</script>',
      '</head>',
      '<body  class="a  b" >',
      '  <table>\n    <tr>\n      <td>1</td>\n    </tr>\n  </table>',
      '</body>',
      '</html>',
    ].join('\n')
    expect(await small(page)).toBe(
      '<!DOCTYPE html><html lang="en"><head><title>Hi</title><style>a :hover{color:red}</style>' +
        '<script>let a="x  y";let b=2;</script><script type="application/ld+json">{ "a":  "b  c" }</script></head>' +
        '<body class="a  b"> <table><tr><td>1</td></tr></table></body></html>',
    )
  })

  it('keeps a script it cannot read, and refuses server templates', async () => {
    expect(await small('<script>let = </script>')).toBe('<script>let = </script>')
    expect(await failure(small('<p>x</p>\n<?php echo 1 ?>'))).toMatchObject({ reason: 'template', line: 2 })
  })

  it('warns when the page has CSS that would show joined spaces', async () => {
    const page = '<style>code { white-space: pre }</style><code>a   b</code>'
    expect((await full('minify', 'html', page)).keepsSpaces).toBe(true)
    expect((await full('minify', 'html', '<p>a</p>')).keepsSpaces).toBe(false)
  })
})

describe('SQL formatter', () => {
  it('never edits quoted text, and ends each comment with its own line', async () => {
    const text = await run('format', 'sql', "select * from t where a = 'from x and y' -- note and more\nand b = 2")
    expect(text).toContain("a = 'from x and y' -- note and more\n")
    expect(text).toMatch(/\n\s*AND b = 2$/)
    expect(text).toMatch(/^SELECT\n/)
  })

  it('raises keywords without renaming columns that look like them', async () => {
    const text = await run('format', 'sql', 'select value, data, type from key_data as d where d.order = 1 limit 5')
    for (const name of ['value', 'data', 'type', 'key_data', 'd.order']) expect(text).toContain(name)
    for (const word of ['SELECT', 'FROM', 'AS', 'WHERE', 'LIMIT']) expect(text).toContain(word)
  })

  it('reads each database by its own signs', async () => {
    const mysql = await full('format', 'sql', 'select `from  a` # note and\nfrom t where b = "x  from"')
    expect(mysql.dialect).toBe('mysql')
    expect(mysql.text).toContain('`from  a` # note and\nFROM')
    expect(mysql.text).toContain('"x  from"')
    const postgres = await full('format', 'sql', "select a::int, $$ x  from y $$ from t where b ~* 'a  b'")
    expect(postgres.dialect).toBe('postgresql')
    expect(postgres.text).toContain('$$ x  from y $$')
    const server = await full('format', 'sql', 'select top 5 [from  x] into #tmp from t')
    expect(server.dialect).toBe('transactsql')
    expect(server.text).toContain('[from  x]')
  })

  it('asks for the database when quotes can be read two ways', async () => {
    const source = "select 'it\\'s  -- x' from t"
    expect(await failure(run('format', 'sql', source))).toMatchObject({ reason: 'dialect' })
    expect((await full('format', 'sql', source, 'mysql')).text).toContain("'it\\'s  -- x'\nFROM")
  })

  it('keeps placeholders whole and reports a missing quote', async () => {
    const text = await run('format', 'sql', "select {{ a }}, ${x}, %s from {{ ref('x  y') }} where b = :id")
    for (const part of ['{{ a }}', '${x}', '%s', "{{ ref('x  y') }}", ':id']) expect(text).toContain(part)
    expect(await failure(run('format', 'sql', "select a\nfrom 'abc"))).toMatchObject({ reason: 'syntax', line: 2 })
  })

  it('lists quoted text and comments under both backslash rules', () => {
    expect(sqlLiterals("a 'it\\'s' -- b", { backslash: true, hash: false })).toEqual(["'it\\'s'", '-- b'])
    expect(sqlLiterals("a 'it\\'s' -- b", { backslash: false, hash: false })).toBeNull()
    expect(sqlLiterals("'a''b' # c", { backslash: false, hash: true })).toEqual(["'a'", "'b'", '# c'])
  })
})

describe('JavaScript, CSS and HTML formatters', () => {
  it('keeps code after a // comment on its own line', async () => {
    const text = await run('format', 'js', 'const a = 1 // first\nconst b = 2\nfor (let i = 0; i < 3; i++) { go(i) }')
    expect(text).toBe('const a = 1; // first\nconst b = 2;\nfor (let i = 0; i < 3; i++) {\n  go(i);\n}')
  })

  it('does not touch text inside templates, even html`...`', async () => {
    const source = 'const a = html`<b>a  b</b>   <i>c</i>`;'
    expect(await run('format', 'js', source)).toBe(source)
    expect(await run('format', 'html', `<script>${source}</script>`)).toContain(source)
  })

  it('reads TypeScript, JSX and a lone object, and reports real mistakes', async () => {
    expect(await run('format', 'js', 'let a:number=1')).toBe('let a: number = 1;')
    expect(await run('format', 'js', 'const a=<b>{c}</b>')).toBe('const a = <b>{c}</b>;')
    expect(await run('format', 'js', '{"a":1,"b":[2]}')).toBe('{ a: 1, b: [2] }')
    expect(await failure(run('format', 'js', 'let a = 1\nlet b = ;'))).toMatchObject({ reason: 'syntax', line: 2 })
  })

  it('formats CSS without splitting quoted text or a:hover', async () => {
    const text = await run('format', 'css', 'a:hover{b:url("data:x;y,{;}");content:"a  ;  b"}')
    expect(text).toBe('a:hover {\n  b: url("data:x;y,{;}");\n  content: "a  ;  b";\n}')
    expect(await run('format', 'css', ".a{b:c; // don't\nd:e}")).toContain("// don't\n  d: e;")
  })

  it('formats HTML without losing words or comments', async () => {
    const text = await run('format', 'html', '<p>Hello <b>big</b> world</p><!-- keep --><pre>\n a\n   b</pre>')
    expect(text).toContain('<p>Hello <b>big</b> world</p>')
    expect(text).toContain('<!-- keep -->')
    expect(text).toContain('\n a\n   b</pre>')
  })
})

describe('code files', () => {
  it('tells the language from the file name', () => {
    expect(codeLangOf('query.SQL')).toBe('sql')
    expect(codeLangOf('app.min.js')).toBe('js')
    expect(codeLangOf('page.htm')).toBe('html')
    expect(codeLangOf('theme.scss')).toBe('css')
    expect(codeLangOf('notes.txt')).toBeNull()
    expect(codeLangOf('x.constructor')).toBeNull()
  })

  it('handles empty, comment-only, Windows and non-English input', async () => {
    expect(await run('format', 'sql', '  \n')).toBe('')
    expect(await run('minify', 'js', '// only a note')).toBe('')
    expect(await run('minify', 'css', '\uFEFFa {\r\n  b: c;\r\n}')).toBe('a{b:c}')
    expect(await run('format', 'sql', "select 'नमस्ते  दुनिया' as नाम from ग्राहक")).toContain(
      "'नमस्ते  दुनिया' AS नाम",
    )
  })
})
