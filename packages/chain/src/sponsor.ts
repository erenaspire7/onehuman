// Sponsored transactions: OneHuman pays the fee for a registry call the person signs, so setting
// up an assistant needs no CCD. OneHuman builds the call with the person's account as sender and
// its own account as sponsor, signs it as sponsor, and the person's wallet adds their signature
// and submits it.
import {
  AccountAddress,
  type AccountSigner,
  CcdAmount,
  ContractAddress,
  type ConcordiumGRPCClient,
  ContractName,
  Energy,
  EntrypointName,
  ModuleReference,
  ReceiveName,
  serializeUpdateContractParameters,
  Transaction,
  TransactionExpiry,
} from '@concordium/web-sdk'
import type { RegistryTransaction } from './registry.ts'

export interface SponsoredCall {
  /** The signable transaction, signed by the sponsor, as Transaction.toJSONString writes it. */
  transaction: string
  /** The contract's module schema (base64), so the wallet can show the person what they sign. */
  schema: string
}

export interface Sponsor {
  /** The sponsoring account, which pays the fees. */
  account: string
  sponsor(call: RegistryTransaction, sender: string, moduleRef: string): Promise<SponsoredCall>
}

/**
 * The contract's embedded schema: its WASM custom section named "concordium-schema". Read from
 * the bytes directly, because the SDK compiles the module to find it, which Workers don't allow.
 */
export function embeddedSchema(wasm: Uint8Array): Uint8Array | null {
  let at = 8 // past the magic number and version
  const leb = () => {
    let value = 0
    let shift = 0
    for (;;) {
      const byte = wasm[at++]
      if (byte === undefined) throw new Error('Truncated WASM module.')
      value |= (byte & 0x7f) << shift
      if (!(byte & 0x80)) return value >>> 0
      shift += 7
    }
  }
  const found: Uint8Array[] = []
  while (at < wasm.length) {
    const id = wasm[at++]
    const size = leb()
    const end = at + size
    if (id === 0) {
      const nameLength = leb()
      const name = new TextDecoder().decode(wasm.subarray(at, at + nameLength))
      if (name === 'concordium-schema') found.push(wasm.subarray(at + nameLength, end))
    }
    at = end
  }
  if (found.length > 1) throw new Error('The module embeds more than one schema.')
  // A copy, not a view: the source may be a Buffer, whose slice() shares the whole module's memory.
  return found[0] ? new Uint8Array(found[0]) : null
}

const toBase64 = (bytes: Uint8Array) => {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text)
}

export function createSponsor({
  grpc,
  account,
  signer,
}: {
  grpc: ConcordiumGRPCClient
  account: string
  signer: AccountSigner
}): Sponsor {
  const schemas = new Map<string, Promise<Uint8Array>>()
  const schemaOf = (moduleRef: string) => {
    let schema = schemas.get(moduleRef)
    if (!schema) {
      schema = grpc.getModuleSource(ModuleReference.fromHexString(moduleRef)).then((m) => {
        const found = embeddedSchema(m.source)
        if (!found) throw new Error(`Module ${moduleRef} has no versioned embedded schema.`)
        return found
      })
      schema.catch(() => schemas.delete(moduleRef))
      schemas.set(moduleRef, schema)
    }
    return schema
  }

  return {
    account,
    async sponsor(call, sender, moduleRef) {
      const schema = await schemaOf(moduleRef)
      const [contract, entrypoint] = call.receiveName.split('.')
      if (!contract || !entrypoint) throw new Error(`Bad receive name ${call.receiveName}`)
      const message = serializeUpdateContractParameters(
        ContractName.fromString(contract),
        EntrypointName.fromString(entrypoint),
        call.parameterJson,
        schema.buffer as ArrayBuffer,
      )
      const senderAddress = AccountAddress.fromBase58(sender)
      const { nonce } = await grpc.getNextAccountNonce(senderAddress)
      const signable = Transaction.updateContract(
        {
          amount: CcdAmount.zero(),
          address: ContractAddress.create(
            call.contractAddress.index,
            call.contractAddress.subindex,
          ),
          receiveName: ReceiveName.fromString(call.receiveName),
          message,
        },
        Energy.create(call.suggestedEnergy),
      )
        .addMetadata({
          sender: senderAddress,
          nonce,
          expiry: TransactionExpiry.futureMinutes(15),
        })
        .addSponsor(AccountAddress.fromBase58(account))
        .build()
      const signed = await Transaction.sponsor(signable, signer)
      return { transaction: Transaction.toJSONString(signed), schema: toBase64(schema) }
    },
  }
}
