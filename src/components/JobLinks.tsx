import { Link } from 'react-router-dom'
import { useI18n } from '../lib/i18n'
import { jobsForTool } from '../lib/jobPages'

/** Links from a tool to its pages for one exact job, and from each of those to the others. */
export function JobLinks({ toolId, path }: { toolId: string; path: string }) {
  const { language } = useI18n()
  const jobs = jobsForTool(toolId).filter((job) => job.path !== path)
  if (!jobs.length) return null
  return (
    <section className="job-links">
      <h2>{language === 'hi' ? 'सीधे इस काम पर जाएँ' : 'Go straight to a job'}</h2>
      <ul className="chip-row">
        {jobs.map((job) => (
          <li key={job.path}>
            <Link className="chip" to={job.path}>
              {language === 'hi' ? job.hi.title : job.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
