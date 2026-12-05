# OneHuman

Your assistant signs up for AI trials by itself. You vouch once.

AI platforms give free trials, and those trials get farmed, so platforms put up walls: "Sign in with GitHub", "add a card". Those walls stop farmers, and they stop people's assistants too. OneHuman answers the one question a platform needs answered: is there one accountable, verified person behind this assistant? The person proves it once with Concordium ID, every platform using OneHuman trusts the assistant from then on, and no platform ever learns who they are.

**Live on Concordium testnet:** https://onehuman.erenaspire7.dev · [add it to your assistant](https://onehuman.erenaspire7.dev/connect) · [live dashboard](https://onehuman-demo.erenaspire7.dev)

## How it works

1. **Add the connector.** A person pastes a private connector link into ChatGPT or the Claude app. Developers run the same MCP tools locally in Claude Code or Codex.
2. **Vouch once.** The first time the assistant signs up, it hands the person one link. In their Concordium Wallet they register the assistant in the Agent Registry (two transactions, with fees sponsored by OneHuman) and prove their Concordium ID.
3. **Sign up anywhere.** At each sign-up the assistant signs the platform's challenge with its registered key. OneHuman checks it against the Agent Registry, so impostors are refused, and gives the platform a code for the person, different on every platform.
4. **Pay past the trial.** When a trial runs out, the assistant buys more credits over x402, from a budget the person funded and never past their monthly cap.
5. **Stay in charge.** On My assistant, the person signs in with their wallet, sees every sign-up and payment, and can pause the assistant everywhere.

## For platforms

Keep your sign-up as it is, and add four steps with `@onehuman/sdk` (or the same calls over plain HTTP). Checking a person is free.

```ts
import { createOneHumanClient } from '@onehuman/sdk'

const onehuman = createOneHumanClient({ baseUrl, apiKey, platformId: 'nimbus' })

// 1. Create the account on the small trial, exactly as today.
// 2. Hand the agent a challenge. It signs it with the key linked to it in the Agent Registry.
app.post('/v1/signup/challenge', async () => onehuman.createChallenge())

// 3. Open a session with the signed challenge.
const session = await onehuman.openSession({ agentTokenId, challenge, signature })
// → { status: 'verified', identifier }        a vouched person: upgrade the trial
// → { status: 'pending', approvalUrl }        not vouched yet: the agent passes this on
// A signature that doesn't match the registry throws `agent_not_authenticated`: an impostor.

// 4. Give one bigger trial per identifier. It's the same person every time on your platform,
//    a different code on every other platform, and never a name or a document.
if (session.status === 'verified' && !bigTrialHolders.has(session.identifier)) upgrade(account)
```

The full guide is the [platform quickstart](https://onehuman.erenaspire7.dev/docs/platform-quickstart), and the HTTP API is in the [API reference](https://onehuman.erenaspire7.dev/docs/api). Nimbus, Quill and Atlas in `apps/examples` are working integrations.

## Concordium components

| Component                                           | Used for                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Concordium ID (verifiable presentations)            | The person's one proof: document number and issuer, revealed to OneHuman only, from the account that owns the agent |
| Agent Registry (CIS-8004, CIS-8) and its MCP server | Each assistant is a registered agent with a linked key; every sign-up is proven against it                          |
| Sponsored transactions                              | OneHuman pays the fees for the person's registry transactions, and the facilitator pays x402 fees                   |
| x402 payments (`@x402/concordium`, exact scheme)    | Assistants buy more credits in CCD, within their person's cap                                                       |
| Anchored verification requests                      | Every proof request is anchored on chain before the wallet sees it                                                  |

## Roadmap

1. **Harden what's live:** OAuth sign-in for the connector, keys in a KMS, a real database, rate limits, ChatGPT confirmed.
2. **Mainnet and the first real platforms:** the mainnet Agent Registry, self-serve onboarding for platforms, and two or three design partners.
3. **Revenue:** verification stays free; OneHuman takes a small cut of x402 payments and offers paid plans for platforms (fraud analytics, volume, support).
4. **Beyond trials:** the same vouch for rate limits and paid tiers, assistants paying other agents and APIs within the same budget, and keys in the person's own wallet.

## Layout

| Path             | What it is                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| `packages/core`  | The rules, with no I/O: per-person and per-platform codes, sign-up proofs, passes                    |
| `packages/chain` | Concordium: the Agent Registry, ID proofs, request anchors and sponsored transactions, over gRPC-web |
| `packages/sdk`   | What platforms and agents use to talk to OneHuman                                                    |
| `apps/verifier`  | The OneHuman API: challenges, sessions, approvals, passes                                            |
| `apps/agent-mcp` | The MCP tools, run locally over stdio                                                                |
| `apps/examples`  | Three demo AI platforms (Nimbus, Quill, Atlas), a farming script and the live dashboard              |
| `apps/web`       | The website: the pitch, `/connect`, setup and approval, My assistant, docs                           |
| `apps/cloud`     | Everything above on Cloudflare Workers, plus the hosted connector, budgets and x402 payments         |

## Run it

```sh
pnpm install
pnpm test && pnpm typecheck && pnpm lint
```

**Locally** (Node 22, pnpm 10):

```sh
pnpm --filter @onehuman/verifier run env:init   # writes apps/verifier/.env; add a testnet ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY
pnpm dev                                        # verifier :8787, site :5173, platforms :5176-5178, dashboard :5179
pnpm --filter @onehuman/examples run farm -- --bots 50 --spread 10
```

**On Cloudflare** (`npx wrangler login` first):

```sh
pnpm --filter @onehuman/cloud run deploy                 # the site, API, connector, platforms and dashboard
pnpm --filter @onehuman/cloud run rehearse               # a full setup, signing the registry steps as the owner
pnpm --filter @onehuman/cloud run rehearse:payment -- --connector <url> --agent <id>
pnpm --filter @onehuman/cloud run reset-demo -- --seed   # a clean demo, with bots and impostors
```

The deploy reads `apps/verifier/.env`: `ANCHOR_ACCOUNT` and `ANCHOR_SIGN_KEY` (OneHuman's account, which anchors requests and sponsors fees) and, for payments, `BUDGET_ACCOUNT` and `BUDGET_SIGN_KEY`. The rehearsal scripts also read `TEST_OWNER_SIGN_KEY`, a testnet account's key.
