# Next steps

Where things stand on 6 December 2026. The submission is due **Wednesday 9 December, 23:59 UTC**.

**Ideas.** Features to make it better to use are in [FEATURE_IDEAS.md](FEATURE_IDEAS.md).

## Left before submitting

- [ ] Upload the demo video (unlisted YouTube works) and put its link in the submission.
- [ ] Make the repo public.
- [x] ChatGPT works too (6 December), on the free plan: Plugins, Add, Add custom MCP server, no
      authentication. A plain request picked Quill and handed over the vouch link.
- [x] In a fresh Claude chat, a plain request ("sign me up for an AI writing tool") found OneHuman
      and picked Quill without naming either (6 December). The live site is frozen until submission.
- [ ] Decide on Ragnarok as a real platform in place of Atlas (about a day across both repos).
      With three days left and the video already filmed, it likely waits until after the
      hackathon.
- [ ] Optional: add agent #1419's two registration transactions to the CCDScan links.
- [ ] Optional: rotate the local demo platform keys (`env:init`), since they were printed in a
      terminal on 5 December.

## Decided

- **The pitch is for everyone**, ChatGPT and Claude app users, not only developers. One line
  covers developers: the same tools run locally in Claude Code or Codex.
- **Verification is free.** OneHuman earns a small cut of the x402 payments assistants make past
  their trial, and offers paid plans for platforms. No fee per sign-up: it would be a toll on the
  step platforms need to adopt. The Savings page, docs and submission all say this.
- **OneHuman lives at onehuman.erenaspire7.dev**, with the dashboard and demo platforms on
  `onehuman-*.erenaspire7.dev`. The workers.dev addresses stay up: pages redirect, and API and
  connector calls still answer, so connectors added with the old link keep working.

## Done

- **Live on Cloudflare** (`apps/cloud`): the site, the API, three demo platforms with real
  answers from Workers AI, and the live dashboard.
- **Vouch once:** the assistant hands the person one setup link before any sign-up. Registering
  in the Concordium Agent Registry (fees sponsored by OneHuman) and the Concordium ID proof
  happen on one page.
- **Sign-ups:** the bigger trial straight away on every platform once vouched; bots stay on the
  $1 trial and impostors are refused.
- **Payments past the trial:** x402 on Concordium, from a budget the person funds, within a
  monthly cap, with the fee sponsored.
- **My assistant:** wallet sign-in, sign-ups, credits, payments with their transactions, and
  pause everywhere.
- **Design:** "The Bench", the erenaspire7.dev design language, with a Concordium-blue accent.
- **Docs for agents:** `agents.md`, `llms.txt` and the agent quickstart cover the hosted
  connector, vouching at setup and x402 top-ups.
- **The demo video**, 2:29, filmed live on testnet in the Claude app: voiceover and music from
  ElevenLabs, built with `pitch/build.py` (private, in `pitch/`).
- **UX pass, 6 December:** the assistant reaches for OneHuman on plain requests and knows what each
  platform is for; after vouching the person just says they're done; help for people without a
  Concordium ID; the assistant tells the person whenever it pays; My assistant in plain words;
  a second assistant on the small trial explains why.
- **The submission answers** in `SUBMISSION.md` (private), with every CCDScan link checked on
  5 December.
