import { lazy, Suspense, useEffect, useState } from 'react'
import { readRun, watchRun } from '../lib/pipelineRun'

/** Loaded only during a run: it brings the whole tool list with it. */
const PipelineStepPanel = lazy(() => import('./PipelineStepPanel'))

/** On every tool page while a pipeline is walked through by hand. */
export function PipelineBanner() {
  const [shown, setShown] = useState(() => !!readRun())
  // Once there it stays, so that the last step can say that the pipeline is finished.
  useEffect(() => watchRun(() => setShown((before) => before || !!readRun())), [])
  return shown ? (
    <Suspense fallback={null}>
      <PipelineStepPanel />
    </Suspense>
  ) : null
}
