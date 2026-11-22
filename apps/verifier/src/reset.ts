// Revokes an agent's pass, so its owner is asked to approve again. Handy before a demo take.
// Usage: pnpm --filter @onehuman/verifier run reset <agentTokenId>
const agentTokenId = process.argv[2]
if (!/^[0-9]+$/.test(agentTokenId ?? '')) {
  console.error('Usage: pnpm --filter @onehuman/verifier run reset <agentTokenId>')
  process.exit(1)
}
const base = process.env.VERIFIER_URL ?? `http://localhost:${process.env.PORT ?? 8787}`
const response = await fetch(`${base}/v1/passes/${agentTokenId}`, {
  method: 'DELETE',
  headers: { Authorization: `Bearer ${process.env.ADMIN_KEY}` },
}).catch((error: Error) => {
  console.error(`Could not reach the verifier at ${base}: ${error.message}`)
  process.exit(1)
})
const body = (await response.json()) as { revoked?: boolean; error?: string }
if (!response.ok) {
  console.error(`Reset failed: ${body.error ?? response.status}`)
  process.exit(1)
}
console.log(
  body.revoked
    ? `Agent ${agentTokenId}'s approval was withdrawn. Its owner will be asked again on the next sign-up.`
    : `Agent ${agentTokenId} had no approval on file.`,
)
