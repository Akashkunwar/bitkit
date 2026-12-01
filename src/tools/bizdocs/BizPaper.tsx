import type { BizProfile, DocLayout } from '../../lib/bizDocs'
import { profileLines } from '../../lib/bizDocs'

type Props = { layout: DocLayout; profile: BizProfile }

/** The on-screen A4 page. Printing uses this same markup, so what you see is what prints. */
export function BizPaper({ layout, profile }: Props) {
  return (
    <div className="bzd-paper-wrap">
      <article className="bzd-paper print-root" aria-label={`${layout.title} preview`}>
        <header className="bzd-head">
          <div className="bzd-from">
            {profile.logo ? <img className="bzd-logo" src={profile.logo} alt="" /> : null}
            <div>
              <p className="bzd-name">{profile.name}</p>
              {profileLines(profile).map((line) => (
                <p key={line} className="bzd-small">
                  {line}
                </p>
              ))}
            </div>
          </div>
          <div className="bzd-titleblock">
            <p className="bzd-title">{layout.title}</p>
            {layout.meta.map(([label, value]) => (
              <p key={label} className="bzd-small">
                {label}: {value}
              </p>
            ))}
          </div>
        </header>

        {layout.parties.length ? (
          <div
            className="bzd-parties"
            style={{ gridTemplateColumns: `repeat(${layout.parties.length}, minmax(0, 1fr))` }}
          >
            {layout.parties.map((party) => (
              <div key={party.label}>
                <p className="bzd-label">{party.label}</p>
                <p className="bzd-pre">{party.text}</p>
              </div>
            ))}
          </div>
        ) : null}

        {layout.intro ? <p className="bzd-intro">{layout.intro}</p> : null}

        {layout.table ? (
          <div className="bzd-table-wrap">
            <table className="bzd-table">
              <thead>
                <tr>
                  {layout.table.columns.map((col) => (
                    <th key={col.label} data-align={col.align}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {layout.table.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => (
                      <td key={c} data-align={layout.table?.columns[c].align}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {layout.table.footer ? (
                <tfoot>
                  <tr>
                    {layout.table.footer.map((cell, c) => (
                      <td key={c} data-align={layout.table?.columns[c].align}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        ) : null}

        {layout.totals.length ? (
          <dl className="bzd-totals">
            {layout.totals.map((row) => (
              <div key={row.label} data-strong={row.strong ? 'true' : undefined}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {layout.words ? <p className="bzd-words">Amount in words: {layout.words}</p> : null}

        {layout.sections.map((section) => (
          <section key={section.label} className="bzd-section">
            <p className="bzd-label">{section.label}</p>
            <p className="bzd-pre">{section.text}</p>
          </section>
        ))}

        <div className="bzd-sign">
          <p className="bzd-small">For {profile.name}</p>
          <span className="bzd-sign-line" />
          <p className="bzd-small">Authorised signatory</p>
        </div>
      </article>
    </div>
  )
}
