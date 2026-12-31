import { useMemo, useState, type ReactNode } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import {
  convertIpv4,
  groupDigits,
  ipv4Cidr,
  ipv6Cidr,
  rangeToCidrs,
  splitByPrefix,
  splitIntoParts,
  vlsmPlan,
} from '../../lib/ipnet'
import { useDraft } from '../../lib/drafts'
import { useShareLink } from '../../lib/shareLink'

const TABS = ['cidr', 'ipv6', 'range', 'split', 'convert'] as const
type Tab = (typeof TABS)[number]
type SplitMode = 'parts' | 'prefix' | 'vlsm'

function attempt<T>(fn: () => T): { value: T | null; error: string | null } {
  try {
    return { value: fn(), error: null }
  } catch (err) {
    return { value: null, error: err instanceof Error ? err.message : 'Could not read that.' }
  }
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="dv2-facts">
      {rows.map(([label, value]) => (
        <div key={label} className="dv2-fact">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Binary octets with the network bits marked. */
function BinaryLine({ label, bits, prefix }: { label: string; bits: string; prefix: number }) {
  // Count the dots between octets that fall inside the network bits.
  const at = prefix === 0 ? 0 : prefix + Math.floor((prefix - 1) / 8)
  return (
    <div className="dv2-binline">
      <span className="dv2-binlabel">{label}</span>
      <code>
        <span className="dv2-netbits">{bits.slice(0, at)}</span>
        {bits.slice(at)}
      </code>
    </div>
  )
}

export default function NetworkTool() {
  const [tab, setTab] = useQueryMode<Tab>(TABS, 'cidr')
  const [cidr, setCidr] = useState('192.168.1.10/24')
  const [v6, setV6] = useState('2001:db8:abcd:12::5/64')
  const [start, setStart] = useState('10.0.0.1')
  const [end, setEnd] = useState('10.0.0.100')
  const [block, setBlock] = useState('10.0.0.0/24')
  const [splitMode, setSplitMode] = useState<SplitMode>('parts')
  const [parts, setParts] = useState('4')
  const [newPrefix, setNewPrefix] = useState('26')
  const [requests, setRequests] = useState('Office 100\nSales 50\nGuests 20\nRouter link 2')
  useDraft('network', requests, setRequests)
  const [conv, setConv] = useState('3232235777')
  useShareLink({
    cidr: [cidr, setCidr],
    v6: [v6, setV6],
    start: [start, setStart],
    end: [end, setEnd],
    block: [block, setBlock],
    splitMode: [splitMode, setSplitMode, ['parts', 'prefix', 'vlsm']],
    parts: [parts, setParts],
    newPrefix: [newPrefix, setNewPrefix],
    requests: [requests, setRequests],
    conv: [conv, setConv],
  })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    const text = payload.text?.trim()
    if (!text) return
    if (text.includes(':')) {
      setV6(text)
      setTab('ipv6')
    } else {
      setCidr(text)
      setTab('cidr')
    }
  })

  const v4 = useMemo(() => attempt(() => ipv4Cidr(cidr)), [cidr])
  const six = useMemo(() => attempt(() => ipv6Cidr(v6)), [v6])
  const range = useMemo(() => attempt(() => rangeToCidrs(start, end)), [start, end])
  const split = useMemo(
    () =>
      splitMode === 'vlsm'
        ? null
        : attempt(() =>
            splitMode === 'parts' ? splitIntoParts(block, Number(parts)) : splitByPrefix(block, Number(newPrefix)),
          ),
    [block, splitMode, parts, newPrefix],
  )
  const vlsm = useMemo(
    () => (splitMode === 'vlsm' ? attempt(() => vlsmPlan(block, requests)) : null),
    [block, splitMode, requests],
  )
  const forms = useMemo(() => attempt(() => convertIpv4(conv)), [conv])

  const copyBtn = (text: string, key: string, label = 'Copy') => (
    <button type="button" className="btn btn-sm" onClick={() => void copy(text, key)}>
      {copied === key ? 'Copied' : label}
    </button>
  )

  return (
    <ToolLayout title="IP & subnet" lede="IPv4 and IPv6 CIDR maths, ranges to blocks, splits, and conversions.">
      <div className="dev-seg">
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'cidr', label: 'IPv4 CIDR' },
            { value: 'ipv6', label: 'IPv6' },
            { value: 'range', label: 'Range to CIDR' },
            { value: 'split', label: 'Splitter' },
            { value: 'convert', label: 'Converter' },
          ]}
        />
      </div>

      {tab === 'cidr' ? (
        <section className="panel stack dev-panel">
          <label className="field">
            <span>Address and prefix</span>
            <input
              className="text-input dv2-mono"
              value={cidr}
              spellCheck={false}
              autoComplete="off"
              placeholder="192.168.1.10/24"
              onChange={(e) => setCidr(e.target.value)}
            />
          </label>
          <p className="hint">Also takes a mask, like 10.0.0.5 255.255.255.0. A bare address is read as /32.</p>
          {v4.error || !v4.value ? (
            <ErrorText>{v4.error}</ErrorText>
          ) : (
            <>
              <Facts
                rows={[
                  ['Network', `${v4.value.network}/${v4.value.prefix}`],
                  ['Broadcast', v4.value.prefix >= 31 ? 'None' : v4.value.broadcast],
                  ['First host', v4.value.first],
                  ['Last host', v4.value.last],
                  ['Netmask', v4.value.netmask],
                  ['Wildcard', v4.value.wildcard],
                  ['Usable hosts', groupDigits(v4.value.hosts)],
                  ['Total addresses', groupDigits(v4.value.total)],
                  ['Class', v4.value.className],
                  ['Type', v4.value.type.label],
                  ['As integer', String(v4.value.integer)],
                ]}
              />
              <h2 className="dv2-h">Binary</h2>
              <div className="dv2-binary">
                <BinaryLine label="Address" bits={v4.value.binary.address} prefix={v4.value.prefix} />
                <BinaryLine label="Mask" bits={v4.value.binary.mask} prefix={v4.value.prefix} />
                <BinaryLine label="Network" bits={v4.value.binary.network} prefix={v4.value.prefix} />
                <BinaryLine label="Broadcast" bits={v4.value.binary.broadcast} prefix={v4.value.prefix} />
              </div>
              <p className="hint">Marked bits are the network part. /31 links have two usable hosts (RFC 3021).</p>
            </>
          )}
        </section>
      ) : null}

      {tab === 'ipv6' ? (
        <section className="panel stack dev-panel">
          <label className="field">
            <span>IPv6 address and prefix</span>
            <input
              className="text-input dv2-mono"
              value={v6}
              spellCheck={false}
              autoComplete="off"
              placeholder="2001:db8::1/64"
              onChange={(e) => setV6(e.target.value)}
            />
          </label>
          {six.error || !six.value ? (
            <ErrorText>{six.error}</ErrorText>
          ) : (
            <Facts
              rows={[
                ['Compressed', six.value.compressed],
                ['Expanded', six.value.expanded],
                ['Type', six.value.type],
                ['Network', six.value.network],
                ['First address', six.value.first],
                ['Last address', six.value.last],
                ['Addresses', groupDigits(six.value.count)],
                ...(six.value.prefix < 128
                  ? ([['As a power of two', `2^${128 - six.value.prefix}`]] as [string, string][])
                  : []),
                ...(six.value.mappedIpv4 ? ([['IPv4 inside', six.value.mappedIpv4]] as [string, string][]) : []),
                ['Reverse DNS', six.value.reverse],
              ]}
            />
          )}
        </section>
      ) : null}

      {tab === 'range' ? (
        <section className="panel stack dev-panel">
          <div className="grid-2">
            <label className="field">
              <span>Start address</span>
              <input
                className="text-input dv2-mono"
                value={start}
                spellCheck={false}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label className="field">
              <span>End address</span>
              <input
                className="text-input dv2-mono"
                value={end}
                spellCheck={false}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          {range.error || !range.value ? (
            <ErrorText>{range.error}</ErrorText>
          ) : (
            <>
              <div className="row">
                <p className="hint dv2-grow">
                  {range.value.length} {range.value.length === 1 ? 'block covers' : 'blocks cover'} this range exactly.
                </p>
                {copyBtn(range.value.join('\n'), 'range', 'Copy all')}
              </div>
              <ul className="result-list dv2-list">
                {range.value.map((item) => (
                  <li key={item} className="result-row">
                    <code>{item}</code>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="hint">Works for IPv4 and IPv6. Both ends are included.</p>
        </section>
      ) : null}

      {tab === 'split' ? (
        <section className="panel stack dev-panel">
          <label className="field">
            <span>Block to split</span>
            <input
              className="text-input dv2-mono"
              value={block}
              spellCheck={false}
              onChange={(e) => setBlock(e.target.value)}
            />
          </label>
          <div className="dev-seg">
            <Segmented
              label="Split by"
              value={splitMode}
              onChange={setSplitMode}
              options={[
                { value: 'parts', label: 'Number of subnets' },
                { value: 'prefix', label: 'New prefix' },
                { value: 'vlsm', label: 'Hosts per subnet (VLSM)' },
              ]}
            />
          </div>
          {splitMode === 'parts' ? (
            <label className="field dv2-narrow">
              <span>Subnets</span>
              <input
                className="text-input"
                inputMode="numeric"
                value={parts}
                onChange={(e) => setParts(e.target.value)}
              />
            </label>
          ) : null}
          {splitMode === 'prefix' ? (
            <label className="field dv2-narrow">
              <span>New prefix length</span>
              <input
                className="text-input"
                inputMode="numeric"
                value={newPrefix}
                onChange={(e) => setNewPrefix(e.target.value)}
              />
            </label>
          ) : null}
          {splitMode === 'vlsm' ? (
            <label className="field">
              <span>Hosts needed, one subnet per line</span>
              <textarea
                className="code-area"
                rows={5}
                value={requests}
                spellCheck={false}
                onChange={(e) => setRequests(e.target.value)}
              />
            </label>
          ) : null}

          {split ? (
            split.error || !split.value ? (
              <ErrorText>{split.error}</ErrorText>
            ) : (
              <>
                <div className="row">
                  <p className="hint dv2-grow">
                    {groupDigits(split.value.count)} subnets of /{split.value.newPrefix}, each{' '}
                    {groupDigits(split.value.rows[0]?.size ?? 0n)} addresses.
                    {split.value.truncated ? ` Showing the first ${split.value.rows.length}.` : ''}
                  </p>
                  {copyBtn(split.value.rows.map((r) => r.cidr).join('\n'), 'split', 'Copy list')}
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Subnet</th>
                        <th scope="col">First</th>
                        <th scope="col">Last</th>
                      </tr>
                    </thead>
                    <tbody>
                      {split.value.rows.map((row, i) => (
                        <tr key={row.cidr}>
                          <td>{i + 1}</td>
                          <td className="dv2-mono">{row.cidr}</td>
                          <td className="dv2-mono">{row.first}</td>
                          <td className="dv2-mono">{row.last}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )
          ) : null}

          {vlsm ? (
            vlsm.error || !vlsm.value ? (
              <ErrorText>{vlsm.error}</ErrorText>
            ) : (
              <>
                <p className="hint">
                  Uses {groupDigits(vlsm.value.used)} of {groupDigits(vlsm.value.total)} addresses.
                  {vlsm.value.free.length ? ` Free: ${vlsm.value.free.join(', ')}.` : ' The block is full.'}
                </p>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Name</th>
                        <th scope="col">Needed</th>
                        <th scope="col">Subnet</th>
                        <th scope="col">Hosts</th>
                        <th scope="col">Broadcast</th>
                        <th scope="col">Usable</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vlsm.value.rows.map((row) => (
                        <tr key={row.network}>
                          <td>{row.label}</td>
                          <td>{row.needed}</td>
                          <td className="dv2-mono">{row.network}</td>
                          <td className="dv2-mono">
                            {row.first} – {row.last}
                          </td>
                          <td className="dv2-mono">{row.broadcast}</td>
                          <td>
                            {row.usable} ({row.spare} spare)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="hint">
                  Largest first, each sized to the smallest block that fits, with network and broadcast reserved.
                </p>
              </>
            )
          ) : null}
        </section>
      ) : null}

      {tab === 'convert' ? (
        <section className="panel stack dev-panel">
          <label className="field">
            <span>IPv4 in any form</span>
            <input
              className="text-input dv2-mono"
              value={conv}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setConv(e.target.value)}
            />
          </label>
          <p className="hint">Dotted, integer, hex (0x…), 32-bit binary, or IPv4-mapped IPv6 (::ffff:…).</p>
          {forms.error || !forms.value ? (
            <ErrorText>{forms.error}</ErrorText>
          ) : (
            <Facts
              rows={(
                [
                  ['Dotted', forms.value.dotted],
                  ['Integer', forms.value.integer],
                  ['Hex', forms.value.hex],
                  ['Binary', forms.value.binary],
                  ['Octal octets', forms.value.octal],
                  ['IPv4-mapped IPv6', forms.value.mapped],
                  ['Mapped, hex', forms.value.mappedHex],
                ] as [string, string][]
              ).map(([label, value]) => [
                label,
                <span key={label} className="dv2-copyval">
                  <code>{value}</code>
                  {copyBtn(value, label)}
                </span>,
              ])}
            />
          )}
        </section>
      ) : null}
    </ToolLayout>
  )
}
