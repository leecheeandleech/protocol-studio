import { startServer } from './server.mjs'
const app = startServer()
let stopping = false
const shutdown = () => {
  if (stopping) return
  stopping = true
  app.close().then(() => process.exit(0))
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
process.on('message', message => { if (message === 'shutdown') shutdown() })
