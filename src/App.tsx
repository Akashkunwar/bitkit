import { lazy, Suspense, type ComponentType } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { CategoryPage } from './app/CategoryPage'
import { Home } from './app/Home'
import { LeaveGuard } from './app/LeaveGuard'
import { NotFound } from './app/NotFound'
import { SessionTrayProvider } from './app/SessionTray'
import SharePage from './app/Share'
import { JOB_PAGES } from './lib/jobPages'
import { orStartAgain } from './lib/loadFailure'
import { GUIDE_PAGES } from './lib/sitePages'
import { CATEGORIES, CATEGORY_META, getTool, tools } from './registry'

const page = (load: () => Promise<ComponentType>) =>
  lazy(() => orStartAgain(load).then((component) => ({ default: component })))

// Kept out of the first download: its list of connections is long and few visits open it.
const MyTools = page(() => import('./app/MyTools').then((file) => file.MyTools))
const RecentResults = page(() => import('./app/RecentResults').then((file) => file.RecentResults))
const Privacy = page(() => import('./app/Privacy').then((file) => file.Privacy))
const About = page(() => import('./app/pages/About').then((file) => file.About))
const Terms = page(() => import('./app/pages/Terms').then((file) => file.Terms))
const Licences = page(() => import('./app/pages/Licences').then((file) => file.Licences))
const WhatsNew = page(() => import('./app/pages/WhatsNew').then((file) => file.WhatsNew))
const Roadmap = page(() => import('./app/pages/Roadmap').then((file) => file.Roadmap))
const Guides = page(() => import('./app/pages/Guides').then((file) => file.Guides))
const EmbedPage = page(() => import('./app/EmbedPage').then((file) => file.EmbedPage))
const EmbedHelp = page(() => import('./app/pages/EmbedHelp').then((file) => file.EmbedHelp))
const GuidePage = page(() => import('./app/pages/GuidePage').then((file) => file.GuidePage))

export default function App() {
  return (
    <LeaveGuard>
      <SessionTrayProvider>
        <Routes>
          {/* Stands in a frame on other sites, so it has none of the menus. */}
          <Route
            path="/embed/:slug"
            element={
              <Suspense fallback={null}>
                <EmbedPage />
              </Suspense>
            }
          />
          <Route element={<AppShell />}>
            <Route index element={<Home />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/about" element={<About />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/licences" element={<Licences />} />
            <Route path="/whats-new" element={<WhatsNew />} />
            <Route path="/roadmap" element={<Roadmap />} />
            <Route path="/guides" element={<Guides />} />
            <Route path="/embed" element={<EmbedHelp />} />
            {GUIDE_PAGES.map(({ path }) => (
              <Route key={path} path={path} element={<GuidePage />} />
            ))}
            <Route path="/share" element={<SharePage />} />
            <Route path="/my-tools" element={<MyTools />} />
            <Route path="/recent-results" element={<RecentResults />} />
            {CATEGORIES.map((category) => (
              <Route
                key={category}
                path={CATEGORY_META[category].path}
                element={<CategoryPage key={category} category={category} />}
              />
            ))}
            {tools.map((tool) => {
              const Page = tool.component
              return <Route key={tool.id} path={tool.path} element={<Page />} />
            })}
            {JOB_PAGES.map((job) => {
              const Page = getTool(job.toolId)?.component
              return Page ? <Route key={job.path} path={job.path} element={<Page key={job.path} />} /> : null
            })}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </SessionTrayProvider>
    </LeaveGuard>
  )
}
