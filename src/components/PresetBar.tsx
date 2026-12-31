import { useState } from 'react'
import { announce } from '../lib/announce'
import { MAX_PRESETS, plainSettings, useNamedPresets, type PresetValue } from '../lib/namedPresets'
import { applyShare, type AnyField, type ShareField, type ShareValue } from '../lib/shareLink'
import { useI18n } from '../lib/i18n'
import { useUndo } from '../lib/undo'
import { ErrorText } from './ErrorText'
import './presetBar.css'

type Props<T> = {
  toolId: string
  /** A name someone would give the settings of this tool, in the visitor's language. Shown as the hint in the box. */
  example: string
  /** What is left out, where that is not plain to see. */
  note?: string
  /**
   * The settings to keep, written the way useShareLink takes them. Leave out
   * anything typed in private: a password, a message, a file name.
   */
  fields?: { [K in keyof T]: ShareField<T[K]> }
  /** For a tool that applies its settings in one go. */
  snapshot?: Record<string, unknown>
  onApply?: (value: PresetValue) => void
  /** What the box is called, instead of "Saved settings". */
  title?: string
  /** Runs just before a saved set replaces the settings, so a tool can offer Undo. */
  onUse?: (name: string) => void
}

/** Named option sets for a tool, folded away until wanted. File contents are never stored. */
export function PresetBar<T extends Record<string, ShareValue>>({
  toolId,
  example,
  note,
  fields,
  snapshot,
  onApply,
  title,
  onUse,
}: Props<T>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const undo = useUndo()
  const { presets, save, remove } = useNamedPresets(toolId)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const kept = fields as unknown as Record<string, AnyField> | undefined

  const current = (): PresetValue =>
    kept
      ? Object.fromEntries(Object.entries(kept).map(([key, [value]]) => [key, value]))
      : plainSettings(snapshot ?? {})

  const store = async () => {
    const wanted = name.trim()
    if (!wanted) return setError(L('Give it a name first.', 'पहले एक नाम दें।'))
    if (presets.length >= MAX_PRESETS && !presets.some((preset) => preset.name === wanted)) {
      return setError(
        L(
          `You can keep ${MAX_PRESETS}. Delete one to make room.`,
          `${MAX_PRESETS} तक रख सकते हैं। जगह के लिए एक हटाएँ।`,
        ),
      )
    }
    try {
      await save(wanted, current())
      setName('')
      setError(null)
      announce(L(`Saved ${wanted}`, `${wanted} सहेजा गया`))
    } catch {
      setError(L('Could not save it in this browser.', 'यह इस ब्राउज़र में सहेजा नहीं जा सका।'))
    }
  }

  const apply = (preset: { name: string; value: PresetValue }) => {
    onUse?.(preset.name)
    if (kept) applyShare(preset.value, kept)
    else onApply?.(preset.value)
    announce(L(`Using ${preset.name}`, `${preset.name} लागू हुआ`))
  }

  return (
    <details className="preset-box no-print">
      <summary>
        {title ?? L('Saved settings', 'सहेजी गई सेटिंग')}
        {presets.length ? ` (${presets.length})` : ''}
      </summary>
      {presets.length ? (
        <ul className="preset-list">
          {presets.map((preset) => (
            <li key={preset.id} className="preset-chip">
              <button type="button" className="btn-ghost" onClick={() => apply(preset)}>
                {preset.name}
              </button>
              <button
                type="button"
                className="btn-ghost"
                aria-label={L(`Delete ${preset.name}`, `${preset.name} हटाएँ`)}
                onClick={() => {
                  void remove(preset.id)
                  undo.push({
                    label: L(`Deleted ${preset.name}`, `${preset.name} हटाया गया`),
                    undo: () => save(preset.name, preset.value),
                  })
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="preset-new"
        onSubmit={(event) => {
          event.preventDefault()
          void store()
        }}
      >
        <label className="field">
          <span>{L('Save the settings above as', 'ऊपर की सेटिंग इस नाम से सहेजें')}</span>
          <input
            className="text-input"
            value={name}
            maxLength={40}
            placeholder={example}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button type="submit" className="btn">
          {L('Save', 'सहेजें')}
        </button>
      </form>
      <ErrorText>{error}</ErrorText>
      <p className="hint">
        {note ? `${note} ` : ''}
        {L('They stay in this browser.', 'ये इसी ब्राउज़र में रहती हैं।')}
      </p>
    </details>
  )
}
