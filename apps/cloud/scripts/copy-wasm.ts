// Workers can't compile WebAssembly from bytes at runtime, so the Concordium bindings' browser
// build (which embeds its WASM) won't load. Copy the "bundler" build, whose .wasm is a separate
// file that Wrangler uploads as a compiled module, next to the shims in src/wasm.
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
// The package exports no package.json; its Node entry is lib/dapp/node/cjs/index.cjs.
const root = join(dirname(require.resolve('@concordium/rust-bindings')), '..', '..', '..')
for (const flavour of ['dapp', 'wallet']) {
  const out = new URL(`../src/wasm/${flavour}/`, import.meta.url).pathname
  mkdirSync(out, { recursive: true })
  for (const file of ['index_bg.js', 'index_bg.wasm'])
    copyFileSync(join(root, flavour, 'bundler', file), join(out, file))
}
