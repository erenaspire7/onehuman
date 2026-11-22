// Turns a revealed ID document into codes, without ever storing the document itself.
//
// personCode: one per real person (issuer + document number), known only to OneHuman.
//   It lets OneHuman remember an approval for an agent without keeping the document.
// platformIdentifier: one per person per platform. Each platform sees only its own code,
//   so two platforms can't tell they share a user, but one platform always sees the same code
//   for the same person, which is what limits it to one bigger trial per person.
//
// Both are keyed with a secret only OneHuman holds, so nobody can recompute a code from a
// guessed document number.
import { toHex, utf8 } from './bytes.ts'

export interface RevealedDocument {
  /** The identity document issuer, such as a country code. */
  issuer: string
  /** The identity document number. */
  documentNumber: string
}

export interface IdentityCodes {
  personCode(document: RevealedDocument): Promise<string>
  platformIdentifier(platformId: string, personCode: string): Promise<string>
}

const PERSON_INFO = 'onehuman/v1/person'
const PLATFORM_INFO = 'onehuman/v1/platform/'

/** Formatting differences in the same document must not create a second person. */
export function normalizeDocument({ issuer, documentNumber }: RevealedDocument): RevealedDocument {
  const clean = (value: string) =>
    value
      .normalize('NFKC')
      .replace(/[\s-]+/g, '')
      .toUpperCase()
  return { issuer: clean(issuer), documentNumber: clean(documentNumber) }
}

async function hkdfKey(master: CryptoKey, info: string): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8(info) },
    master,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign'],
  )
}

async function hmacHex(key: CryptoKey, message: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(message))))
}

/**
 * @param masterSecret At least 32 random bytes. Changing it changes every code, so every
 * platform would see returning users as new ones.
 */
export async function createIdentityCodes(
  masterSecret: Uint8Array<ArrayBuffer>,
): Promise<IdentityCodes> {
  if (masterSecret.length < 32) throw new Error('The master secret must be at least 32 bytes.')
  const master = await crypto.subtle.importKey('raw', masterSecret, 'HKDF', false, ['deriveKey'])
  const personKey = await hkdfKey(master, PERSON_INFO)
  const platformKeys = new Map<string, Promise<CryptoKey>>()

  return {
    async personCode(document) {
      const { issuer, documentNumber } = normalizeDocument(document)
      if (!issuer || !documentNumber)
        throw new Error('The document issuer and number are both required.')
      // Length-prefix the issuer so "AB"+"1234" and "A"+"B1234" can't collide.
      return hmacHex(personKey, `${issuer.length}:${issuer}:${documentNumber}`)
    },
    async platformIdentifier(platformId, personCode) {
      if (!platformId) throw new Error('A platform id is required.')
      let key = platformKeys.get(platformId)
      if (!key) {
        key = hkdfKey(master, PLATFORM_INFO + platformId)
        platformKeys.set(platformId, key)
      }
      return hmacHex(await key, personCode)
    },
  }
}
