import { useEffect, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { announce } from '../../lib/announce'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { downloadNamed } from '../../lib/download'
import {
  generateKeyPair,
  opensshPrivateKey,
  sshFileBase,
  sshFingerprint,
  sshPublicLine,
  supportsEd25519,
  type Curve,
  type KeyAlgo,
  type KeyBundle,
  type KeySpec,
  type RsaBits,
  type RsaScheme,
} from '../../lib/keypair'
import { useQueryMode } from '../../lib/useQueryMode'

type Output = { id: string; title: string; text: string; file: string; mime: string; rows: number }

export default function KeysTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [picked, setAlgo] = useQueryMode<KeyAlgo>(['ed25519', 'ecdsa', 'rsa'], 'ed25519')
  const [bits, setBits] = useState<RsaBits>(3072)
  const [scheme, setScheme] = useState<RsaScheme>('RSASSA-PKCS1-v1_5')
  const [curve, setCurve] = useState<Curve>('P-256')
  const [comment, setComment] = useState('')
  const [bundle, setBundle] = useState<KeyBundle | null>(null)
  const [fingerprint, setFingerprint] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [edOk, setEdOk] = useState<boolean | null>(null)
  // Some browsers cannot make Ed25519 keys, so they start on the next best kind.
  const [starting, setStarting] = useState(true)
  const algo = starting && edOk === false && picked === 'ed25519' ? 'ecdsa' : picked
  const { copied, copy } = useCopied()
  const hasCrypto = typeof crypto !== 'undefined' && Boolean(crypto.subtle)

  useEffect(() => {
    let live = true
    if (!hasCrypto) return undefined
    void supportsEd25519().then((ok) => live && setEdOk(ok))
    return () => {
      live = false
    }
  }, [hasCrypto])

  const spec: KeySpec = algo === 'rsa' ? { algo, bits, scheme } : algo === 'ecdsa' ? { algo, curve } : { algo }

  const generate = async () => {
    setBusy(true)
    setError(null)
    try {
      const made = await generateKeyPair(spec)
      setBundle(made)
      setFingerprint(await sshFingerprint(made.sshBlob))
      announce(L('The key pair is ready.', 'कुंजी की जोड़ी तैयार है।'))
    } catch (err) {
      setBundle(null)
      setError(err instanceof Error ? err.message : 'Could not make that key.')
    } finally {
      setBusy(false)
    }
  }

  const outputs = useMemo<Output[]>(() => {
    if (!bundle) return []
    const base = sshFileBase(bundle.spec)
    return [
      {
        id: 'sshpub',
        title: 'OpenSSH public key',
        text: `${sshPublicLine(bundle.sshType, bundle.sshBlob, comment)}\n`,
        file: `${base}.pub`,
        mime: 'text/plain',
        rows: 3,
      },
      {
        id: 'sshpriv',
        title: 'OpenSSH private key (unencrypted)',
        text: opensshPrivateKey(bundle.privateJwk, comment),
        file: base,
        mime: 'text/plain',
        rows: 8,
      },
      {
        id: 'pkcs8',
        title: 'Private key, PKCS#8 PEM',
        text: bundle.privatePem,
        file: 'private-key.pem',
        mime: 'application/x-pem-file',
        rows: 8,
      },
      {
        id: 'spki',
        title: 'Public key, SPKI PEM',
        text: bundle.publicPem,
        file: 'public-key.pem',
        mime: 'application/x-pem-file',
        rows: 5,
      },
      {
        id: 'jwkpriv',
        title: 'Private key, JWK',
        text: `${JSON.stringify(bundle.privateJwk, null, 2)}\n`,
        file: 'private-key.jwk.json',
        mime: 'application/json',
        rows: 8,
      },
      {
        id: 'jwkpub',
        title: 'Public key, JWK',
        text: `${JSON.stringify(bundle.publicJwk, null, 2)}\n`,
        file: 'public-key.jwk.json',
        mime: 'application/json',
        rows: 6,
      },
    ]
  }, [bundle, comment])

  if (!hasCrypto) {
    return (
      <ToolLayout title="Key pairs" lede="RSA, ECDSA, and Ed25519 keys as PEM or OpenSSH.">
        <ErrorText>This browser has no WebCrypto here. Open the page over HTTPS to make keys.</ErrorText>
      </ToolLayout>
    )
  }

  return (
    <ToolLayout title="Key pairs" lede="RSA, ECDSA, and Ed25519 keys as PEM or OpenSSH.">
      <div className="panel stack">
        <Segmented
          label="Algorithm"
          value={algo}
          onChange={(next) => {
            setAlgo(next)
            setStarting(false)
            setBundle(null)
            setError(null)
          }}
          options={[
            { value: 'ed25519', label: 'Ed25519' },
            { value: 'ecdsa', label: 'ECDSA' },
            { value: 'rsa', label: 'RSA' },
          ]}
        />
        {algo === 'ed25519' && edOk === false ? (
          <ErrorText>This browser cannot make Ed25519 keys yet. Pick ECDSA or RSA.</ErrorText>
        ) : null}
        <div className="grid-2">
          {algo === 'rsa' ? (
            <>
              <label className="field">
                <span>Key size</span>
                <select
                  className="text-input"
                  value={bits}
                  onChange={(e) => setBits(Number(e.target.value) as RsaBits)}
                >
                  <option value={2048}>2048 bits</option>
                  <option value={3072}>3072 bits</option>
                  <option value={4096}>4096 bits</option>
                </select>
              </label>
              <label className="field">
                <span>WebCrypto scheme</span>
                <select className="text-input" value={scheme} onChange={(e) => setScheme(e.target.value as RsaScheme)}>
                  <option value="RSASSA-PKCS1-v1_5">RSASSA-PKCS1-v1_5 (signing)</option>
                  <option value="RSA-PSS">RSA-PSS (signing)</option>
                  <option value="RSA-OAEP">RSA-OAEP (encryption)</option>
                </select>
              </label>
            </>
          ) : null}
          {algo === 'ecdsa' ? (
            <label className="field">
              <span>Curve</span>
              <select className="text-input" value={curve} onChange={(e) => setCurve(e.target.value as Curve)}>
                <option value="P-256">P-256 (nistp256)</option>
                <option value="P-384">P-384 (nistp384)</option>
                <option value="P-521">P-521 (nistp521)</option>
              </select>
            </label>
          ) : null}
          <label className="field">
            <span>Comment</span>
            <input
              className="text-input"
              value={comment}
              placeholder="you@laptop"
              autoComplete="off"
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || (algo === 'ed25519' && edOk === false)}
            onClick={() => void generate()}
          >
            {busy ? 'Making key…' : bundle ? 'Make a new key' : 'Make key pair'}
          </button>
          {busy && algo === 'rsa' && bits === 4096 ? (
            <span className="hint">A 4096-bit key can take a few seconds.</span>
          ) : null}
        </div>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <p className="hint">
          Keys are made in this tab and are never stored or sent. Close the tab and they are gone. For production
          servers, prefer <code>ssh-keygen</code> on the machine itself.
        </p>
        {algo === 'rsa' && scheme !== 'RSASSA-PKCS1-v1_5' ? (
          <p className="hint">
            The scheme only changes how WebCrypto tags the key. The OpenSSH and PEM files hold the same RSA numbers
            either way.
          </p>
        ) : null}
      </div>

      {bundle ? (
        <section className="panel stack dev-panel" aria-live="polite">
          <div className="dv2-fact dv2-fp">
            <span className="field-label">SHA256 fingerprint</span>
            <span className="dv2-copyval">
              <code>{fingerprint}</code>
              <button type="button" className="btn btn-sm" onClick={() => void copy(fingerprint, 'fp')}>
                {copied === 'fp' ? 'Copied' : 'Copy'}
              </button>
            </span>
          </div>
          {outputs.map((out) => (
            <div key={out.id} className="dv2-out">
              <div className="row dv2-outhead">
                <h2 className="dv2-h dv2-grow">{out.title}</h2>
                <button type="button" className="btn btn-sm" onClick={() => void copy(out.text, out.id)}>
                  {copied === out.id ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void downloadNamed(new Blob([out.text], { type: out.mime }), out.file)}
                >
                  Download {out.file}
                </button>
              </div>
              <textarea
                className="code-area dv2-keytext"
                readOnly
                rows={out.rows}
                value={out.text}
                aria-label={out.title}
                spellCheck={false}
              />
            </div>
          ))}
          <p className="hint">
            Save the private key with <code>chmod 600</code>. OpenSSH reads the OpenSSH private key file directly. Add a
            passphrase afterwards with <code>ssh-keygen -p -f {sshFileBase(bundle.spec)}</code>.
          </p>
        </section>
      ) : null}
    </ToolLayout>
  )
}
