import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { FolderInput, FolderPlus, GripVertical, Pencil, Star, Trash2 } from 'lucide-react'
import { ErrorText } from '../components/ErrorText'
import { ToolIcon } from '../components/ToolIcon'
import { announce } from '../lib/announce'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import {
  arrange,
  MOST_FOLDERS,
  NAME_LENGTH,
  place,
  saveFolders,
  tidyName,
  useFolders,
  type Arranged,
} from '../lib/myTools'
import { useUndo } from '../lib/undo'
import { setPins, usePins } from '../lib/usePins'
import { getTool } from '../registry'

/** Where a dragged tool would go. `folder` is null for the tools in no folder. */
type Spot = { folder: string | null; index: number }

const EDGE = 72
const LOOSE = 'loose'

/** The pinned tools with their folders, to be put in order by dragging, by keyboard or from a menu. */
export function PinList({ onShare }: { onShare: (source: string) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pins } = usePins()
  const folders = useFolders()
  const { push } = useUndo()
  const now = arrange(pins, folders)
  const [dragged, setDragged] = useState<string | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)

  const titleOf = (id: string) => {
    const tool = getTool(id)
    return tool ? toolText(language, tool).title : id
  }
  const folderName = (id: string | null) =>
    now.folders.find((folder) => folder.id === id)?.name ?? L('No folder', 'किसी फ़ोल्डर में नहीं')

  const save = (next: Arranged) => {
    // Tools that are not pinned just now stay noted in their folder, at its end.
    const kept = next.folders.map((folder) => {
      const before = folders.find((one) => one.id === folder.id)?.tools ?? []
      return { ...folder, tools: [...folder.tools, ...before.filter((id) => !pins.includes(id))] }
    })
    void setPins(next.order)
    void saveFolders(kept)
  }

  const moveTo = (id: string, to: Spot) => {
    const next = place(now, id, to.folder, to.index)
    save(next)
    const group = to.folder === null ? next.loose : next.folders.find((one) => one.id === to.folder)!.tools
    announce(
      L(
        `${titleOf(id)} moved to place ${group.indexOf(id) + 1} of ${group.length}, ${folderName(to.folder)}.`,
        `${titleOf(id)} अब ${folderName(to.folder)} में ${group.length} में से ${group.indexOf(id) + 1} नंबर पर है।`,
      ),
    )
  }

  /** One step up or down, on into the next folder at the end of one. */
  const step = (id: string, by: 1 | -1) => {
    const groups = [{ folder: null as string | null, tools: now.loose }].concat(
      now.folders.map((folder) => ({ folder: folder.id as string | null, tools: folder.tools })),
    )
    const at = groups.findIndex((group) => group.tools.includes(id))
    const index = groups[at].tools.indexOf(id) + by
    if (index >= 0 && index < groups[at].tools.length) moveTo(id, { folder: groups[at].folder, index })
    else if (groups[at + by])
      moveTo(id, { folder: groups[at + by].folder, index: by > 0 ? 0 : groups[at + by].tools.length })
    else return
    window.requestAnimationFrame(() =>
      list.current?.querySelector<HTMLElement>(`[data-pin="${id}"] .pin-handle`)?.focus(),
    )
  }

  const spotAt = (x: number, y: number, own: string): Spot | null => {
    const element = document.elementFromPoint(x, y)
    const group = element?.closest<HTMLElement>('[data-folder]')
    if (!group || !list.current?.contains(group)) return null
    const others = [...group.querySelectorAll<HTMLElement>('[data-pin]')].filter((row) => row.dataset.pin !== own)
    const below = others.findIndex((row) => {
      const box = row.getBoundingClientRect()
      return y < box.top + box.height / 2
    })
    const folder = group.dataset.folder!
    return { folder: folder === LOOSE ? null : folder, index: below < 0 ? others.length : below }
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragged(id)
    setSpot(null)
  }
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!dragged) return
    setSpot(spotAt(event.clientX, event.clientY, dragged))
    if (event.clientY < EDGE) window.scrollBy(0, -12)
    else if (event.clientY > window.innerHeight - EDGE) window.scrollBy(0, 12)
  }
  const drop = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragged) {
      const to = spot && spotAt(event.clientX, event.clientY, dragged)
      if (to) moveTo(dragged, to)
    }
    setDragged(null)
    setSpot(null)
  }
  const onHandleKey = (event: KeyboardEvent, id: string) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    step(id, event.key === 'ArrowUp' ? -1 : 1)
  }

  const unpin = (id: string) => {
    const before = pins
    void setPins(pins.filter((other) => other !== id))
    push({
      label: L(`Unpinned ${titleOf(id)}`, `${titleOf(id)} को पिन से हटाया`),
      undo: () => setPins(before),
    })
  }

  const nameProblem = (own: string | null) => {
    if (!tidyName(name)) return L('Give the folder a name.', 'फ़ोल्डर को कोई नाम दें।')
    const same = folders.some(
      (folder) => folder.id !== own && folder.name.toLowerCase() === tidyName(name).toLowerCase(),
    )
    return same ? L('There is a folder with this name already.', 'इस नाम का फ़ोल्डर पहले से है।') : null
  }
  const saveName = (own: string | null) => {
    const wrong = nameProblem(own)
    setProblem(wrong)
    if (wrong) return
    void saveFolders(
      own
        ? folders.map((folder) => (folder.id === own ? { ...folder, name: tidyName(name) } : folder))
        : [...folders, { id: crypto.randomUUID(), name: tidyName(name), tools: [] }],
    )
    if (!own) announce(L(`Folder ${tidyName(name)} added.`, `${tidyName(name)} फ़ोल्डर बना।`))
    setRenaming(null)
    setName('')
  }
  const removeFolder = (id: string) => {
    const before = folders
    const order = pins
    void saveFolders(folders.filter((folder) => folder.id !== id))
    push({
      label: L(`Deleted the folder ${folderName(id)}`, `${folderName(id)} फ़ोल्डर हटाया`),
      undo: async () => {
        await Promise.all([saveFolders(before), setPins(order)])
      },
    })
  }

  const row = (id: string, index: number, folder: string | null, group: string[]) => {
    const tool = getTool(id)
    if (!tool) return null
    const title = titleOf(id)
    const number = now.order.indexOf(id) + 1
    const others = group.filter((other) => other !== dragged)
    const shownAt = others.indexOf(id)
    const here = spot && spot.folder === folder && dragged !== id
    return (
      <li
        key={id}
        className="pin-row"
        data-pin={id}
        data-dragged={dragged === id || undefined}
        data-drop={
          here && spot.index === shownAt
            ? 'before'
            : here && spot.index === others.length && shownAt === others.length - 1
              ? 'after'
              : undefined
        }
      >
        <button
          type="button"
          className="pin-handle"
          aria-label={L(
            `Move ${title}, place ${index + 1} of ${group.length}. Drag it, or press the up and down arrows.`,
            `${title} को खिसकाएँ, ${group.length} में से ${index + 1} नंबर। खींचें, या ऊपर-नीचे के तीर दबाएँ।`,
          )}
          onPointerDown={(event) => onPointerDown(event, id)}
          onPointerMove={onPointerMove}
          onPointerUp={drop}
          onPointerCancel={() => {
            setDragged(null)
            setSpot(null)
          }}
          onKeyDown={(event) => onHandleKey(event, id)}
        >
          <GripVertical size={18} aria-hidden="true" />
        </button>
        <Link className="pin-link" to={tool.path}>
          <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
          <span>{title}</span>
          {number <= 9 ? <kbd aria-hidden="true">{number}</kbd> : null}
        </Link>
        {now.folders.length ? (
          <span className="pin-folder" title={L('Move to a folder', 'किसी फ़ोल्डर में रखें')}>
            <FolderInput size={17} aria-hidden="true" />
            <select
              className="text-input"
              aria-label={L(`Folder for ${title}`, `${title} का फ़ोल्डर`)}
              value={folder ?? LOOSE}
              onChange={(event) => {
                const to = event.target.value === LOOSE ? null : event.target.value
                moveTo(id, { folder: to, index: Number.MAX_SAFE_INTEGER })
              }}
            >
              <option value={LOOSE}>{folderName(null)}</option>
              {now.folders.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          </span>
        ) : null}
        <button
          type="button"
          className="icon-btn btn-ghost pin-star"
          aria-label={L(`Unpin ${title}`, `${title} को पिन से हटाएँ`)}
          title={L('Unpin', 'पिन हटाएँ')}
          onClick={() => unpin(id)}
        >
          <Star size={17} aria-hidden="true" />
        </button>
      </li>
    )
  }

  const nameForm = (own: string | null) => (
    <form
      className="folder-form"
      onSubmit={(event) => {
        event.preventDefault()
        saveName(own)
      }}
    >
      <label className="field">
        <span>{own ? L('Folder name', 'फ़ोल्डर का नाम') : L('New folder', 'नया फ़ोल्डर')}</span>
        <input
          value={name}
          maxLength={NAME_LENGTH}
          autoComplete="off"
          autoFocus={own !== null}
          placeholder={L('Such as Work or Exam forms', 'जैसे ऑफ़िस या परीक्षा फ़ॉर्म')}
          onChange={(event) => {
            setName(event.target.value)
            setProblem(null)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !own) return
            setRenaming(null)
            setName('')
          }}
        />
      </label>
      <button type="submit" className="btn">
        {own ? null : <FolderPlus size={16} aria-hidden="true" />}
        {own ? L('Save name', 'नाम सहेजें') : L('Add folder', 'फ़ोल्डर बनाएँ')}
      </button>
      <ErrorText>{problem}</ErrorText>
    </form>
  )

  if (!pins.length && !folders.length) return null
  return (
    <div className="pin-list" ref={list} data-dragging={!!dragged || undefined}>
      {now.loose.length || !now.folders.length || dragged ? (
        <section data-folder={LOOSE} data-over={(!!spot && spot.folder === null) || undefined}>
          {now.folders.length ? <h3>{folderName(null)}</h3> : null}
          <ul>{now.loose.map((id, index) => row(id, index, null, now.loose))}</ul>
        </section>
      ) : null}
      {now.folders.map((folder) => (
        <section
          key={folder.id}
          data-folder={folder.id}
          data-over={(!!spot && spot.folder === folder.id) || undefined}
          aria-label={folder.name}
        >
          {renaming === folder.id ? (
            nameForm(folder.id)
          ) : (
            <div className="folder-head">
              <h3>{folder.name}</h3>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={!folder.tools.length}
                onClick={() => onShare(folder.id)}
              >
                {L('Share', 'शेयर करें')}
                <span className="visually-hidden">: {folder.name}</span>
              </button>
              <button
                type="button"
                className="icon-btn btn-ghost"
                aria-label={L(`Rename ${folder.name}`, `${folder.name} का नाम बदलें`)}
                onClick={() => {
                  setProblem(null)
                  setName(folder.name)
                  setRenaming(folder.id)
                }}
              >
                <Pencil size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-btn btn-ghost"
                aria-label={L(`Delete the folder ${folder.name}`, `${folder.name} फ़ोल्डर हटाएँ`)}
                title={L('The tools stay pinned', 'उपकरण पिन रहेंगे')}
                onClick={() => removeFolder(folder.id)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          <ul>{folder.tools.map((id, index) => row(id, index, folder.id, folder.tools))}</ul>
          {folder.tools.length ? null : (
            <p className="hint">
              {L('Empty. Drag a pinned tool in here.', 'खाली है। कोई पिन किया उपकरण यहाँ खींच लाएँ।')}
            </p>
          )}
        </section>
      ))}
      {renaming || !pins.length ? null : folders.length < MOST_FOLDERS ? nameForm(null) : null}
    </div>
  )
}
