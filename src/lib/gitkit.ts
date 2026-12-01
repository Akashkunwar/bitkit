/**
 * Git helpers: bundled .gitignore templates, a Conventional Commits message
 * builder with checks, and branch-name slugs. SemVer lives in `semver.ts`.
 */

export type IgnoreTemplate = {
  id: string
  label: string
  group: 'Language' | 'OS' | 'Editor' | 'Framework'
  body: string
}

const t = (id: string, label: string, group: IgnoreTemplate['group'], lines: string[]): IgnoreTemplate => ({
  id,
  label,
  group,
  body: lines.join('\n'),
})

export const IGNORE_TEMPLATES: IgnoreTemplate[] = [
  t('node', 'Node', 'Language', [
    'node_modules/',
    'npm-debug.log*',
    'yarn-debug.log*',
    'yarn-error.log*',
    'pnpm-debug.log*',
    '.pnpm-store/',
    '.npm/',
    '.yarn/cache',
    '.yarn/install-state.gz',
    'coverage/',
    '.nyc_output/',
    '*.tsbuildinfo',
    '.eslintcache',
    '.env',
    '.env.*',
    '!.env.example',
    'dist/',
    'logs/',
    '*.log',
  ]),
  t('python', 'Python', 'Language', [
    '__pycache__/',
    '*.py[cod]',
    '*$py.class',
    '*.so',
    'build/',
    'dist/',
    '*.egg-info/',
    '.eggs/',
    '.venv/',
    'venv/',
    'env/',
    '.env',
    '.pytest_cache/',
    '.mypy_cache/',
    '.ruff_cache/',
    '.tox/',
    '.coverage',
    'htmlcov/',
    '.ipynb_checkpoints/',
  ]),
  t('java', 'Java', 'Language', [
    '*.class',
    '*.jar',
    '*.war',
    '*.ear',
    'hs_err_pid*',
    'target/',
    'build/',
    '.gradle/',
    '!gradle/wrapper/gradle-wrapper.jar',
    'out/',
    '*.log',
  ]),
  t('go', 'Go', 'Language', [
    '*.exe',
    '*.exe~',
    '*.dll',
    '*.so',
    '*.dylib',
    '*.test',
    '*.out',
    'go.work',
    'go.work.sum',
    'vendor/',
    'bin/',
  ]),
  t('rust', 'Rust', 'Language', ['target/', '**/*.rs.bk', '*.pdb']),
  t('c', 'C / C++', 'Language', [
    '*.o',
    '*.obj',
    '*.a',
    '*.lib',
    '*.so',
    '*.so.*',
    '*.dylib',
    '*.dll',
    '*.exe',
    '*.out',
    '*.app',
    '*.d',
    '*.gch',
    '*.pch',
    'build/',
    'cmake-build-*/',
    'CMakeFiles/',
    'CMakeCache.txt',
    'compile_commands.json',
  ]),
  t('dotnet', '.NET', 'Language', [
    'bin/',
    'obj/',
    '*.user',
    '*.suo',
    '*.userprefs',
    '.vs/',
    '[Dd]ebug/',
    '[Rr]elease/',
    'x64/',
    'x86/',
    '*.nupkg',
    'packages/',
    'TestResults/',
    'project.lock.json',
  ]),
  t('macos', 'macOS', 'OS', [
    '.DS_Store',
    '.AppleDouble',
    '.LSOverride',
    '._*',
    '.Spotlight-V100',
    '.Trashes',
    '.fseventsd',
  ]),
  t('windows', 'Windows', 'OS', [
    'Thumbs.db',
    'Thumbs.db:encryptable',
    'ehthumbs.db',
    'Desktop.ini',
    '$RECYCLE.BIN/',
    '*.lnk',
    '*.stackdump',
  ]),
  t('linux', 'Linux', 'OS', ['*~', '.fuse_hidden*', '.directory', '.Trash-*', '.nfs*']),
  t('vscode', 'VS Code', 'Editor', [
    '.vscode/*',
    '!.vscode/settings.json',
    '!.vscode/tasks.json',
    '!.vscode/launch.json',
    '!.vscode/extensions.json',
    '*.code-workspace',
    '.history/',
  ]),
  t('jetbrains', 'JetBrains', 'Editor', ['.idea/', '*.iml', '*.iws', '*.ipr', 'out/', '.idea_modules/']),
  t('vim', 'Vim', 'Editor', [
    '[._]*.s[a-v][a-z]',
    '[._]*.sw[a-p]',
    '[._]s[a-v][a-z]',
    '[._]sw[a-p]',
    'Session.vim',
    'Sessionx.vim',
    '.netrwhist',
    '*~',
    'tags',
  ]),
  t('web', 'React / Vite / Next', 'Framework', [
    'node_modules/',
    'dist/',
    'dist-ssr/',
    'build/',
    '.next/',
    'out/',
    '.vercel/',
    '.turbo/',
    '.cache/',
    '.parcel-cache/',
    '*.local',
    '.env',
    '.env.*',
    '!.env.example',
    'next-env.d.ts',
    'coverage/',
  ]),
  t('android', 'Android', 'Framework', [
    '*.apk',
    '*.aab',
    '*.ap_',
    '*.dex',
    '.gradle/',
    'build/',
    'local.properties',
    'captures/',
    '.externalNativeBuild/',
    '.cxx/',
    '*.jks',
    '*.keystore',
    'google-services.json',
  ]),
  t('xcode', 'Xcode / iOS', 'Framework', [
    'build/',
    'DerivedData/',
    'xcuserdata/',
    '*.xcscmblueprint',
    '*.xccheckout',
    '*.moved-aside',
    '*.hmap',
    '*.ipa',
    '*.dSYM.zip',
    '*.dSYM',
    'Pods/',
    'Carthage/Build/',
    '.build/',
    'fastlane/report.xml',
    'fastlane/screenshots/**/*.png',
  ]),
  t('unity', 'Unity', 'Framework', [
    '/[Ll]ibrary/',
    '/[Tt]emp/',
    '/[Oo]bj/',
    '/[Bb]uild/',
    '/[Bb]uilds/',
    '/[Ll]ogs/',
    '/[Uu]ser[Ss]ettings/',
    '/[Mm]emoryCaptures/',
    '*.csproj',
    '*.unityproj',
    '*.sln',
    '*.pidb',
    '*.booproj',
    '*.apk',
    '*.unitypackage',
    'crashlytics-build.properties',
  ]),
  t('terraform', 'Terraform', 'Framework', [
    '**/.terraform/*',
    '*.tfstate',
    '*.tfstate.*',
    'crash.log',
    'crash.*.log',
    '*.tfvars',
    '*.tfvars.json',
    'override.tf',
    'override.tf.json',
    '*_override.tf',
    '*_override.tf.json',
    '.terraformrc',
    'terraform.rc',
  ]),
  t('django', 'Django', 'Framework', [
    '*.log',
    '*.pot',
    '*.pyc',
    '__pycache__/',
    'db.sqlite3',
    'db.sqlite3-journal',
    'media/',
    'staticfiles/',
    'local_settings.py',
    '.env',
  ]),
  t('laravel', 'Laravel', 'Framework', [
    '/vendor/',
    '/node_modules/',
    '/public/hot',
    '/public/storage',
    '/public/build',
    '/storage/*.key',
    '.env',
    '.env.backup',
    '.phpunit.result.cache',
    'Homestead.json',
    'Homestead.yaml',
    'npm-debug.log',
    'yarn-error.log',
  ]),
]

/** Joins templates under section headers, dropping any pattern an earlier section already has. */
export function combineIgnores(ids: string[], extra = ''): string {
  const seen = new Set<string>()
  const sections: string[] = []
  const pick = IGNORE_TEMPLATES.filter((tpl) => ids.includes(tpl.id))
  const blocks = pick.map((tpl) => ({ title: tpl.label, lines: tpl.body.split('\n') }))
  if (extra.trim()) blocks.push({ title: 'Project', lines: extra.split(/\r?\n/) })
  for (const block of blocks) {
    const kept = block.lines
      .map((line) => line.replace(/\s+$/, ''))
      .filter((line) => {
        if (!line || line.startsWith('#')) return Boolean(line)
        if (seen.has(line)) return false
        seen.add(line)
        return true
      })
    if (kept.length) sections.push(`# ${block.title}\n${kept.join('\n')}`)
  }
  return sections.length ? `${sections.join('\n\n')}\n` : ''
}

/* ---------- Conventional Commits ---------- */

export const COMMIT_TYPES: { id: string; hint: string }[] = [
  { id: 'feat', hint: 'A new feature' },
  { id: 'fix', hint: 'A bug fix' },
  { id: 'docs', hint: 'Documentation only' },
  { id: 'style', hint: 'Formatting, no code change' },
  { id: 'refactor', hint: 'Neither a fix nor a feature' },
  { id: 'perf', hint: 'Faster or lighter' },
  { id: 'test', hint: 'Adds or fixes tests' },
  { id: 'build', hint: 'Build system or dependencies' },
  { id: 'ci', hint: 'CI configuration' },
  { id: 'chore', hint: 'Other changes that do not touch src or tests' },
  { id: 'revert', hint: 'Reverts an earlier commit' },
]

export type CommitInput = {
  type: string
  scope: string
  description: string
  body: string
  breaking: boolean
  breakingNote: string
  refs: string
}

export type CommitCheck = { level: 'error' | 'warn'; text: string }

const NON_IMPERATIVE =
  /^(added|adds|adding|fixed|fixes|fixing|updated|updates|updating|removed|removes|removing|changed|changes|changing|created|creates|improved|improves|refactored|renamed|moved|deleted|implemented|implements)\b/i

/** Wraps prose at `width`, keeping list items and blank lines. */
export function wrapText(text: string, width = 72): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (line.length <= width) return line
      const indent = /^(\s*(?:[-*]|\d+\.)\s+)/.exec(line)?.[1] ?? ''
      const words = line.slice(indent.length).split(/\s+/)
      const out: string[] = []
      let cur = indent
      for (const word of words) {
        if (cur.trim() && (cur + word).length > width) {
          out.push(cur.trimEnd())
          cur = ' '.repeat(indent.length)
        }
        cur += `${word} `
      }
      if (cur.trim()) out.push(cur.trimEnd())
      return out.join('\n')
    })
    .join('\n')
}

function refFooters(refs: string): string[] {
  return refs
    .split(/[,\s]+/)
    .map((ref) => ref.trim())
    .filter(Boolean)
    .map((ref) => (/^\d+$/.test(ref) ? `#${ref}` : ref))
    .map((ref) => `Refs: ${ref}`)
}

export function buildCommit(input: CommitInput): { message: string; header: string; checks: CommitCheck[] } {
  const type = input.type.trim()
  const scope = input.scope.trim()
  const description = input.description.trim().replace(/\.$/, '')
  const header = `${type}${scope ? `(${scope})` : ''}${input.breaking ? '!' : ''}: ${description}`
  const checks: CommitCheck[] = []
  if (!type) checks.push({ level: 'error', text: 'Pick a type.' })
  else if (type !== type.toLowerCase()) checks.push({ level: 'error', text: 'Write the type in lowercase.' })
  else if (!/^[a-z]+$/.test(type)) checks.push({ level: 'error', text: 'The type is one word of letters.' })
  if (scope && /[()\s]/.test(scope))
    checks.push({ level: 'error', text: 'Keep the scope to one word, without spaces or brackets.' })
  if (!description) checks.push({ level: 'error', text: 'Add a short description.' })
  if (header.length > 72)
    checks.push({ level: 'error', text: `The header is ${header.length} characters. Keep it to 72 or fewer.` })
  else if (header.length > 50)
    checks.push({ level: 'warn', text: `The header is ${header.length} characters. 50 or fewer reads best in logs.` })
  if (description && /^[A-Z][a-z]/.test(description))
    checks.push({ level: 'warn', text: 'Most projects start the description in lowercase.' })
  if (NON_IMPERATIVE.test(description)) {
    checks.push({ level: 'warn', text: 'Use the imperative mood: "add", not "added" or "adds".' })
  }
  if (input.breaking && !input.breakingNote.trim()) {
    checks.push({ level: 'warn', text: 'Say what breaks in the BREAKING CHANGE note.' })
  }
  const parts = [header]
  const body = input.body.trim()
  if (body) parts.push(wrapText(body))
  const footers: string[] = []
  if (input.breaking && input.breakingNote.trim()) footers.push(`BREAKING CHANGE: ${input.breakingNote.trim()}`)
  footers.push(...refFooters(input.refs))
  if (footers.length) parts.push(footers.join('\n'))
  return { message: parts.join('\n\n'), header, checks }
}

/* ---------- Branch names ---------- */

export const BRANCH_PREFIXES = [
  'feature/',
  'fix/',
  'bugfix/',
  'hotfix/',
  'chore/',
  'docs/',
  'refactor/',
  'release/',
  'test/',
  '',
]

/** Lowercase ASCII slug, hyphen-separated, safe for `git check-ref-format`. */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function branchName(prefix: string, ticket: string, title: string, maxLength = 50): string {
  const id = ticket
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const slug = slugify(title)
  let tail = [id, slug].filter(Boolean).join('-')
  const room = Math.max(1, maxLength - prefix.length)
  if (tail.length > room) {
    tail = tail.slice(0, room)
    // Cut at a word boundary when one is close, and never end on a hyphen.
    const lastDash = tail.lastIndexOf('-')
    if (lastDash > Math.max(id.length, room * 0.6)) tail = tail.slice(0, lastDash)
    tail = tail.replace(/-+$/, '')
  }
  return `${prefix}${tail}`
}
