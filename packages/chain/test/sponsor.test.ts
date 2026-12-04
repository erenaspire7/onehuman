import { describe, expect, it } from 'vitest'
import { embeddedSchema } from '../src/sponsor.ts'

// A WASM module: magic, version, then sections of id, LEB128 size and contents.
const section = (id: number, body: number[]) => [id, body.length, ...body]
const custom = (name: string, payload: number[]) =>
  section(0, [name.length, ...new TextEncoder().encode(name), ...payload])
const wasm = (...sections: number[][]) =>
  new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...sections.flat()])

describe('embedded schema', () => {
  it('finds the concordium-schema custom section among others', () => {
    const module = wasm(
      section(1, [0x60, 0x00]),
      custom('other', [9]),
      custom('concordium-schema', [1, 2, 3]),
    )
    expect([...embeddedSchema(module)!]).toEqual([1, 2, 3])
  })

  it('returns null when there is none, and refuses two', () => {
    expect(embeddedSchema(wasm(custom('name', [1])))).toBeNull()
    expect(() =>
      embeddedSchema(wasm(custom('concordium-schema', [1]), custom('concordium-schema', [2]))),
    ).toThrow(/more than one/)
  })
})
