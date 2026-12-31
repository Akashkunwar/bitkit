/**
 * Writes the table of tools in README.md from src/catalog, so it cannot fall
 * behind the app.
 *
 * Only the part between the two "tools" comments is replaced. The catalog is
 * read as TypeScript source, because running it would need a build step.
 *
 * Run: npm run readme (also part of npm run assets, which every build runs)
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const START = '<!-- tools:start (npm run readme writes this part) -->'
const END = '<!-- tools:end -->'

const parse = (file) => ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)

/** The plain text properties of an object literal: `title: 'JSON'` gives { title: 'JSON' }. */
function strings(object) {
  return Object.fromEntries(
    object.properties
      .filter((entry) => ts.isPropertyAssignment(entry) && ts.isStringLiteralLike(entry.initializer))
      .map((entry) => [entry.name.text, entry.initializer.text]),
  )
}

/** Every object literal in a file that has a path and a title: the tools. */
function toolsIn(file) {
  const found = []
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const values = strings(node)
      if (values.id && values.path && values.title && values.category) {
        found.push(values)
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(parse(file))
  return found
}

/** The categories in the order the app shows them: the keys of CATEGORY_META. */
function categoryNames(file) {
  let names = []
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === 'CATEGORY_META' && node.initializer)
      names = node.initializer.properties.map((entry) => entry.name.text)
    else ts.forEachChild(node, visit)
  }
  visit(parse(file))
  return names
}

/** What the app calls each group in English: the first "category.X" line for each in i18n.ts. */
function groupLabels(file) {
  const lines = [...readFileSync(file, 'utf8').matchAll(/^\s*'category\.(\w+)': '([^']+)',$/gm)]
  return Object.fromEntries(lines.reverse().map(([, id, label]) => [id, label]))
}

/** A pipe would end a table cell early. */
const cell = (text) => text.replaceAll('|', '\\|')

/** README.md with a fresh table of tools. */
export function readmeText(root = ROOT) {
  const catalog = join(root, 'src/catalog')
  const order = [...readFileSync(join(root, 'src/registry.ts'), 'utf8').matchAll(/from '\.\/catalog\/(\w+)'/g)]
  const place = (name) => order.findIndex(([, file]) => `${file}.ts` === name)
  const tools = readdirSync(catalog)
    .filter((name) => name.endsWith('.ts'))
    // The app joins the files in this order, and a group can hold tools from several of them.
    .sort((a, b) => place(a) - place(b))
    .flatMap((name) => toolsIn(join(catalog, name)))
    // BitKit's own pages, such as Data & settings, are not tools.
    .filter((tool) => tool.category !== 'Site')
  const categories = categoryNames(join(catalog, 'categories.ts')).filter((name) => name !== 'Site')
  const labels = groupLabels(join(root, 'src/lib/i18n.ts'))
  const lost = tools.filter((tool) => !categories.includes(tool.category))
  if (!tools.length || !categories.length || lost.length || categories.some((name) => !labels[name]))
    throw new Error('The shape of src/catalog or i18n.ts has changed, so scripts/generate-readme.mjs cannot read it.')

  // Some names have a comma of their own.
  const rows = categories.map((category) => {
    const titles = tools.filter((tool) => tool.category === category).map((tool) => cell(tool.title))
    return `| **${labels[category]}** (${titles.length}) | ${titles.join('; ')} |`
  })
  const games = tools.filter((tool) => tool.category === 'Games').length
  const part = [
    START,
    '',
    `${tools.length - games} tools and ${games} games.`,
    '',
    '| Group | Tools |',
    '| --- | --- |',
    ...rows,
    '',
    END,
  ].join('\n')

  const file = join(root, 'README.md')
  const readme = readFileSync(file, 'utf8')
  const from = readme.indexOf(START)
  const to = readme.indexOf(END)
  if (from < 0 || to < from) throw new Error('README.md has lost its "tools" comments.')
  return readme.slice(0, from) + part + readme.slice(to + END.length)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(ROOT, 'README.md'), readmeText())
  console.log('wrote the table of tools in README.md')
}
