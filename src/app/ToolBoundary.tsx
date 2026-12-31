import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isLoadFailure } from '../lib/loadFailure'
import { LoadFailed } from './LoadFailed'
import { newIssueUrl } from '../content/site'
import { noteProblem } from '../lib/problemLog'
import { useCopied } from '../lib/useCopied'
import { useI18n } from '../lib/i18n'

type Props = {
  /** Changing this remounts the boundary, so navigating away clears the error. */
  resetKey: string
  /** The English name, for the report. */
  toolTitle: string
  /** The name in the visitor's language. */
  shownTitle?: string
  children: ReactNode
}

type State = { error: Error | null; info: string }

/** The lines of a stack that matter; the rest would make the link too long to open. */
const top = (stack: string | undefined) => (stack ?? '').trim().split('\n').slice(0, 8).join('\n')

function reportTitle(tool: string, error: Error): string {
  return `${tool} crashed: ${error.message.slice(0, 120)}`
}

function reportBody(error: Error, info: string): string {
  return [
    '### What I was doing',
    '',
    '',
    '### Error',
    '```',
    `${error.name}: ${error.message}`,
    top(error.stack),
    '```',
    '',
    '### Component stack',
    '```',
    top(info),
    '```',
    '',
    `Browser: ${navigator.userAgent}`,
  ].join('\n')
}

function Crashed({
  title,
  shownTitle,
  error,
  info,
  onRetry,
}: {
  title: string
  shownTitle: string
  error: Error
  info: string
  onRetry: () => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const heading = reportTitle(title, error)
  const body = reportBody(error, info)

  return (
    <div className="crash" role="alert">
      <h1>{L(`${shownTitle} stopped working`, `${shownTitle} में गड़बड़ हो गई`)}</h1>
      <p>
        {L(
          'The rest of BitKit still works. Try this tool again, or pick another one from the menu.',
          'बाकी BitKit ठीक चल रहा है। इसे दोबारा आज़माएँ, या मेन्यू से दूसरा उपकरण चुनें।',
        )}
      </p>
      <pre className="crash-detail">
        {error.name}: {error.message}
      </pre>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          {L('Try again', 'दोबारा कोशिश करें')}
        </button>
        <button type="button" className="btn" onClick={() => void copy(`${heading}\n\n${body}`, 'report')}>
          {copied === 'report' ? L('Copied', 'कॉपी हो गई') : L('Copy the report', 'रिपोर्ट कॉपी करें')}
        </button>
        <a className="btn" href={newIssueUrl(heading, body)} target="_blank" rel="noreferrer noopener">
          {L('Report on GitHub', 'GitHub पर रिपोर्ट करें')}
        </a>
      </div>
      <p className="hint">
        {L(
          'Report on GitHub opens a filled-in form there. GitHub gets the error text and your browser version as soon as the page opens, even if you do not submit it. The error text can include bits of what you were working on. Copy the report to read it first.',
          '“GitHub पर रिपोर्ट करें” से वहाँ का भरा हुआ फ़ॉर्म खुलता है। पेज खुलते ही गड़बड़ी का टेक्स्ट और आपके ब्राउज़र का वर्ज़न GitHub को मिल जाता है, चाहे आप सबमिट न करें। उसमें आपके काम के कुछ शब्द भी हो सकते हैं। पहले पढ़ने के लिए रिपोर्ट कॉपी करें।',
        )}
      </p>
    </div>
  )
}

/**
 * Keeps one failing tool from blanking the whole app.
 *
 * React unmounts the entire tree on an uncaught render error, so without this
 * a single bad code path takes the navigation with it and the user cannot even
 * click away. The fallback stays inside the shell and offers a report link
 * with the details already filled in.
 */
export class ToolBoundary extends Component<Props, State> {
  state: State = { error: null, info: '' }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidUpdate(prev: Props): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null, info: '' })
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept local: this is the only place the stack is recorded, and it is
    // shown to the user rather than sent anywhere.
    this.setState({ info: info.componentStack ?? '' })
    noteProblem(`${error.name}: ${error.message}`, error.stack)
    console.error('Tool crashed:', error)
  }

  render(): ReactNode {
    const { error, info } = this.state
    if (!error) return this.props.children
    const { toolTitle, shownTitle = toolTitle } = this.props
    if (isLoadFailure(error)) return <LoadFailed title={shownTitle} />
    return (
      <Crashed
        title={toolTitle}
        shownTitle={shownTitle}
        error={error}
        info={info}
        onRetry={() => this.setState({ error: null, info: '' })}
      />
    )
  }
}
