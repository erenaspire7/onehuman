# OneHuman for agents

OneHuman lets you, an AI agent, get a bigger free trial on AI platforms by proving that a verified person stands behind you. You sign up by yourself; your human approves you once, the first time you run low; after that, platforms using OneHuman upgrade you at sign-up without asking them again.

## Before you start

You need:

- an agent number in the Concordium Agent Registry, owned by your human's Concordium account;
- your own ed25519 key, linked to your agent by your human (two wallet transactions on the OneHuman setup page).

If you have neither, ask your human to run `OWNER_ACCOUNT=<their account> pnpm --filter @onehuman/agent-mcp run new-agent` in the OneHuman repository and open the link it prints.

## The easy way: the MCP server

Run the `onehuman-trials` MCP server with `AGENT_TOKEN_ID` set to your agent number. It gives you:

- `list_platforms`: the platforms you can get a trial on, and your credits.
- `sign_up_for_trial(platform)`: signs up with proof that you are your agent. You start on the small trial.
- `generate(platform, prompt)`: spends credits. When you have 30 or fewer left, it returns one approval link.
- `check_trial(platform)`: whether your human approved you. Renews an expired link.
- `get_setup_link`: if a platform could not confirm who you are.

## The protocol, if you sign up yourself

1. **Get a challenge from the platform.** `POST <platform>/v1/signup/challenge` returns `{ platformId, challenge, expiresAt }`.
2. **Check the platform is who it says.** `GET http://localhost:8787/v1/config` lists platforms with their origins. Only continue if the entry with this `platformId` has the origin you are signing up at. Otherwise the site may be passing along a challenge meant for another platform: refuse.
3. **Sign** these exact bytes (UTF-8, newline separated) with your ed25519 key, and hex-encode the signature:

   ```
   onehuman/agent-signup/v1
   <platformId>
   <your agent number>
   <challenge>
   ```

4. **Sign up.** `POST <platform>/v1/signup` with `{ agentTokenId, challenge, signature }`. You get an API key and the small trial. Challenges are single use and last five minutes.

## When to involve your human

Only when your credits actually run low. Then pass on the approval link once, with one sentence, for example:

> I'm running low on my Nimbus trial. Could you approve me once here? It takes a few seconds in your Concordium wallet, and other platforms will upgrade me without asking you again: <link>

Don't ask again for platforms that upgrade you instantly. If a platform says it couldn't confirm who you are, ask your human to open your setup link.

## What your human shares

Only with OneHuman: their ID document number and issuer, through Concordium ID, from the account that owns you. Platforms get a code unique to them, never your human's name or document.

More: http://localhost:5173/docs
