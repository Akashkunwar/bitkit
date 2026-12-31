import { useState } from 'react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { openMarkPicture, type OpenedMark } from '../../lib/markPicture'
import { MARK_PLACES, type MarkFace, type MarkPlace } from '../../lib/stamp'
import { PLACE_WORDS, type MarkBase, type MarkLook } from './marks'

type Props = {
  mark: MarkBase
  setMark: (mark: MarkBase) => void
  look: MarkLook
  setLook: (look: MarkLook) => void
  picture: OpenedMark | null
  setPicture: (picture: OpenedMark | null) => void
}

/** What the watermark says or shows, how it looks and where it stands. */
export function MarkPanel({ mark, setMark, look, setLook, picture, setPicture }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [error, setError] = useState<string | null>(null)

  const take = async ([file]: File[]) => {
    if (!file) return
    setError(null)
    try {
      setPicture(await openMarkPicture(file))
    } catch {
      setError(
        L(
          `“${file.name}” could not be opened as a picture. Try a PNG or JPG.`,
          `“${file.name}” तस्वीर की तरह नहीं खुल सकी। PNG या JPG लें।`,
        ),
      )
    }
  }

  return (
    <>
      <Segmented
        label={L('Kind', 'किस तरह का')}
        value={look.kind}
        onChange={(kind) => setLook({ ...look, kind })}
        options={[
          { value: 'text', label: L('Text', 'टेक्स्ट') },
          { value: 'picture', label: L('Picture or logo', 'तस्वीर या लोगो') },
        ]}
      />
      {look.kind === 'text' ? (
        <>
          <div className="grid-2">
            <label className="field">
              <span>{L('Text', 'टेक्स्ट')}</span>
              <input
                value={mark.text}
                onChange={(e) => setMark({ ...mark, text: e.target.value })}
                placeholder="DRAFT"
              />
            </label>
            <label className="field">
              <span>{L('Letters', 'अक्षर')}</span>
              <select value={look.face} onChange={(e) => setLook({ ...look, face: e.target.value as MarkFace })}>
                <option value="sans">{L('Plain (Helvetica)', 'सादे (Helvetica)')}</option>
                <option value="serif">{L('Book (Times)', 'किताब जैसे (Times)')}</option>
                <option value="mono">{L('Typewriter (Courier)', 'टाइपराइटर जैसे (Courier)')}</option>
              </select>
            </label>
          </div>
          <NumberSlider
            label={L('Size', 'आकार')}
            suffix="pt"
            min={8}
            max={200}
            typedMax={1000}
            value={mark.size}
            onChange={(size) => setMark({ ...mark, size })}
          />
          <div className="row stp-inline">
            <label className="row">
              <input
                type="color"
                aria-label={L('Watermark colour', 'वॉटरमार्क का रंग')}
                value={mark.color}
                onChange={(e) => setMark({ ...mark, color: e.target.value })}
              />
              {L('Colour', 'रंग')}
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={look.bold}
                onChange={(e) => setLook({ ...look, bold: e.target.checked })}
              />
              {L('Bold', 'मोटे अक्षर')}
            </label>
          </div>
        </>
      ) : (
        <>
          {picture ? (
            <p className="stp-picture">
              <span className="stp-picture-name">{picture.name}</span>
              <span className="muted">
                {picture.width} × {picture.height}
              </span>
              <button type="button" className="btn btn-sm" onClick={() => setPicture(null)}>
                {L('Take away', 'हटाएँ')}
              </button>
            </p>
          ) : (
            <DropZone
              compact
              camera={false}
              accept="image/*,.svg,.heic,.heif,.avif"
              label={L('Add your logo or picture.', 'अपना लोगो या तस्वीर डालें।')}
              buttonLabel={L('Choose picture', 'तस्वीर चुनें')}
              onFiles={(files) => void take(files)}
            />
          )}
          {error ? <ErrorText>{error}</ErrorText> : null}
          <NumberSlider
            label={L('Width, part of the page', 'चौड़ाई, पेज का हिस्सा')}
            suffix="%"
            min={3}
            max={100}
            value={look.width}
            onChange={(width) => setLook({ ...look, width })}
          />
          <label className="row stp-check">
            <input
              type="checkbox"
              checked={look.clearWhite}
              onChange={(e) => setLook({ ...look, clearWhite: e.target.checked })}
            />
            {L('Let the page show through the white parts', 'तस्वीर के सफ़ेद हिस्से से पेज दिखने दें')}
          </label>
        </>
      )}
      <div className="grid-2">
        <NumberSlider
          label={L('Angle', 'कोण')}
          suffix="°"
          min={-90}
          max={90}
          typedMax={180}
          value={mark.angle}
          onChange={(angle) => setMark({ ...mark, angle })}
        />
        <NumberSlider
          label={L('Strength', 'गहराई')}
          suffix="%"
          min={2}
          max={100}
          value={Math.round(mark.opacity * 100)}
          onChange={(value) => setMark({ ...mark, opacity: value / 100 })}
        />
      </div>
      <label className="row stp-check">
        <input type="checkbox" checked={mark.tile} onChange={(e) => setMark({ ...mark, tile: e.target.checked })} />
        {L('Repeat across the whole page', 'पूरे पेज पर दोहराएँ')}
      </label>
      {mark.tile ? null : (
        <fieldset className="stp-places">
          <legend>{L('Position', 'जगह')}</legend>
          <div className="stp-places-grid">
            {MARK_PLACES.map((place: MarkPlace) => (
              <label key={place} title={PLACE_WORDS[place][language === 'hi' ? 1 : 0]}>
                <input
                  type="radio"
                  name="stamp-place"
                  className="visually-hidden"
                  checked={look.place === place}
                  onChange={() => setLook({ ...look, place })}
                />
                <span className="visually-hidden">{PLACE_WORDS[place][language === 'hi' ? 1 : 0]}</span>
                <i aria-hidden="true" />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="row stp-check">
        <input type="checkbox" checked={look.behind} onChange={(e) => setLook({ ...look, behind: e.target.checked })} />
        {L('Put it behind the page’s own text', 'इसे पेज के टेक्स्ट के पीछे रखें')}
      </label>
      {look.behind ? (
        <p className="hint">
          {L(
            'On a scan, or a page with its own background, a mark behind it cannot be seen. Check the preview.',
            'स्कैन या अपनी पृष्ठभूमि वाले पेज पर पीछे रखा निशान नहीं दिखता। झलक देख लें।',
          )}
        </p>
      ) : null}
      <p className="hint">
        {L(
          'A watermark is a visible mark, not a lock. Anyone with a PDF editor can take it off again.',
          'वॉटरमार्क दिखने वाला निशान है, ताला नहीं। PDF एडिटर वाला कोई भी इसे हटा सकता है।',
        )}
      </p>
    </>
  )
}
