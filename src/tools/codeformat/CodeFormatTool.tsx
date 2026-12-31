import { useState } from 'react'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { codeLangOf, type CodeLang } from '../../lib/code/types'
import { downloadNamed } from '../../lib/download'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { CodeFormatPanel } from './CodeFormatPanel'

const LANG_IDS: readonly CodeLang[] = ['sql', 'css', 'html', 'js']

/** Lays out SQL, CSS, HTML and JavaScript, or makes them as short as they can be. */
export default function CodeFormatTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [lang, setLang] = useQueryMode<CodeLang>(LANG_IDS, 'sql', 'lang')
  const [input, setInput] = useState('')
  useDraft('codeformat', input, setInput)
  useShareLink({ input: [input, setInput] })
  const [result, setResult] = useState<{ text: string; fileName: string } | null>(null)
  const { copied, copy } = useCopied()

  const open = async (file: File) => {
    setInput(await file.text())
    const found = codeLangOf(file.name)
    if (found) setLang(found)
  }
  useHandoff((payload) => {
    if (payload.files?.[0]) void open(payload.files[0])
    else if (payload.text) setInput(payload.text)
  })

  return (
    <ToolLayout title="Code formatter" lede="Tidy SQL, CSS, HTML and JavaScript, or make them as small as they can be.">
      <div className="split dev-split">
        <section className="panel">
          <DropZone
            accept=".sql,.css,.scss,.less,.html,.htm,.js,.mjs,.cjs,.jsx,.ts,.tsx,text/plain"
            label={L('Drop a code file, or paste below.', 'कोड की फ़ाइल यहाँ डालें, या नीचे पेस्ट करें।')}
            onFiles={(files) => {
              if (files[0]) void open(files[0])
            }}
          />
          <label className="field" style={{ marginTop: '1rem' }}>
            <span>{L('Your code', 'आपका कोड')}</span>
            <textarea
              className="code-area editor tt-editor"
              rows={14}
              value={input}
              spellCheck={false}
              autoCapitalize="none"
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
        </section>
        <section className="panel">
          <CodeFormatPanel input={input} lang={lang} onLang={setLang} onResult={setResult} />
          {result?.text ? (
            <>
              <label className="field">
                <span>{L('Result', 'नतीजा')}</span>
                <textarea className="code-area" rows={14} readOnly value={result.text} />
              </label>
              <div className="row">
                <button type="button" className="btn btn-primary" onClick={() => void copy(result.text)}>
                  {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void downloadNamed(new Blob([result.text], { type: 'text/plain' }), result.fileName)}
                >
                  {L('Download', 'डाउनलोड करें')}
                </button>
              </div>
            </>
          ) : null}
        </section>
      </div>
      <SendTo from="codeformat" text={result?.text} />
    </ToolLayout>
  )
}
