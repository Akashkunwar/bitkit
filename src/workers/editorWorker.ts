/// <reference lib="webworker" />
import { serveEngine, type EngineRequest } from '../lib/editorEngine'

const scope = self as unknown as DedicatedWorkerGlobalScope
const serve = serveEngine((reply, transfer) => scope.postMessage(reply, transfer))

scope.onmessage = (event: MessageEvent<EngineRequest>) => serve(event.data)
