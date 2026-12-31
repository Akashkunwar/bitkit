import { useCallback, useEffect, useRef, useState } from 'react'
import { getPref, updatePref } from '../../lib/db'
import { dropDraft, readDraft, writeDraft } from '../../lib/drafts'
import type { FormValues } from '../../lib/formValues'
import type { FormFieldView } from '../../lib/pdfFormField'

/** Half-filled forms kept on this device, only when somebody asked for it. */
export const PROGRESS_KEY = 'form-progress'
export type KeptForm = { id: string; name: string; at: number; values: FormValues }

const MOST = 20
const DAYS = 90 * 86_400_000

export async function formId(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The kept forms with this one in front, or without it when nothing is filled in. Old ones go. */
export function keepAnswers(
  list: KeptForm[],
  form: { id: string; name: string },
  values: FormValues,
  now: number,
): KeptForm[] {
  const others = list.filter((item) => item.id !== form.id && now - item.at < DAYS)
  if (!Object.keys(values).length) return others
  // Only these: the open form also holds a live PDF, which a browser cannot store.
  return [{ id: form.id, name: form.name, at: now, values }, ...others].slice(0, MOST)
}

const draftKey = (id: string) => `forms:${id}`

/**
 * What was typed in a form, kept by the form itself, so that opening the same
 * file again can put it back. Until the tab closes it is always kept. For
 * longer only with `keep`. Passwords are never part of it.
 */
export function useFormProgress(
  form: { id: string; name: string } | null,
  fields: FormFieldView[],
  values: FormValues,
  keep: boolean,
) {
  const [offer, setOffer] = useState<FormValues | null>(null)
  const [failed, setFailed] = useState(false)
  const ready = useRef<string | null>(null)
  const id = form?.id ?? null

  useEffect(() => {
    ready.current = null
    setOffer(null)
    if (!id) return undefined
    let live = true
    void (async () => {
      const list = await getPref<KeptForm[]>(PROGRESS_KEY, []).catch(() => [])
      if (!live) return
      const known = new Map(fields.filter(({ secret }) => !secret).map((field) => [field.name, field.value]))
      const saved = (readDraft(draftKey(id)) as FormValues | undefined) ?? list.find((item) => item.id === id)?.values
      const usable = Object.entries(saved ?? {}).filter(
        ([name, value]) => typeof value === 'string' && known.has(name) && known.get(name) !== value,
      )
      if (usable.length) setOffer(Object.fromEntries(usable))
      ready.current = id
    })()
    return () => {
      live = false
    }
    // The fields arrive together with the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    // While older answers wait for a yes, the empty form must not replace them.
    if (!form || ready.current !== form.id || offer) return undefined
    const changed = Object.fromEntries(
      fields.flatMap(({ name, value, secret }) =>
        secret || values[name] === undefined || values[name] === value ? [] : [[name, values[name]]],
      ),
    )
    const timer = window.setTimeout(() => {
      const any = Object.keys(changed).length > 0
      if (any) writeDraft(draftKey(form.id), JSON.stringify(changed))
      else dropDraft(draftKey(form.id))
      if (!keep) return
      updatePref<KeptForm[]>(PROGRESS_KEY, [], (list) => keepAnswers(list, form, changed, Date.now())).then(
        () => setFailed(false),
        () => setFailed(true),
      )
    }, 400)
    return () => window.clearTimeout(timer)
  }, [form, fields, values, keep, offer])

  const forget = useCallback(async () => {
    if (id) dropDraft(draftKey(id))
    setOffer(null)
    await updatePref<KeptForm[]>(PROGRESS_KEY, [], (list) => list.filter((item) => item.id !== id)).catch(
      () => undefined,
    )
  }, [id])

  return { offer, take: () => setOffer(null), forget, failed }
}
