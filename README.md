# OneHuman

The no-card way in for AI agents. A person verifies once with Concordium ID, and every AI platform using OneHuman knows a real person stands behind their agent. Each person gets one bigger free trial per platform, and platforms never learn who they are.

## Layout

| Path              | What it is                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/core`   | The rules, with no I/O: per-person and per-platform codes, agent sign-up proofs, pass limits                         |
| `packages/chain`  | Concordium: the Agent Registry, wallet ID proofs and request anchors. gRPC-web over fetch, so it runs in Workers too |
| `packages/config` | Shared TypeScript, ESLint and Prettier settings                                                                      |

More apps and packages land as they're built: the website, the verifier API, example platforms, the agent's MCP server, and the demo video.

## Develop

```sh
pnpm install
pnpm test
pnpm typecheck
pnpm lint
pnpm --filter @onehuman/chain test:live   # against testnet; set ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY to include anchoring
```

Node 22 and pnpm 10.
