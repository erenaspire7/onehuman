import { describe, expect, it } from 'vitest'
import { ConfigError, readConfig } from '../src/config.ts'

const base = {
  MASTER_SECRET: 'ab'.repeat(32),
  ADMIN_KEY: 'admin',
  PLATFORMS: 'nimbus|Nimbus|http://localhost:5176/|sk_1,quill|Quill|https://quill.example|sk_2',
}

describe('config', () => {
  it('reads platforms with their origins and keys', () => {
    const config = readConfig(base)
    expect(config.platforms.get('nimbus')).toEqual({
      id: 'nimbus',
      name: 'Nimbus',
      origin: 'http://localhost:5176',
    })
    expect(config.platformKeys.get('sk_2')).toBe('quill')
    expect(config).toMatchObject({ network: 'testnet', identityProviders: [0], anchor: undefined })
  })

  it('explains what is missing or malformed', () => {
    expect(() => readConfig({ ...base, MASTER_SECRET: '' })).toThrow(/MASTER_SECRET is not set/)
    expect(() => readConfig({ ...base, MASTER_SECRET: 'abcd' })).toThrow(/32 bytes/)
    expect(() => readConfig({ ...base, PLATFORMS: 'nimbus:Nimbus:sk' })).toThrow(ConfigError)
    expect(() => readConfig({ ...base, PLATFORMS: 'nimbus|Nimbus|not a url|sk' })).toThrow(
      /Bad PLATFORMS/,
    )
    expect(() => readConfig({ ...base, NETWORK: 'devnet' })).toThrow(/testnet or mainnet/)
    expect(() => readConfig({ ...base, IDENTITY_PROVIDERS: '0,x' })).toThrow(/indexes/)
  })

  it('only enables anchoring with both the account and key', () => {
    expect(readConfig({ ...base, ANCHOR_ACCOUNT: 'acc' }).anchor).toBeUndefined()
    expect(readConfig({ ...base, ANCHOR_ACCOUNT: 'acc', ANCHOR_SIGN_KEY: 'key' }).anchor).toEqual({
      account: 'acc',
      signKey: 'key',
    })
  })
})
