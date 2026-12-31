import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Download, PenLine, Plus, Trash2, UserRound } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ErrorText } from '../../components/ErrorText'
import { ShareButton } from '../../components/ShareButton'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useI18n, type Language } from '../../lib/i18n'
import {
  draftProblem,
  LONGEST_MESSAGE,
  LONGEST_NAME,
  MOST_PEOPLE,
  MOST_PLACES,
  newPlace,
  withoutPerson,
  type DraftProblem,
  type PageSize,
  type Place,
  type PlaceKind,
  type RequestDraft,
} from '../../lib/signPlaces'
import { makeRequest } from '../../lib/signRequest'
import { useUnsavedWork } from '../../lib/unsaved'
import { useRemoval } from '../../lib/useRemoval'
import { colourOf } from './boxes'
import { PageStage } from './PageStage'
import { PlaceBox } from './PlaceBox'
import { troubleText } from './trouble'

type Props = { file: File; bytes: Uint8Array; doc: PDFDocumentProxy }

const stem = (name: string) => name.replace(/\.pdf$/i, '')

/** The sender's side: who signs, and where. */
export function AskView({ file, bytes, doc }: Props) {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [draft, setDraft] = useState<RequestDraft>({
    title: stem(file.name).slice(0, 300),
    from: '',
    message: '',
    language,
    people: [''],
    places: [],
  })
  const [person, setPerson] = useState(0)
  const [page, setPage] = useState(0)
  const [size, setSize] = useState<PageSize>({ width: 595, height: 842 })
  const [selected, setSelected] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<{ draft: RequestDraft; file: File; saved: boolean } | null>(null)
  const adders = useRef<HTMLDivElement>(null)
  useUnsavedWork(draft.places)

  // On a phone the page is below the buttons, and a new box would appear out of sight.
  useEffect(() => {
    if (added) document.getElementById(`box-${added}`)?.scrollIntoView({ block: 'center' })
  }, [added])

  const change = (next: Partial<RequestDraft>) => {
    setDraft((now) => ({ ...now, ...next }))
    setError(null)
  }
  const nameOf = (index: number) => draft.people[index]?.trim() || L(`Person ${index + 1}`, `व्यक्ति ${index + 1}`)
  const kinds: Record<PlaceKind, string> = {
    signature: L('Signature', 'हस्ताक्षर'),
    name: L('Name', 'नाम'),
    date: L('Date', 'तारीख़'),
  }

  const add = (kind: PlaceKind) => {
    const place = newPlace(crypto.randomUUID(), kind, person, page, size, draft.places)
    change({ places: [...draft.places, place] })
    setSelected(place.id)
    setAdded(place.id)
  }
  const replace = (place: Place) =>
    change({ places: draft.places.map((item) => (item.id === place.id ? place : item)) })
  const remove = (id: string) => {
    takeOut(
      draft.places,
      (edit) => setDraft((now) => ({ ...now, places: edit(now.places) })),
      draft.places.filter((item) => item.id !== id),
      { label: L('Removed the box', 'बॉक्स हटाया गया'), restore: () => setSelected(id) },
    )
    setSelected(null)
    // Whatever had the focus is gone now, and the keyboard would start again at the top of the page.
    adders.current?.querySelector('button')?.focus({ preventScroll: true })
  }

  const problems: Record<DraftProblem, (index: number) => string> = {
    'no-people': () => L('Add somebody who should sign.', 'किसी हस्ताक्षर करने वाले को जोड़ें।'),
    'no-name': (index) => L(`Write the name of person ${index + 1}.`, `व्यक्ति ${index + 1} का नाम लिखें।`),
    'same-name': (index) =>
      L(
        `Two people are called ${nameOf(index)}. Add a second name, so that each knows which one to choose.`,
        `दो लोगों का नाम ${nameOf(index)} है। पूरा नाम लिखें, ताकि हर कोई अपना नाम पहचान सके।`,
      ),
    'no-signature': (index) =>
      L(`Add a signature box for ${nameOf(index)}.`, `${nameOf(index)} के लिए हस्ताक्षर का बॉक्स जोड़ें।`),
  }

  /** Null when something is missing, which is then said on the page. */
  const build = async (): Promise<File | null> => {
    const missing = draftProblem(draft)
    if (missing) {
      setError(problems[missing.problem](missing.person))
      return null
    }
    if (made?.draft === draft) return made.file
    setBusy(true)
    setError(null)
    try {
      const out = await makeRequest(bytes, draft)
      const name = `${stem(file.name)}-please-sign.pdf`
      const next = new File([out as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' })
      setMade({ draft, file: next, saved: false })
      return next
    } catch (err) {
      setError(troubleText(err, L))
      return null
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    const next = await build()
    if (next && (await downloadNamed(next, next.name))) setMade({ draft, file: next, saved: true })
  }

  const chosen = draft.places.find((place) => place.id === selected)
  const here = draft.places.filter((place) => place.page === page)

  return (
    <div className="sr-ask">
      <div className="stack">
        <section className="panel">
          <h2>{L('1. Who should sign?', '1. किसे हस्ताक्षर करने हैं?')}</h2>
          <ul className="sr-people">
            {draft.people.map((name, index) => (
              <li key={index} style={colourOf(index)}>
                <label className="field">
                  <span>
                    <i className="sr-dot" aria-hidden="true" />
                    {L(`Person ${index + 1}`, `व्यक्ति ${index + 1}`)}
                  </span>
                  <input
                    className="text-input"
                    value={name}
                    maxLength={LONGEST_NAME}
                    autoComplete="off"
                    placeholder={L('Full name', 'पूरा नाम')}
                    onFocus={() => setPerson(index)}
                    onChange={(event) =>
                      change({ people: draft.people.map((item, i) => (i === index ? event.target.value : item)) })
                    }
                  />
                </label>
                {draft.people.length > 1 ? (
                  <button
                    type="button"
                    className="btn-ghost sr-remove"
                    aria-label={L(`Remove ${nameOf(index)}`, `${nameOf(index)} को हटाएँ`)}
                    onClick={() => {
                      takeOut(draft, setDraft, { ...draft, ...withoutPerson(draft, index) }, { name: nameOf(index) })
                      setPerson(0)
                    }}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {draft.people.length < MOST_PEOPLE ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                change({ people: [...draft.people, ''] })
                setPerson(draft.people.length)
              }}
            >
              <Plus size={16} aria-hidden="true" />
              {L('Add a person', 'एक और व्यक्ति')}
            </button>
          ) : null}
        </section>

        <section className="panel">
          <h2>{L('2. Where should they sign?', '2. कहाँ हस्ताक्षर करने हैं?')}</h2>
          {draft.people.length > 1 ? (
            <label className="field">
              <span>{L('Boxes for', 'किसके बॉक्स')}</span>
              <select className="text-input" value={person} onChange={(event) => setPerson(Number(event.target.value))}>
                {draft.people.map((_, index) => (
                  <option key={index} value={index}>
                    {nameOf(index)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <p className="hint">
            {L(
              'Turn to the right page, add a box, and drag it into place.',
              'सही पेज पर जाएँ, बॉक्स जोड़ें और खींचकर जगह पर रखें।',
            )}
          </p>
          <div className="row" ref={adders}>
            {(['signature', 'name', 'date'] as const).map((kind) => {
              const Icon = { signature: PenLine, name: UserRound, date: CalendarDays }[kind]
              return (
                <button
                  key={kind}
                  type="button"
                  className="btn"
                  disabled={draft.places.length >= MOST_PLACES}
                  onClick={() => add(kind)}
                >
                  <Icon size={16} aria-hidden="true" />
                  {kinds[kind]}
                </button>
              )
            })}
          </div>
          {chosen ? (
            <p>
              <button type="button" className="btn-ghost" onClick={() => remove(chosen.id)}>
                <Trash2 size={16} aria-hidden="true" />
                {L(
                  `Remove this box (${kinds[chosen.kind]}, ${nameOf(chosen.person)})`,
                  `यह बॉक्स हटाएँ (${kinds[chosen.kind]}, ${nameOf(chosen.person)})`,
                )}
              </button>
            </p>
          ) : null}
        </section>

        <section className="panel sr-after">
          <h2>{L('3. Anything to say?', '3. कुछ कहना है?')}</h2>
          <label className="field">
            <span>{L('Your name (if you like)', 'आपका नाम (चाहें तो)')}</span>
            <input
              className="text-input"
              value={draft.from}
              maxLength={LONGEST_NAME}
              autoComplete="off"
              onChange={(event) => change({ from: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{L('Message (if you like)', 'संदेश (चाहें तो)')}</span>
            <textarea
              className="text-input"
              rows={3}
              value={draft.message}
              maxLength={LONGEST_MESSAGE}
              onChange={(event) => change({ message: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{L('Language of the record page', 'रिकॉर्ड पेज की भाषा')}</span>
            <select
              className="text-input"
              value={draft.language}
              onChange={(event) => change({ language: event.target.value as Language })}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
            </select>
          </label>
          <ErrorText>{error}</ErrorText>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
              <Download size={16} aria-hidden="true" />
              {L('Save the request', 'अनुरोध सहेजें')}
            </button>
            <ShareButton
              files={[made?.file ?? file]}
              prepare={async () => {
                const next = await build()
                return next && [next]
              }}
            />
          </div>
          <StatusText busy={busy && L('Making the file…', 'फ़ाइल बन रही है…')}>
            {made?.saved && made.draft === draft
              ? draft.people.length > 1
                ? L(
                    'Saved. Send the file to the first person. Each one signs and passes it on, and the last one sends it back to you.',
                    'सहेज लिया। फ़ाइल पहले व्यक्ति को भेजें। हर व्यक्ति हस्ताक्षर करके आगे भेजता है, और आख़िरी व्यक्ति आपको लौटा देता है।',
                  )
                : L(
                    'Saved. Send the file by email or chat. The last page tells them how to sign.',
                    'सहेज लिया। फ़ाइल ईमेल या चैट से भेजें। हस्ताक्षर कैसे करने हैं, यह आख़िरी पेज पर लिखा है।',
                  )
              : null}
          </StatusText>
        </section>
      </div>

      <PageStage
        doc={doc}
        page={page}
        onPage={(next) => {
          setPage(next)
          setSelected(null)
        }}
        onSize={setSize}
      >
        {here.map((place) => (
          <PlaceBox
            key={place.id}
            place={place}
            size={size}
            label={`${kinds[place.kind]}: ${nameOf(place.person)}`}
            hint={L(
              'Arrow keys move it, Shift and arrow keys change its size, Delete removes it.',
              'तीर वाली कुंजियाँ इसे खिसकाती हैं, Shift के साथ आकार बदलती हैं, Delete हटाती है।',
            )}
            selected={selected === place.id}
            onSelect={() => setSelected(place.id)}
            onChange={replace}
            onRemove={() => remove(place.id)}
          />
        ))}
      </PageStage>
    </div>
  )
}
