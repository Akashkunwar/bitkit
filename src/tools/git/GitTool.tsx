import { useId, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'
import { downloadNamed } from '../../lib/download'
import {
  BRANCH_PREFIXES,
  COMMIT_TYPES,
  IGNORE_TEMPLATES,
  branchName,
  buildCommit,
  combineIgnores,
  type IgnoreTemplate,
} from '../../lib/gitkit'
import {
  bump,
  compareText,
  describeRange,
  maxSatisfying,
  parse,
  satisfies,
  sortVersions,
  type Release,
} from '../../lib/semver'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'

const TABS = ['ignore', 'commit', 'branch', 'semver'] as const
type Tab = (typeof TABS)[number]
const GROUPS: IgnoreTemplate['group'][] = ['Language', 'Framework', 'OS', 'Editor']
const RELEASES: Release[] = ['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease']

function CopyButton({ text, id, label = 'Copy' }: { text: string; id: string; label?: string }) {
  const { copied, copy } = useCopied()
  return (
    <button type="button" className="btn btn-sm" disabled={!text} onClick={() => void copy(text, id)}>
      {copied === id ? 'Copied' : label}
    </button>
  )
}

function IgnorePanel() {
  const [picked, setPicked] = useState<string[]>(['node', 'macos', 'vscode'])
  const [extra, setExtra] = useState('')
  useShareLink({
    ignore: [picked, setPicked, (ids) => ids.every((id) => IGNORE_TEMPLATES.some((tpl) => tpl.id === id))],
    ignoreExtra: [extra, setExtra],
  })
  const output = useMemo(() => combineIgnores(picked, extra), [picked, extra])
  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  return (
    <section className="panel stack dev-panel">
      {GROUPS.map((group) => (
        <div key={group} className="field">
          <span className="field-label">{group}</span>
          <div className="chip-row">
            {IGNORE_TEMPLATES.filter((tpl) => tpl.group === group).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className={picked.includes(tpl.id) ? 'chip chip-on' : 'chip'}
                aria-pressed={picked.includes(tpl.id)}
                onClick={() => toggle(tpl.id)}
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <label className="field">
        <span>Your own lines</span>
        <textarea
          className="code-area"
          rows={3}
          value={extra}
          spellCheck={false}
          placeholder={'secrets/\n*.local.json'}
          onChange={(e) => setExtra(e.target.value)}
        />
      </label>
      <div className="row dev-head">
        <h2 className="dv2-h dv2-grow">.gitignore</h2>
        <CopyButton text={output} id="ignore" />
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!output}
          onClick={() => void downloadNamed(new Blob([output], { type: 'text/plain' }), '.gitignore')}
        >
          Download .gitignore
        </button>
      </div>
      <textarea
        className="code-area"
        rows={14}
        readOnly
        value={output}
        aria-label="Combined .gitignore"
        placeholder="Pick one or more templates."
      />
      <p className="hint">
        Templates are trimmed versions of the common ones. Patterns repeated across sections are kept once.
      </p>
    </section>
  )
}

function CommitPanel() {
  const [type, setType] = useState('feat')
  const [scope, setScope] = useState('')
  const [description, setDescription] = useState('')
  const [body, setBody] = useState('')
  useDraft('git', { scope, description, body }, (saved) => {
    setScope(saved.scope)
    setDescription(saved.description)
    setBody(saved.body)
  })
  const [breaking, setBreaking] = useState(false)
  const [breakingNote, setBreakingNote] = useState('')
  const [refs, setRefs] = useState('')
  useShareLink({
    type: [type, setType, COMMIT_TYPES.map((item) => item.id)],
    scope: [scope, setScope],
    description: [description, setDescription],
    body: [body, setBody],
    breaking: [breaking, setBreaking],
    breakingNote: [breakingNote, setBreakingNote],
    refs: [refs, setRefs],
  })
  const breakId = useId()
  const result = useMemo(
    () => buildCommit({ type, scope, description, body, breaking, breakingNote, refs }),
    [type, scope, description, body, breaking, breakingNote, refs],
  )
  const hint = COMMIT_TYPES.find((item) => item.id === type)?.hint
  return (
    <section className="panel stack dev-panel">
      <div className="grid-2">
        <label className="field">
          <span>Type</span>
          <select className="text-input" value={type} onChange={(e) => setType(e.target.value)}>
            {COMMIT_TYPES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} · {item.hint}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Scope (optional)</span>
          <input className="text-input" value={scope} placeholder="api" onChange={(e) => setScope(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Description ({result.header.length} of 72 in the header)</span>
        <input
          className="text-input"
          value={description}
          placeholder="add token refresh"
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <label className="field">
        <span>Body (optional)</span>
        <textarea
          className="code-area dv2-wrap"
          rows={4}
          value={body}
          placeholder="Why the change was needed, and what it does."
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <label className="dv2-check" htmlFor={breakId}>
        <input id={breakId} type="checkbox" checked={breaking} onChange={(e) => setBreaking(e.target.checked)} />
        Breaking change
      </label>
      {breaking ? (
        <label className="field">
          <span>What breaks</span>
          <input
            className="text-input"
            value={breakingNote}
            placeholder="The /auth endpoint now returns 201."
            onChange={(e) => setBreakingNote(e.target.value)}
          />
        </label>
      ) : null}
      <label className="field">
        <span>Issue references (optional)</span>
        <input className="text-input" value={refs} placeholder="42, PROJ-7" onChange={(e) => setRefs(e.target.value)} />
      </label>
      <div className="row dev-head">
        <h2 className="dv2-h dv2-grow">Message</h2>
        <CopyButton text={description.trim() ? result.message : ''} id="commit" />
      </div>
      <pre className="dv2-pre">{result.message}</pre>
      {result.checks.length ? (
        <ul className="dv2-checks">
          {result.checks.map((check) => (
            <li key={check.text} className={check.level === 'error' ? 'status-bad' : 'hint'}>
              {check.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">Looks good. {hint ? `${type}: ${hint.toLowerCase()}.` : ''}</p>
      )}
      <p className="hint">
        Body lines are wrapped at 72 characters. Use <code>git commit -F file</code> or paste into your editor to keep
        the line breaks.
      </p>
    </section>
  )
}

function BranchPanel() {
  const [prefix, setPrefix] = useState('feature/')
  const [ticket, setTicket] = useState('PROJ-123')
  const [title, setTitle] = useState('Add dark mode toggle to settings')
  const [max, setMax] = useState('50')
  useShareLink({
    prefix: [prefix, setPrefix],
    ticket: [ticket, setTicket],
    title: [title, setTitle],
    max: [max, setMax],
  })
  const name = useMemo(
    () => branchName(prefix, ticket, title, Math.max(10, Number(max) || 50)),
    [prefix, ticket, title, max],
  )
  const command = `git switch -c ${name}`
  return (
    <section className="panel stack dev-panel">
      <div className="grid-2">
        <label className="field">
          <span>Prefix</span>
          <select className="text-input" value={prefix} onChange={(e) => setPrefix(e.target.value)}>
            {BRANCH_PREFIXES.map((p) => (
              <option key={p} value={p}>
                {p || 'No prefix'}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Ticket id (optional)</span>
          <input className="text-input" value={ticket} onChange={(e) => setTicket(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Title</span>
        <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field dv2-narrow">
        <span>Maximum length</span>
        <input className="text-input" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
      </label>
      <div className="result-list">
        <div className="result-row">
          <code>{name}</code>
          <CopyButton text={name} id="branch" />
        </div>
        <div className="result-row">
          <code>{command}</code>
          <CopyButton text={command} id="cmd" />
        </div>
      </div>
      <p className="hint">
        Lowercase letters, digits, and hyphens. Accents are dropped, and the cut lands on a word break.
      </p>
    </section>
  )
}

function SemverPanel() {
  const [version, setVersion] = useState('1.4.2-beta.3+build.77')
  const [preid, setPreid] = useState('beta')
  const [a, setA] = useState('1.10.0')
  const [b, setB] = useState('1.9.9')
  const [list, setList] = useState('2.0.0\n1.0.0-rc.1\n1.0.0\n1.10.0\n1.2.0\n1.0.0-alpha\n1.2.0-beta.2\n0.9.0')
  const [desc, setDesc] = useState(false)
  const [range, setRange] = useState('^1.2.0 || >=2.0.0 <2.1')
  const [includePre, setIncludePre] = useState(false)
  useShareLink({
    version: [version, setVersion],
    preid: [preid, setPreid],
    a: [a, setA],
    b: [b, setB],
    list: [list, setList],
    desc: [desc, setDesc],
    range: [range, setRange],
    includePre: [includePre, setIncludePre],
  })
  const descId = useId()
  const preId = useId()

  const parsed = useMemo(() => parse(version), [version])
  const cmp = useMemo(() => {
    try {
      return { value: compareText(a, b), error: null }
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : 'Could not compare.' }
    }
  }, [a, b])
  const sorted = useMemo(() => sortVersions(list.split(/[\n,]+/), desc), [list, desc])
  const rangeInfo = useMemo(() => {
    try {
      const lines = list
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      return {
        expanded: describeRange(range),
        rows: lines.map((v) => ({ v, ok: parse(v) ? satisfies(v, range, includePre) : null })),
        best: includePre ? null : maxSatisfying(lines, range),
        error: null,
      }
    } catch (err) {
      return {
        expanded: '',
        rows: [],
        best: null,
        error: err instanceof Error ? err.message : 'Could not read that range.',
      }
    }
  }, [range, list, includePre])

  return (
    <section className="panel stack dev-panel">
      <h2 className="dv2-h">Parse and bump</h2>
      <div className="grid-2">
        <label className="field">
          <span>Version</span>
          <input className="text-input dv2-mono" value={version} onChange={(e) => setVersion(e.target.value)} />
        </label>
        <label className="field">
          <span>Prerelease name</span>
          <input
            className="text-input dv2-mono"
            value={preid}
            placeholder="beta"
            onChange={(e) => setPreid(e.target.value)}
          />
        </label>
      </div>
      {parsed ? (
        <>
          <dl className="dv2-facts">
            {(
              [
                ['Major', parsed.major],
                ['Minor', parsed.minor],
                ['Patch', parsed.patch],
                ['Prerelease', parsed.prerelease.join('.') || 'None'],
                ['Build', parsed.build.join('.') || 'None'],
              ] as [string, string | number][]
            ).map(([label, value]) => (
              <div key={label} className="dv2-fact">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Bump</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {RELEASES.map((release) => {
                  let next: string
                  try {
                    next = bump(version, release, preid)
                  } catch (err) {
                    next = err instanceof Error ? err.message : 'Not possible'
                  }
                  return (
                    <tr key={release}>
                      <td>{release}</td>
                      <td className="dv2-mono">{next}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <ErrorText>
          That is not a valid SemVer version (MAJOR.MINOR.PATCH, with optional -prerelease and +build).
        </ErrorText>
      )}

      <h2 className="dv2-h">Compare</h2>
      <div className="grid-2">
        <label className="field">
          <span>Version A</span>
          <input className="text-input dv2-mono" value={a} onChange={(e) => setA(e.target.value)} />
        </label>
        <label className="field">
          <span>Version B</span>
          <input className="text-input dv2-mono" value={b} onChange={(e) => setB(e.target.value)} />
        </label>
      </div>
      {cmp.error ? (
        <ErrorText>{cmp.error}</ErrorText>
      ) : (
        <p className="big-answer dv2-mono">
          {a.trim()} {cmp.value === 0 ? '=' : cmp.value! < 0 ? '<' : '>'} {b.trim()}
        </p>
      )}

      <h2 className="dv2-h">Sort and match a range</h2>
      <label className="field">
        <span>Versions, one per line</span>
        <textarea
          className="code-area"
          rows={6}
          value={list}
          spellCheck={false}
          onChange={(e) => setList(e.target.value)}
        />
      </label>
      <label className="dv2-check" htmlFor={descId}>
        <input id={descId} type="checkbox" checked={desc} onChange={(e) => setDesc(e.target.checked)} />
        Newest first
      </label>
      <div className="row">
        <code className="dv2-inline dv2-grow">{sorted.sorted.join('  ') || 'No valid versions'}</code>
        <CopyButton text={sorted.sorted.join('\n')} id="sorted" label="Copy sorted" />
      </div>
      {sorted.invalid.length ? <ErrorText>Not SemVer: {sorted.invalid.join(', ')}</ErrorText> : null}

      <label className="field">
        <span>Range</span>
        <input
          className="text-input dv2-mono"
          value={range}
          spellCheck={false}
          onChange={(e) => setRange(e.target.value)}
        />
      </label>
      <label className="dv2-check" htmlFor={preId}>
        <input id={preId} type="checkbox" checked={includePre} onChange={(e) => setIncludePre(e.target.checked)} />
        Include prereleases (npm's --include-prerelease)
      </label>
      {rangeInfo.error ? (
        <ErrorText>{rangeInfo.error}</ErrorText>
      ) : (
        <>
          <p className="hint">
            Means <code>{rangeInfo.expanded}</code>
            {rangeInfo.best ? (
              <>
                . Highest match: <code>{rangeInfo.best}</code>
              </>
            ) : null}
            .
          </p>
          <ul className="result-list dv2-list">
            {rangeInfo.rows.map((row, i) => (
              <li key={`${row.v}-${i}`} className="result-row" data-active={row.ok === true}>
                <code>{row.v}</code>
                <span className={row.ok === false ? 'hint' : row.ok == null ? 'status-bad' : 'dv2-yes'}>
                  {row.ok == null ? 'Not SemVer' : row.ok ? 'Matches' : 'No match'}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="hint">
        Follows npm&apos;s rules: <code>^</code>, <code>~</code>, <code>1.x</code>, <code>1.2.3 - 2.3</code>,
        comparators, and <code>||</code>. A prerelease only matches when the range names a prerelease of the same
        major.minor.patch.
      </p>
    </section>
  )
}

export default function GitTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'ignore')
  return (
    <ToolLayout title="Git helpers" lede=".gitignore files, commit messages, branch names, and SemVer.">
      <div className="dev-seg">
        <Segmented
          label="Helper"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'ignore', label: '.gitignore' },
            { value: 'commit', label: 'Commit message' },
            { value: 'branch', label: 'Branch name' },
            { value: 'semver', label: 'SemVer' },
          ]}
        />
      </div>
      {tab === 'ignore' ? <IgnorePanel /> : null}
      {tab === 'commit' ? <CommitPanel /> : null}
      {tab === 'branch' ? <BranchPanel /> : null}
      {tab === 'semver' ? <SemverPanel /> : null}
    </ToolLayout>
  )
}
