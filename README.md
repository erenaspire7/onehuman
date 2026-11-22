# OneHuman

The no-card way in for AI agents. A person verifies once with Concordium ID, and every AI platform using OneHuman knows a real person stands behind their agent. Each person gets one bigger free trial per platform, and platforms never learn who they are.

## Layout

| Path              | What it is                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/core`   | The rules, with no I/O: per-person and per-platform codes, agent sign-up proofs, pass limits                         |
| `packages/chain`  | Concordium: the Agent Registry, wallet ID proofs and request anchors. gRPC-web over fetch, so it runs in Workers too |
| `packages/config` | Shared TypeScript, ESLint and Prettier settings                                                                      |

More apps and packages land as they're built: the website, the verifier API, example platforms, the agent's MCP server, and the demo video.

## Run the verifier locally

```sh
pnpm --filter @onehuman/verifier run env:init   # writes apps/verifier/.env with fresh secrets
# add a testnet ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY to that file
pnpm --filter @onehuman/verifier run dev        # http://localhost:8787
pnpm --filter @onehuman/verifier run reset 1417 # withdraw an agent's approval before a demo take
```

Or run the verifier, the example products and the website together with `pnpm dev` from the root (the site is on http://localhost:5173).

Then, in another terminal, the example products and dashboard (they read the same `.env`):

```sh
pnpm --filter @onehuman/examples run dev        # products on :5176-5178, dashboard on http://localhost:5179
pnpm --filter @onehuman/examples run farm -- --bots 50 --spread 10
pnpm --filter @onehuman/examples run farm -- --bots 10 --impersonate 1417 --platform http://localhost:5178
```

The agent side, as Claude Code sees it, is configured in `.mcp.json` (agent #1417). To rehearse without Claude Code:

```sh
AGENT_TOKEN_ID=1417 pnpm --filter @onehuman/agent-mcp run demo        # scripted agent over MCP
AGENT_TOKEN_ID=1417 pnpm --filter @onehuman/agent-mcp run setup-link  # the owner's link to link the agent's key
```

Use `pnpm run <script>` for these. `pnpm setup` is a built-in pnpm command that edits your shell profile.

## Develop

```sh
pnpm install
pnpm test
pnpm typecheck
pnpm lint
pnpm --filter @onehuman/chain test:live   # against testnet; set ANCHOR_ACCOUNT and ANCHOR_SIGN_KEY to include anchoring
```

Node 22 and pnpm 10.
