// Runs the verifier locally on Node, keeping sessions and passes in data/verifier.json.
import { serve } from '@hono/node-server'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { buildApp } from './build.ts'
import { ConfigError, readConfig } from './config.ts'
import { createMemoryStore, type Store, type StoreSnapshot } from './store.ts'

const DATA_FILE = new URL('../data/verifier.json', import.meta.url).pathname

/** The memory store, saved to a JSON file after each change (atomically, so a crash can't corrupt it). */
async function createFileStore(path: string): Promise<Store> {
  const memory = createMemoryStore()
  const saved = await readFile(path, 'utf8').then(
    (text) => JSON.parse(text) as StoreSnapshot,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null
      throw error
    },
  )
  if (saved) memory.load(saved)

  let writing = Promise.resolve()
  const persist = () => {
    writing = writing.then(async () => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(`${path}.tmp`, JSON.stringify(memory.snapshot(), null, 2), { mode: 0o600 })
      await rename(`${path}.tmp`, path)
    })
    return writing
  }
  const saving =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A) => {
      const result = await fn(...args)
      await persist()
      return result
    }

  return {
    ...memory,
    putSession: saving(memory.putSession),
    putPass: saving(memory.putPass),
    deletePass: saving(memory.deletePass),
  }
}

try {
  const config = readConfig(process.env)
  // CAPTURE_PRESENTATIONS=1 saves each accepted wallet presentation with its request context,
  // for refreshing test fixtures. Testnet only: a presentation reveals the document number.
  const capture =
    process.env.CAPTURE_PRESENTATIONS === '1' && config.network === 'testnet'
      ? ({
          context,
          presentation,
        }: {
          context: { connectionId: string }
          presentation: unknown
        }) => {
          const dir = new URL('../data/presentations/', import.meta.url).pathname
          void mkdir(dir, { recursive: true }).then(() =>
            writeFile(
              `${dir}${context.connectionId}.json`,
              JSON.stringify({ context, presentation }, null, 2),
              {
                mode: 0o600,
              },
            ),
          )
        }
      : undefined
  const app = await buildApp(config, await createFileStore(DATA_FILE), {
    onPresentationAccepted: capture,
  })
  const port = Number(process.env.PORT ?? 8787)
  serve({ fetch: app.fetch, port }, () => {
    console.log(`OneHuman verifier on http://localhost:${port} (${config.network})`)
    console.log(`Approvals open at ${config.webOrigin}/approve/<session>`)
    if (!config.anchor)
      console.log(
        'No anchor account set: approvals will fail until ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY are set.',
      )
  })
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message)
    process.exit(1)
  }
  throw error
}
