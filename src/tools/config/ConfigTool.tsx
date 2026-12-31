import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { triggerDownload } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { convertConfig, CONFIG_FORMATS, detectFormat, type ConfigFormat } from '../../lib/config'
import { useDraft } from '../../lib/drafts'
import { useQueryMode } from '../../lib/useQueryMode'
import { useShareLink } from '../../lib/shareLink'

const SAMPLE = `{
  "name": "kit",
  "private": true,
  "server": { "port": 5173, "host": "localhost" },
  "tools": ["json", "diff", "qr"]
}`

const FORMATS = CONFIG_FORMATS.map((format) => format.value)

export default function ConfigTool() {
  const { language } = useI18n()
  const [input, setInput] = useState(SAMPLE)
  useDraft('config', input, setInput)
  const [from, setFrom] = useQueryMode<ConfigFormat>(FORMATS, 'json', 'from')
  const [to, setTo] = useQueryMode<ConfigFormat>(FORMATS, 'yaml', 'to')
  const [indent, setIndent] = useState(2)
  useShareLink({ input: [input, setInput], indent: [indent, setIndent, [2, 4]] })
  const { copied, copy } = useCopied()

  const adopt = (text: string, filename?: string) => {
    setInput(text)
    const detected = detectFormat(text, filename)
    setFrom(detected)
    if (detected === to) setTo(detected === 'json' ? 'yaml' : 'json')
  }

  useHandoff((payload) => {
    if (payload.files?.[0]) {
      const file = payload.files[0]
      void file.text().then((text) => adopt(text, file.name))
    } else if (payload.text) adopt(payload.text)
  })

  const result = useMemo(() => convertConfig(input, from, to, indent), [input, from, to, indent])
  const ext = CONFIG_FORMATS.find((f) => f.value === to)?.ext ?? 'txt'

  return (
    <ToolLayout
      title="JSON · YAML · TOML"
      lede="Convert between JSON, YAML and TOML. The format is found for you, and mistakes are pointed out."
    >
      <DropZone
        sample="json"
        compact
        accept=".json,.yaml,.yml,.toml,application/json,text/yaml"
        label="Drop a .json, .yaml, or .toml file."
        hint="Or paste into the input below. The format is detected from the file."
        onFiles={(files) => {
          const file = files[0]
          if (file) void file.text().then((text) => adopt(text, file.name))
        }}
      />

      <section className="panel">
        <div className="cfg-toolbar">
          <Segmented label="From" value={from} options={CONFIG_FORMATS} onChange={setFrom} />
          <button
            type="button"
            className="btn cfg-swap"
            title="Use the output as the new input and swap the formats"
            onClick={() => {
              // Swapping is only meaningful when the current output is valid.
              if (result.error) return
              setInput(result.output)
              setFrom(to)
              setTo(from)
            }}
            disabled={Boolean(result.error)}
          >
            Swap ⇄
          </button>
          <Segmented label="To" value={to} options={CONFIG_FORMATS} onChange={setTo} />
          <label className="field cfg-indent">
            <span>Indent</span>
            <select className="text-input" value={indent} onChange={(e) => setIndent(Number(e.target.value))}>
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          </label>
        </div>

        <div className="diff-panes">
          <label className="field">
            <span>Input · {CONFIG_FORMATS.find((f) => f.value === from)?.label}</span>
            <textarea
              className="code-area editor cfg-pane"
              rows={16}
              spellCheck={false}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Output · {CONFIG_FORMATS.find((f) => f.value === to)?.label}</span>
            <textarea
              className="code-area editor cfg-pane"
              rows={16}
              spellCheck={false}
              readOnly
              value={result.output}
            />
          </label>
        </div>

        <div className="cfg-foot">
          {result.error ? (
            <ErrorText>{language === 'hi' ? (result.errorHi ?? result.error) : result.error}</ErrorText>
          ) : (
            <p className="status-ok">{input.trim() ? 'Converted.' : 'Paste some text or add a file to convert.'}</p>
          )}
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!result.output}
              onClick={() => void copy(result.output, 'out')}
            >
              {copied === 'out' ? 'Copied ✓' : 'Copy output'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!result.output}
              onClick={() => triggerDownload(new Blob([result.output], { type: 'text/plain' }), `config.${ext}`)}
            >
              Download .{ext}
            </button>
          </div>
        </div>

        <SendTo from="config" share={!!result.output} text={result.output || input} />
      </section>
    </ToolLayout>
  )
}
