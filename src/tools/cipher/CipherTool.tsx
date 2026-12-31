import { useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { desDecrypt, desEncrypt } from '../../lib/des'
import { ripemd160Hex } from '../../lib/ripemd'
import { useQueryMode } from '../../lib/useQueryMode'
import { useShareLink } from '../../lib/shareLink'

const MODE_IDS = ['encrypt', 'decrypt', 'ripemd'] as const
type Mode = (typeof MODE_IDS)[number]

export default function CipherTool() {
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'encrypt')
  const [text, setText] = useState('hello')
  useShareLink({ text: [text, setText] })
  const [password, setPassword] = useState('')
  const [output, setOutput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { copied, copy } = useCopied()

  const run = () => {
    try {
      setError(null)
      if (mode === 'ripemd') setOutput(ripemd160Hex(text))
      else if (mode === 'encrypt') setOutput(desEncrypt(text, password))
      else setOutput(desDecrypt(text, password))
    } catch (err) {
      setOutput('')
      setError(err instanceof Error ? err.message : 'That did not work.')
    }
  }

  return (
    <ToolLayout
      title="DES and RIPEMD"
      lede="DES takes a password of at most 8 bytes and is not modern encryption. RIPEMD-160 is a hash, not a way to reverse one."
    >
      <div className="split dev-split">
        <section className="panel">
          <div className="dev-seg">
            <Segmented
              label="Mode"
              value={mode}
              options={[
                { value: 'encrypt', label: 'DES encrypt' },
                { value: 'decrypt', label: 'DES decrypt' },
                { value: 'ripemd', label: 'RIPEMD-160' },
              ]}
              onChange={(next) => {
                setMode(next)
                setOutput('')
                setError(null)
              }}
            />
          </div>
          <label className="field">
            <span>{mode === 'decrypt' ? 'Message (Base64)' : 'Text'}</span>
            <textarea
              className="code-area"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              spellCheck={false}
            />
          </label>
          {mode !== 'ripemd' ? (
            <label className="field">
              <span>Password</span>
              <input
                className="text-input"
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') run()
                }}
              />
            </label>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={run}>
            {mode === 'ripemd' ? 'Hash' : mode === 'encrypt' ? 'Encrypt' : 'Decrypt'}
          </button>
          {error ? <ErrorText>{error}</ErrorText> : null}
        </section>
        <aside className="panel">
          <label className="field">
            <span>{mode === 'ripemd' ? 'RIPEMD-160 digest' : mode === 'encrypt' ? 'Encrypted' : 'Decrypted'}</span>
            <textarea className="code-area" rows={8} readOnly value={output} placeholder="The result shows here." />
          </label>
          {output ? (
            <button type="button" className="btn" onClick={() => void copy(output, 'out')}>
              {copied === 'out' ? 'Copied ✓' : 'Copy'}
            </button>
          ) : null}
        </aside>
      </div>
    </ToolLayout>
  )
}
