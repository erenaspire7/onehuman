# Next steps

Where things stand on 23 November 2026, and what's left before the demo video.

**Done.** OneHuman is live on Cloudflare (`apps/cloud`): the site, the API, the demo platforms (now
with real answers from Workers AI) and the dashboard. The hosted connector works end to end: the
Claude app added the connector, the person vouched once in their wallet (agent #1419), and Claude
signed up on Nimbus and used it.

**Ideas.** Features to make it better to use are in [FEATURE_IDEAS.md](FEATURE_IDEAS.md).

**Decided.** The pitch is for everyone (ChatGPT and Claude app users), not just developers. The
video is 3 minutes at most, voiced with ElevenLabs.

## 1. Feature completeness (now)

Make sure everything the video shows is finished before the script settles.

- [x] The connector answered 400 when the Claude app first connected: the app tries the
      2026-07-28 MCP protocol first. Fixed by moving to the v2 SDK, which speaks it.
- [ ] Walk the full flow on the live site in the Claude app: run low, approve with Concordium ID,
      watch the $5 tile light up, then sign up on Quill and get the instant upgrade.
- [ ] Check ChatGPT can add the connector too (developer mode, no authentication).
- [ ] Look for any other gaps the run turns up.
- [x] A docs page on ease of adoption for both sides (`/docs/adoption`).
- [ ] **Decide: Ragnarok as a real platform.** It would replace Atlas: a real product with a real
      "Sign in with GitHub" wall and real compute per trial. It would get a OneHuman sign-up path
      next to GitHub (over plain HTTP from FastAPI) and a daily cap, and the connector would get
      Ragnarok tools (add a document by URL, ask the library). About a day across both repos.
- [x] A UI refresh in a Linear / Vercel style, keeping the colour scheme: dark-first midnight,
      hairline surfaces, a sticky blurred nav. The dashboard and the homepage captures match.
- [x] A second UI pass, 5 December: "The Bench", the erenaspire7.dev design, since OneHuman will
      live at onehuman.erenaspire7.dev. Warm ink, Instrument Serif headlines with signal-orange
      italics, mono labels, sharp corners, no shadows, a survey grid and grain. The dashboard
      and the homepage captures match.
- [ ] Before filming, decide how farming runs use Workers AI: 50 bots spend about 500 calls,
      roughly a day of the free allowance and more than the 400-a-day cap.

## 2. Script

The 3-minute script for the everyone version, built on the 8-beat flow:

1. Cold open: someone asks the Claude app to sign them up for an AI tool, and it hits "add a card
   or sign in with GitHub".
2. The problem: Stripe's figures on trial farming.
3. The collision: the walls that stop farmers also stop legitimate assistants.
4. The product: one person, a different code for each platform.
5. Live: the bots stay on $1, the impostors are refused, and Claude signs up and asks once.
6. Why Concordium: accountability, not only uniqueness.
7. The business: about 1¢ a check against about $8 a farmed trial.
8. Close: "Your assistant signs up. You vouch once."

One line covers developers: the same tools run locally in Claude Code or Codex. Re-check every
Stripe figure and the World ID / TrialLand claims against current sources before they go in.

## 3. A clean live copy for filming

- [ ] An admin reset for the cloud state, so the live copy can start empty.
- [ ] Seed on camera: 50 bots, 5 impostors, then a fresh connector.

## 4. The homepage for everyone

The hero and sections still speak mostly to agents and developers. Lead with "Add to your
assistant", since the video shows the site.

## 5. Voice and music

- [ ] An ElevenLabs voiceover from the final script: about 2,700 of the free plan's 10,000
      characters a month.
- [ ] Test whether the free plan can generate music. If not, upgrade or use another source.
- [ ] Free-plan audio needs an ElevenLabs credit and isn't licensed for commercial use.

## 6. Record and edit (`apps/video`)

Screen captures of the Claude app chat, the wallet approval, the dashboard's $5 tile lighting up
and Quill's instant upgrade, cut against the voiceover and music.

## Status, 4 December (evening)

Built and live:

- [x] True "vouch once": setup and Concordium ID proof on one page, with registry fees sponsored.
- [x] My assistant: wallet sign-in, sign-ups, credits, pause everywhere.
- [x] Payments past the trial: x402 on Concordium, from a budget within a monthly cap.
- [x] Homepage and docs rewritten for everyone; new docs pages for Your assistant and Payments
      over x402; README rewritten.
- [x] Demo reset (`run reset-demo -- --seed`), and farming kept off the agents' AI allowance.

Left:

- [x] The UI pass (the Bench), deployed, with the homepage images recaptured.
- [x] Refresh `agents.md`, `llms.txt` and the agent quickstart for vouching at setup, the hosted
      connector and x402 top-ups.
- [ ] ChatGPT check (the user, later).
- [ ] Script and video (3 minutes), with ElevenLabs. Its MCP server timed out on the last restart.
- [ ] Submission: finish SUBMISSION.md, open every CCDScan link, make the repo public.
