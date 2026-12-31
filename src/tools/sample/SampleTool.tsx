import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { useCopied } from '../../lib/useCopied'
import { randomIpv4, randomObject } from '../../lib/sample'

export default function SampleTool() {
  const [seed, setSeed] = useState(1)
  const { copied, copy } = useCopied()
  const objectText = useMemo(() => JSON.stringify(randomObject(seed), null, 2), [seed])
  const ip = useMemo(() => randomIpv4(seed), [seed])

  return (
    <ToolLayout title="Sample data" lede="A made-up JSON object and a made-up IPv4 address.">
      <div className="split dev-split">
        <section className="panel">
          <div className="panel-title">
            <h3>JSON object</h3>
            <span className="hint">Sample {seed}</span>
          </div>
          <textarea className="code-area sample-json" rows={12} readOnly value={objectText} aria-label="Sample JSON" />
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => setSeed((n) => n + 1)}>
              <RefreshCw size={15} aria-hidden="true" />
              Another
            </button>
            <button type="button" className="btn" onClick={() => void copy(objectText, 'json')}>
              {copied === 'json' ? 'Copied ✓' : 'Copy JSON'}
            </button>
          </div>
        </section>
        <aside className="panel">
          <h3>IPv4 address</h3>
          <p className="sample-ip">{ip}</p>
          <button type="button" className="btn" onClick={() => void copy(ip, 'ip')}>
            {copied === 'ip' ? 'Copied ✓' : 'Copy IP'}
          </button>
          <p className="hint">Random, so it may belong to a real network. Use it as a placeholder only.</p>
        </aside>
      </div>
    </ToolLayout>
  )
}
