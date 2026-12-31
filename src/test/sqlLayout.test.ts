import { describe, expect, it } from 'vitest'
import { errorInfo, runCode } from '../lib/code/run'
import { CodeError, type SqlDialect } from '../lib/code/types'

const format = async (source: string, dialect?: SqlDialect | 'auto') =>
  (await runCode({ action: 'format', lang: 'sql', source, dialect })).text
const reason = (job: Promise<unknown>) =>
  job.then(
    () => 'accepted',
    (error: unknown) => errorInfo(error).reason,
  )

describe('SQL signs that must stay together', () => {
  it('never puts a space after the letter that starts a special text', async () => {
    expect(await format("select e'a\\nb  from' from t")).toContain("e'a\\nb  from'")
    expect(await format("select b'01', x'1F' from t")).toContain("b'01',\n  x'1F'")
    expect(await format("select r'\\d+  from' from `p.d.t`")).toContain("r'\\d+  from'")
  })

  it('keeps @id, => and += whole', async () => {
    const npgsql = await format('select a::int from t where id = @id and b = :b')
    expect(npgsql).toContain('id = @id')
    expect(npgsql).toContain(':b')
    expect(await format('select f(a => 1) from t')).toContain('f(a => 1)')
    expect(await format('update t set a+=1')).toContain('a += 1')
  })

  it('leaves a bracket next to its function, which MySQL insists on', async () => {
    const text = await format("select group_concat(a separator ', '), now() from t where a in('x','y')")
    expect(text).toContain("group_concat(a separator ', ')")
    expect(text).toContain('now()')
    expect(text).toContain("IN ('x', 'y')")
  })
})

describe('SQL script lines', () => {
  it('lays out each SQL Server batch by itself, with GO on its own line', async () => {
    const source =
      "create procedure p @a int as\nselect [b  c] from t where a=@a and d='C:\\x\\'\nGO\nexec p @a=1\ngo 5\nselect 1"
    const text = await format(source)
    expect(text.split('\n').filter((line) => /^go/i.test(line))).toEqual(['GO', 'go 5'])
    expect(text).toContain("d = 'C:\\x\\'")
    expect(text).toMatch(/\nGO\nexec p @a = 1\ngo 5\nSELECT\n {2}1$/)
  })

  it('counts lines from the top of the file when a later batch has a mistake', async () => {
    const error = await format("select 1\ngo\n\nselect 'x").catch((problem: unknown) => problem)
    expect(error).toBeInstanceOf(CodeError)
    expect((error as CodeError).info).toMatchObject({ reason: 'syntax', line: 4 })
  })

  it('refuses a script that changes the DELIMITER, but not a column with that name', async () => {
    const script = 'DELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; END$$\nDELIMITER ;'
    expect(await reason(format(script))).toBe('unsafe')
    expect(await format('create table t(\ndelimiter varchar(5),\nb int)')).toContain('delimiter varchar(5)')
  })
})

describe('formatting HTML that is styled to show every space', () => {
  it('says so, because the runs of spaces are joined', async () => {
    const page = (source: string) => runCode({ action: 'format', lang: 'html', source })
    expect((await page('<div style="white-space:pre-wrap">a  b</div>')).keepsSpaces).toBe(true)
    expect((await page('<p class="m-1 whitespace-pre">a  b</p>')).keepsSpaces).toBe(true)
    expect((await page('<pre>a  b</pre><p>c</p>')).keepsSpaces).toBe(false)
  })
})

describe('code the engine cannot handle', () => {
  it('is not blamed on the connection', async () => {
    const deep = `${'('.repeat(20_000)}1${')'.repeat(20_000)}`
    expect(await reason(runCode({ action: 'minify', lang: 'js', source: deep }))).toBe('unsafe')
    expect(errorInfo(new TypeError('Failed to fetch dynamically imported module: /a.js')).reason).toBe('engine')
    expect(errorInfo(new TypeError('Importing a module script failed.')).reason).toBe('engine')
  })
})
