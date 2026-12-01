import { useMemo, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/profile'
import {
  compareBlobs,
  contextWindow,
  duplicatesToCsv,
  findDuplicates,
  folderOverview,
  hexAround,
  itemPath,
  sha256Blob,
  type CompareResult,
  type DupeProgress,
  type DuplicateGroup,
  type FileItem,
  type HexLine,
  type Tally,
  type TreeNode,
} from '../../lib/fileCheck'

type Mode = 'dupes' | 'compare' | 'folder'

const FOLDER_PICKER = typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input')

function toItems(files: File[]): FileItem[] {
  return files.map((file) => ({ file, path: itemPath(file) }))
}

function mergeItems(prev: FileItem[], next: FileItem[]): FileItem[] {
  const key = (item: FileItem) => `${item.path}\u0000${item.file.size}\u0000${item.file.lastModified}`
  const seen = new Set(prev.map(key))
  return [...prev, ...next.filter((item) => !seen.has(key(item)))]
}

export default function FileCheckTool() {
  const [mode, setMode] = useState<Mode>('dupes')
  return (
    <ToolLayout title="File check" lede="Find duplicate files, compare two byte by byte, and size up a folder.">
      <Segmented
        label="Check"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'dupes', label: 'Duplicates' },
          { value: 'compare', label: 'Compare two files' },
          { value: 'folder', label: 'Folder overview' },
        ]}
      />
      <p className="hint">Files are read in this tab and never uploaded.</p>
      {mode === 'dupes' ? <Duplicates /> : mode === 'compare' ? <Compare /> : <Folder />}
    </ToolLayout>
  )
}

function FolderButton({ label, onFiles }: { label: string; onFiles: (files: File[]) => void }) {
  const ref = useRef<HTMLInputElement | null>(null)
  if (!FOLDER_PICKER) return null
  return (
    <>
      <button type="button" className="btn" onClick={() => ref.current?.click()}>
        {label}
      </button>
      <input
        ref={(el) => {
          ref.current = el
          el?.setAttribute('webkitdirectory', '')
        }}
        type="file"
        multiple
        hidden
        aria-label={label}
        onChange={(e) => {
          onFiles(e.target.files ? [...e.target.files] : [])
          e.target.value = ''
        }}
      />
    </>
  )
}

function Picker({ onFiles, label }: { onFiles: (files: File[]) => void; label: string }) {
  return (
    <DropZone accept="" multiple label={label} buttonLabel="Choose files" onFiles={onFiles}>
      <div className="dropzone-actions">
        <FolderButton label="Choose folder" onFiles={onFiles} />
      </div>
    </DropZone>
  )
}

function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(value * 100)
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  )
}

// ------------------------------------------------------------ duplicates

function Duplicates() {
  const [items, setItems] = useState<FileItem[]>([])
  const [progress, setProgress] = useState<DupeProgress | null>(null)
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancel = useRef({ cancelled: false })

  const total = useMemo(() => items.reduce((sum, item) => sum + item.file.size, 0), [items])
  const wasted = useMemo(() => (groups ?? []).reduce((sum, g) => sum + g.wasted, 0), [groups])

  const add = (files: File[]) => {
    setItems((prev) => mergeItems(prev, toItems(files)))
    setGroups(null)
  }

  const run = async () => {
    cancel.current = { cancelled: false }
    const signal = cancel.current
    setError(null)
    setGroups(null)
    setProgress({ done: 0, total: 0, bytesDone: 0, bytesTotal: 0, current: '' })
    try {
      const found = await findDuplicates(items, setProgress, sha256Blob, signal)
      if (!signal.cancelled) setGroups(found)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read one of the files.')
    } finally {
      setProgress(null)
    }
  }

  return (
    <section className="fck-section" aria-labelledby="fck-dupes">
      <h2 id="fck-dupes" className="visually-hidden">
        Duplicates
      </h2>
      <Picker onFiles={add} label="Drop files here, or choose a folder." />
      {items.length ? (
        <div className="row fck-row">
          <span className="pill">
            <strong>{items.length.toLocaleString('en-US')}</strong> files · {formatBytes(total)}
          </span>
          <button type="button" className="btn btn-primary" disabled={Boolean(progress)} onClick={() => void run()}>
            Find duplicates
          </button>
          <button
            type="button"
            className="btn"
            disabled={Boolean(progress)}
            onClick={() => {
              setItems([])
              setGroups(null)
            }}
          >
            Clear
          </button>
        </div>
      ) : null}
      <p className="hint">
        Only files that share a size are hashed (SHA-256), so most folders finish quickly. Empty files are skipped.
      </p>

      {progress ? (
        <div className="fck-progress" aria-live="polite">
          <p className="hint">
            Hashing {progress.done.toLocaleString('en-US')} of {progress.total.toLocaleString('en-US')} candidates ·{' '}
            {formatBytes(progress.bytesDone)} of {formatBytes(progress.bytesTotal)}
          </p>
          <ProgressBar
            value={progress.bytesTotal ? progress.bytesDone / progress.bytesTotal : 0}
            label="Hashing progress"
          />
          <button type="button" className="btn btn-sm" onClick={() => (cancel.current.cancelled = true)}>
            Stop
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="status-bad" role="alert">
          {error}
        </p>
      ) : null}

      {groups ? (
        groups.length ? (
          <>
            <div className="stat-grid">
              <div className="stat">
                <span className="stat-label">Duplicate groups</span>
                <span className="stat-value">{groups.length.toLocaleString('en-US')}</span>
              </div>
              <div className="stat">
                <span className="stat-label">Extra copies</span>
                <span className="stat-value">
                  {groups.reduce((sum, g) => sum + g.paths.length - 1, 0).toLocaleString('en-US')}
                </span>
              </div>
              <div className="stat" data-tone="accent">
                <span className="stat-label">Space you could free</span>
                <span className="stat-value">{formatBytes(wasted)}</span>
              </div>
            </div>
            <p className="banner">
              A browser cannot delete files. Keep one copy from each group and remove the others in your file manager.
            </p>
            <div className="row">
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void downloadNamed(new Blob([duplicatesToCsv(groups)], { type: 'text/csv' }), 'duplicates.csv')
                }
              >
                Download list (.csv)
              </button>
            </div>
            <ol className="fck-groups">
              {groups.map((group) => (
                <li key={group.hash} className="fck-group">
                  <p className="fck-group-head">
                    <strong>{group.paths.length} copies</strong> · {formatBytes(group.size)} each ·{' '}
                    <code title={group.hash}>{group.hash.slice(0, 12)}…</code>
                  </p>
                  <ul>
                    {group.paths.map((path) => (
                      <li key={path}>{path}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="status-ok">No duplicates among these files.</p>
        )
      ) : null}
    </section>
  )
}

// ------------------------------------------------------------ compare

type Context = { at: number; a: HexLine[]; b: HexLine[] }

function Compare() {
  const [a, setA] = useState<File | null>(null)
  const [b, setB] = useState<File | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [result, setResult] = useState<(CompareResult & { hashA: string; hashB: string }) | null>(null)
  const [contexts, setContexts] = useState<Context[]>([])
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    if (!a || !b) return
    setError(null)
    setResult(null)
    setContexts([])
    setProgress(0)
    try {
      const total = a.size + b.size + Math.min(a.size, b.size)
      let doneA = 0
      let doneB = 0
      const tick = (cmp: number) =>
        setProgress((doneA * a.size + doneB * b.size + cmp * Math.min(a.size, b.size)) / Math.max(1, total))
      const hashA = await sha256Blob(a, (f) => {
        doneA = f
        tick(0)
      })
      const hashB = await sha256Blob(b, (f) => {
        doneB = f
        tick(0)
      })
      const cmp = hashA === hashB && a.size === b.size ? null : await compareBlobs(a, b, tick)
      const res: CompareResult = cmp ?? {
        identical: true,
        differing: 0,
        firstDiff: null,
        samples: [],
        sizeA: a.size,
        sizeB: b.size,
        extra: 0,
      }
      const ctx: Context[] = []
      for (const at of res.samples) {
        const win = contextWindow(at, Math.max(a.size, b.size))
        const [x, y] = await Promise.all([
          a.slice(win.start, win.end).arrayBuffer(),
          b.slice(win.start, win.end).arrayBuffer(),
        ])
        ctx.push({ at, a: hexAround(new Uint8Array(x), win.start), b: hexAround(new Uint8Array(y), win.start) })
      }
      setResult({ ...res, hashA, hashB })
      setContexts(ctx)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read those files.')
    } finally {
      setProgress(null)
    }
  }

  return (
    <section className="fck-section" aria-labelledby="fck-compare">
      <h2 id="fck-compare" className="visually-hidden">
        Compare two files
      </h2>
      <div className="fck-pair">
        <DropZone
          accept=""
          compact
          label={a ? `A: ${a.name}` : 'File A'}
          hint={a ? formatBytes(a.size) : undefined}
          buttonLabel="Choose A"
          onFiles={(files) => {
            setA(files[0] ?? null)
            setResult(null)
          }}
        />
        <DropZone
          accept=""
          compact
          label={b ? `B: ${b.name}` : 'File B'}
          hint={b ? formatBytes(b.size) : undefined}
          buttonLabel="Choose B"
          onFiles={(files) => {
            setB(files[0] ?? null)
            setResult(null)
          }}
        />
      </div>
      <div className="row fck-row">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!a || !b || progress != null}
          onClick={() => void run()}
        >
          Compare
        </button>
      </div>
      {progress != null ? <ProgressBar value={progress} label="Compare progress" /> : null}
      {error ? (
        <p className="status-bad" role="alert">
          {error}
        </p>
      ) : null}
      {result && a && b ? (
        <>
          <p className={result.identical ? 'banner ok' : 'banner warn'} role="status">
            {result.identical
              ? 'The files are identical, byte for byte.'
              : `The files differ. First difference at byte ${result.firstDiff?.toLocaleString('en-US')} (0x${(result.firstDiff ?? 0).toString(16)}).`}
          </p>
          <div className="table-wrap">
            <table className="simple-table fck-table">
              <caption className="visually-hidden">File details</caption>
              <thead>
                <tr>
                  <th scope="col">File</th>
                  <th scope="col" className="num">
                    Size
                  </th>
                  <th scope="col">SHA-256</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>A: {a.name}</td>
                  <td className="num">{result.sizeA.toLocaleString('en-US')} B</td>
                  <td>
                    <code className="fck-hash">{result.hashA}</code>
                  </td>
                </tr>
                <tr>
                  <td>B: {b.name}</td>
                  <td className="num">{result.sizeB.toLocaleString('en-US')} B</td>
                  <td>
                    <code className="fck-hash">{result.hashB}</code>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {!result.identical ? (
            <>
              <p className="hint">
                {result.differing.toLocaleString('en-US')} differing byte{result.differing === 1 ? '' : 's'} in the
                shared length
                {result.extra
                  ? `, plus ${result.extra.toLocaleString('en-US')} byte${result.extra === 1 ? '' : 's'} only in the longer file`
                  : ''}
                .
              </p>
              {contexts.map((ctx) => (
                <div key={ctx.at} className="fck-hex-pair">
                  <h3 className="fck-sub">Around byte {ctx.at.toLocaleString('en-US')}</h3>
                  <HexBlock title="A" lines={ctx.a} other={ctx.b} />
                  <HexBlock title="B" lines={ctx.b} other={ctx.a} />
                </div>
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  )
}

function HexBlock({ title, lines, other }: { title: string; lines: HexLine[]; other: HexLine[] }) {
  return (
    <div className="fck-hex" role="group" aria-label={`File ${title} bytes`}>
      <span className="fck-hex-title">{title}</span>
      <pre>
        {lines.map((line, r) => (
          <span key={line.offset} className="fck-hex-line">
            <span className="fck-hex-off">{line.offset}</span>{' '}
            {line.cells.map((cell, c) => {
              const differs = other[r]?.cells[c] !== cell
              return (
                <span key={c}>
                  {c ? ' ' : ''}
                  {differs ? <mark>{cell}</mark> : cell}
                </span>
              )
            })}
            {'   '.repeat(16 - line.cells.length)} <span className="fck-hex-ascii">{line.ascii}</span>
            {'\n'}
          </span>
        ))}
      </pre>
    </div>
  )
}

// ------------------------------------------------------------ folder overview

function Folder() {
  const [items, setItems] = useState<FileItem[]>([])
  const overview = useMemo(
    () => (items.length ? folderOverview(items.map((item) => ({ path: item.path, size: item.file.size }))) : null),
    [items],
  )
  return (
    <section className="fck-section" aria-labelledby="fck-folder">
      <h2 id="fck-folder" className="visually-hidden">
        Folder overview
      </h2>
      <Picker
        onFiles={(files) => setItems((prev) => mergeItems(prev, toItems(files)))}
        label="Choose a folder to size up."
      />
      {!FOLDER_PICKER ? <p className="hint">This browser cannot pick folders. Choose the files instead.</p> : null}
      {overview ? (
        <>
          <div className="row fck-row">
            <button type="button" className="btn" onClick={() => setItems([])}>
              Clear
            </button>
          </div>
          <div className="stat-grid">
            <div className="stat">
              <span className="stat-label">Files</span>
              <span className="stat-value">{overview.files.toLocaleString('en-US')}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Total size</span>
              <span className="stat-value">{formatBytes(overview.bytes)}</span>
            </div>
            <div className="stat">
              <span className="stat-label">File types</span>
              <span className="stat-value">{overview.byExtension.length.toLocaleString('en-US')}</span>
            </div>
          </div>
          <div className="fck-cols">
            <TallyTable title="By type" rows={overview.byType} total={overview.bytes} />
            <TallyTable title="By extension" rows={overview.byExtension.slice(0, 30)} total={overview.bytes} />
          </div>
          <h3 className="fck-sub">Largest files</h3>
          <div className="table-wrap">
            <table className="simple-table">
              <caption className="visually-hidden">Largest files</caption>
              <thead>
                <tr>
                  <th scope="col">Path</th>
                  <th scope="col" className="num">
                    Size
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.largest.map((row) => (
                  <tr key={row.path}>
                    <td className="fck-path">{row.path}</td>
                    <td className="num">{formatBytes(row.bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="fck-sub">Size by folder</h3>
          <div className="fck-tree">
            <TreeRow node={overview.tree} total={overview.tree.bytes} depth={0} />
          </div>
        </>
      ) : null}
    </section>
  )
}

function TallyTable({ title, rows, total }: { title: string; rows: Tally[]; total: number }) {
  return (
    <div>
      <h3 className="fck-sub">{title}</h3>
      <div className="table-wrap">
        <table className="simple-table">
          <caption className="visually-hidden">{title}</caption>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col" className="num">
                Files
              </th>
              <th scope="col" className="num">
                Size
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>
                  {row.key}
                  <span className="fck-bar" style={{ width: `${(row.bytes / Math.max(1, total)) * 100}%` }} />
                </td>
                <td className="num">{row.files.toLocaleString('en-US')}</td>
                <td className="num">{formatBytes(row.bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const TREE_LIMIT = 60

function TreeRow({ node, total, depth }: { node: TreeNode; total: number; depth: number }) {
  const label = (
    <span className="fck-node">
      <span className="fck-node-name">{node.name || 'Selected files'}</span>
      <span className="fck-node-bar" aria-hidden="true">
        <span style={{ width: `${(node.bytes / Math.max(1, total)) * 100}%` }} />
      </span>
      <span className="fck-node-size">
        {formatBytes(node.bytes)} · {node.files.toLocaleString('en-US')}
      </span>
    </span>
  )
  if (!node.children.length) return <div className="fck-leaf">{label}</div>
  return (
    <details open={depth < 1}>
      <summary>{label}</summary>
      <div className="fck-children">
        {node.children.slice(0, TREE_LIMIT).map((child) => (
          <TreeRow key={child.path} node={child} total={total} depth={depth + 1} />
        ))}
        {node.children.length > TREE_LIMIT ? (
          <p className="hint">and {node.children.length - TREE_LIMIT} smaller folders</p>
        ) : null}
      </div>
    </details>
  )
}
