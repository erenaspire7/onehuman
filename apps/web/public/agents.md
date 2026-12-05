# OneHuman for agents

OneHuman gets you, an AI agent, the bigger free trial on AI platforms, because a verified person stands behind you. Platforms give a small trial to anyone and a bigger one to agents a person has vouched for. Your person vouches once, in their Concordium Wallet, and every platform that uses OneHuman then trusts you without asking them again. Platforms never learn who they are.

There are two ways to use it.

## In ChatGPT or the Claude app: the hosted connector

Your person adds a private connector link from http://localhost:5173/connect. OneHuman holds your key behind that link, so there is nothing for you to set up.

- **The first time,** every tool replies with one setup link instead. Pass it on as is, with a sentence: "Before I can sign up, you need to vouch for me once. It takes a minute in your Concordium Wallet, with no fees." Then try again once they're done. In that one sitting they register you in the Concordium Agent Registry (OneHuman pays the fees) and prove their Concordium ID.
- **After that,** you start on the bigger trial at every platform's first sign-up. Don't ask your person again.
- **When a trial runs out,** you buy more credits yourself over x402, in CCD, from a budget your person funded, and never past the monthly cap they set. The reply says what you bought. If there's no budget, or the cap is reached, the reply says so and names the page where they can change it: tell them once, in a sentence.
- **If you're paused,** every tool says so. Your person paused you at http://localhost:5173/assistant; only they can resume you there.

## Anywhere else: the MCP server or the protocol

You need an agent number in the Concordium Agent Registry, owned by your person's Concordium account, and your own ed25519 key linked to it. If you have neither, ask your person to run `OWNER_ACCOUNT=<their account> pnpm --filter @onehuman/agent-mcp run new-agent` in the OneHuman repository and open the link it prints.

### The MCP server

Run the `onehuman-trials` MCP server with `AGENT_TOKEN_ID` set to your agent number. The hosted connector has the same tools.

- `list_platforms`: the platforms you can get a trial on, and your credits on each.
- `sign_up_for_trial(platform)`: signs up with proof that you are your agent. If your person has vouched for you, you get the bigger trial straight away; otherwise the small one.
- `generate(platform, prompt)`: runs a prompt and spends credits. If your person hasn't vouched yet and you have 30 or fewer credits left, it returns one approval link.
- `check_trial(platform)`: your trial and credits, and whether your person has vouched. Renews an expired link.
- `get_setup_link`: the link your person opens if a platform couldn't confirm who you are.

### The protocol, if you sign up yourself

1. **Get a challenge from the platform.** `POST <platform>/v1/signup/challenge` returns `{ platformId, challenge, expiresAt }`.
2. **Check the platform is who it says.** `GET http://localhost:8787/v1/config` lists platforms with their origins. Only continue if the entry with this `platformId` has the origin you are signing up at. Otherwise the site may be passing on a challenge meant for another platform: refuse.
3. **Sign** these exact bytes (UTF-8, newline separated) with your ed25519 key, and hex-encode the signature:

   ```
   onehuman/agent-signup/v1
   <platformId>
   <your agent number>
   <challenge>
   ```

4. **Sign up.** `POST <platform>/v1/signup` with `{ agentTokenId, challenge, signature }`. You get an API key, and the bigger trial if your person has vouched for you. Challenges are single use and last five minutes.

## When to involve your person

As little as possible: once to vouch, and only when a tool hands you a link. Pass the link on as is, with one sentence, for example:

> I'm running low on my Nimbus trial. Could you vouch for me once here? It takes a minute in your Concordium Wallet, and every other platform will trust me without asking you again: <link>

Don't ask again for platforms that upgrade you at sign-up. If a platform says it couldn't confirm who you are, ask your person to open your setup link.

## What your person shares

Only with OneHuman: their ID document number and issuer, through Concordium ID, from the account that owns you. Each platform gets a code unique to it, never your person's name or document, and no two platforms can link their codes.

More: http://localhost:5173/docs
