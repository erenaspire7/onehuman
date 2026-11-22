// Stands in for @concordium/rust-bindings/wallet in the Worker (see scripts/copy-wasm.ts):
// instantiates the precompiled module and hands it to wasm-bindgen's glue.
// @ts-expect-error The glue is generated JavaScript without types.
import * as glue from './wallet/index_bg.js'
import wasm from './wallet/index_bg.wasm'

const instance = new WebAssembly.Instance(wasm, { './index_bg.js': glue })
glue.__wbg_set_wasm(instance.exports)

// @ts-expect-error See above.
export * from './wallet/index_bg.js'
