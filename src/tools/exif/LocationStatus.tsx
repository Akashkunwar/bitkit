import type { MetadataResult } from '../../lib/exif'
import { formatBytes } from '../../lib/format'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import type { NoteKey } from '../../lib/photoNotes'
import type { Say } from './stripText'
import { actionNames, groupName, NOTE_NAMES, originName, tagName, tagValue } from './tagNames'

/** Says whether a photo gives away where it was taken, and admits it when BitKit cannot tell. */
export function LocationStatus({ meta, L }: { meta: MetadataResult; L: Say }) {
  const count = meta.tagCount
  let tone = 'status-ok'
  let text = L('No GPS location found.', 'कोई GPS लोकेशन नहीं मिली।')
  if (meta.gps) {
    const at = `${meta.gps.lat.toFixed(5)}, ${meta.gps.lon.toFixed(5)}`
    tone = 'status-bad'
    text = L(`This file holds a location: ${at}`, `इस फ़ाइल में लोकेशन है: ${at}`)
  } else if (!meta.readable) {
    tone = 'status-bad'
    text = L(
      `BitKit cannot read tags in this format (${meta.format}), so it cannot tell whether a location is inside.`,
      `BitKit इस फ़ॉर्मैट (${meta.format}) के टैग नहीं पढ़ सकता, इसलिए यह नहीं बता सकता कि अंदर लोकेशन है या नहीं।`,
    )
  } else if (meta.extraBytes) {
    tone = 'status-bad'
    text = L(
      'BitKit cannot rule out a location, because there is more in this file than the picture.',
      'लोकेशन न होने की पुष्टि नहीं हो सकती, क्योंकि इस फ़ाइल में तस्वीर के अलावा भी कुछ है।',
    )
  } else if (meta.gpsState === 'unknown') {
    tone = 'status-bad'
    text = L(
      'Some tags are damaged or stored in a way BitKit cannot read, so a location may be inside.',
      'कुछ टैग खराब हैं या ऐसे रखे गए हैं कि BitKit पढ़ नहीं सकता, इसलिए अंदर लोकेशन हो सकती है।',
    )
  }
  return (
    <div role="status">
      <p className={tone}>{text}</p>
      {meta.extraBytes ? (
        <p className="hint">
          {L(
            `${formatBytes(meta.extraBytes)} sits after the picture, such as a motion clip or a second photo. The clean copy leaves it out.`,
            `तस्वीर के बाद ${formatBytes(meta.extraBytes)} और डेटा है, जैसे मोशन क्लिप या दूसरी फ़ोटो। साफ़ कॉपी में यह नहीं रहेगा।`,
          )}
        </p>
      ) : null}
      {/* "No tags" next to "a location may be inside" would read as an all-clear. */}
      {count || (meta.readable && meta.gpsState === 'none') ? (
        <p className="hint">
          {count
            ? L(`${count} ${count === 1 ? 'tag' : 'tags'} inside`, `अंदर ${count} टैग`)
            : L('No tags inside', 'अंदर कोई टैग नहीं')}
        </p>
      ) : null}
    </div>
  )
}

/** A preview that says so when the picture cannot be opened. HEIC photos are decoded first. */
export function PhotoPreview({ file, L }: { file: File; L: Say }) {
  const { url, failed } = usePreviewUrl(file)
  if (failed) {
    return (
      <p className="muted">
        {L(
          'This picture cannot be shown here. Its tags are still read from the file.',
          'यह तस्वीर यहाँ नहीं दिख सकती। इसके टैग फिर भी फ़ाइल से पढ़े जाते हैं।',
        )}
      </p>
    )
  }
  return (
    <div className="preview-frame tag-preview">
      {url ? <img src={url} alt={file.name} /> : <span className="spinner" />}
    </div>
  )
}

/** Who, what and whether AI was used, from every place a file can say so. */
export function NotesPart({ meta: { notes, ai }, L }: { meta: MetadataResult; L: Say }) {
  const rows = (Object.keys(NOTE_NAMES) as Exclude<NoteKey, 'origin'>[]).filter((key) => notes[key])
  if (!rows.length && !notes.origin) return null
  return (
    <section>
      <h2>{L('Words in the photo', 'फ़ोटो में लिखी बातें')}</h2>
      {ai ? (
        <p className="status-bad">
          {ai === 'all'
            ? L('The file says it was made with AI.', 'फ़ाइल कहती है कि यह AI से बनी है।')
            : L('The file says part of it was made with AI.', 'फ़ाइल कहती है कि इसका कुछ हिस्सा AI से बना है।')}
        </p>
      ) : null}
      <dl className="tag-pairs">
        {notes.origin && !ai ? (
          <>
            <dt>{L('How it was made', 'कैसे बनी')}</dt>
            <dd>{originName(notes.origin, L)}</dd>
          </>
        ) : null}
        {rows.map((key) => (
          <div key={key} style={{ display: 'contents' }}>
            <dt>{L(...NOTE_NAMES[key])}</dt>
            <dd>{notes[key]!.length > 600 ? `${notes[key]!.slice(0, 600)}…` : notes[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** The signed history, told as what it is: a claim that nobody here has checked. */
export function CredentialsPart({ meta: { credentials }, L }: { meta: MetadataResult; L: Say }) {
  if (!credentials) return null
  const { program, signer, author, title, actions, origins } = credentials
  const rows: [string, string | undefined][] = [
    [L('Program', 'प्रोग्राम'), program],
    [L('Signed by', 'किसने साइन किया'), signer],
    [L('Made by', 'बनाने वाला'), author],
    [L('Title', 'शीर्षक'), title],
    [L('What was done', 'क्या किया गया'), actionNames(actions, L).join(', ')],
    [L('How it was made', 'कैसे बनी'), origins.map((origin) => originName(origin, L)).join(', ')],
  ]
  return (
    <section>
      <h2>{L('Content Credentials', 'Content Credentials')}</h2>
      <dl className="tag-pairs">
        {rows
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name} style={{ display: 'contents' }}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      <p className="hint">
        {L(
          'This is what the file says about itself. BitKit has not checked the signature.',
          'यह वह है जो फ़ाइल अपने बारे में कहती है। BitKit ने साइन की जाँच नहीं की है।',
        )}
      </p>
    </section>
  )
}

/** Every tag, folded away where the location is what matters. */
export function TagList({ meta, open, L }: { meta: MetadataResult; open: boolean; L: Say }) {
  const groups = [...new Set(meta.tags.map((tag) => tag.group))]
  return (
    <details className="tag-more" open={open}>
      <summary>{L(`Everything found (${meta.format})`, `जो कुछ मिला (${meta.format})`)}</summary>
      {groups.map((group) => (
        <section key={group}>
          <h3>{groupName(group, L)}</h3>
          <dl className="tag-pairs">
            {meta.tags
              .filter((tag) => tag.group === group)
              .map((tag, index) => (
                <div key={`${tag.label}-${index}`} style={{ display: 'contents' }}>
                  <dt>{tagName(tag.label, L)}</dt>
                  <dd>{tagValue(tag, L)}</dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </details>
  )
}
