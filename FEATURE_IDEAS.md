# Feature ideas

What would make OneHuman better to use, from running it end to end in the Claude app on 23 November 2026.
Status on 4 December: 1 and 2 are built and live. 3 is next. The plan is in [NEXT_STEPS.md](NEXT_STEPS.md).

## What felt rough

- **"Vouch once" is three wallet signatures.** Two registry transactions at setup, then an ID approval later, and the person pays the fees for the first two.
- **Setup is long before any value.** Get a link, add a connector, change a Claude setting (Connectors in new chats), start a new chat, then go to the wallet.
- **The person has nowhere to look.** There's no record of what the assistant signed up for, its credits or approvals, and no way to switch it off.
- **It stops at the free trial.** When credits run out, the assistant is stuck. That's also the brief's payments gap: an accountable agent should "pay and get paid on its own".

## Ideas

| #   | Feature                                   | Effort      | Fixes                                |
| --- | ----------------------------------------- | ----------- | ------------------------------------ |
| 1   | True "vouch once"                         | ~1 day      | Three signatures, setup fees         |
| 2   | "My assistant" page                       | ~1 day      | Nowhere to look, no off switch       |
| 3   | Spend beyond the trial, within your limit | ~1–2 days   | Stuck at the trial, the payments gap |
| 4   | Faster setup                              | ~half a day | Long setup                           |
| 5   | A real platform (Ragnarok)                | ~1 day      | Only pretend platforms               |

**Recommended order:** 1, 2, 3, with 4 alongside. 5 can wait.

- 1 makes the headline literally true.
- 2 gives the person somewhere to see what's happening.
- 3 closes the biggest gap against the judging criteria (agent payments), and builds on 1 and 2.

### 1. True "vouch once"

Setup and the ID approval happen in **one wallet session**, and OneHuman sponsors the transaction fees.

- **What changes:**
  - The person registers the assistant and proves their Concordium ID in one sitting.
  - The assistant gets its pass straight away, so every platform gives the bigger trial at sign-up, with no "running low" interruption.
  - The person needs no CCD.
- **How:**
  - The setup page runs the two registry transactions as sponsored transactions, so OneHuman pays the fees.
  - It then asks for the same Concordium ID proof the approval page uses, and issues the pass.
  - The approval-at-low-credits path stays for agents set up the old way.
- **Concordium:** sponsored transactions, Concordium ID and the Agent Registry.
- **Trade-off:** today we only ask for the ID when credits run low, so people who never need more are never asked. This asks everyone once, upfront. It fits "vouch once" better, but it's a product call.

### 2. "My assistant" page

The person signs in with their Concordium Wallet and sees what their assistant is doing.

- **What it shows:** each platform it joined, its trial and credits, when the person approved, and the connector link (reissue it if lost).
- **What it does:** one button pauses or revokes the assistant everywhere. That cancels its pass, stops new sign-ups and tells platforms through the session status.
- **Why it matters:** it's the "accountable owner" story made visible. The person can see what their agent did and stop it.
- **How:**
  - Sign-in is a wallet signature from the account that owns the agent.
  - The data comes from the verifier's sessions and passes, plus the connector's accounts.
- **Concordium:** the Agent Registry (who owns the agent), and wallet sign-in.

### 3. Spend beyond the trial, within your limit

The person sets a spending cap, for example "up to 5 CCD a month". When a trial runs out, the assistant pays the platform itself.

- **What changes:** the assistant keeps working past the trial without asking. Every payment is recorded and shows on the "My assistant" page.
- **How:**
  - Platforms accept x402 for credit top-ups.
  - The assistant's key pays from a budget the person funds or approves.
  - OneHuman enforces the cap, and refuses payments over it.
- **Concordium:** x402 payments, and possibly a Protocol-Level Token for the budget. The payment record supports EU AI Act Article 12 record keeping.
- **Open questions:**
  - Does the budget live in a smart contract, an allowance on the person's account, or with OneHuman?
  - Can x402 on Concordium testnet do this today? Check the workshop materials.

### 4. Faster setup

`/connect` becomes one guided flow.

- **Steps:** get the link, a copy button, the exact Claude setting shown (with a screenshot), then "say hi to your assistant to check it's working".
- **Live check:** the page shows a tick when the connector first connects, so the person knows it worked before they ask for anything.
- **Later:** if the Claude app or ChatGPT adds a one-click "add connector" link, use it.

### 5. A real platform (Ragnarok)

Ragnarok, a real document workspace with agentic search, uses OneHuman next to its "Sign in with GitHub".

- **Why:** it has a real GitHub wall and real compute per trial (Modal parsing plus LLM search). It also shows a Python (FastAPI) backend adopting OneHuman over plain HTTP.
- **How:**
  - Ragnarok gets a OneHuman sign-up path and a daily cap, and replaces Atlas in the demo.
  - The connector gets two Ragnarok tools: ask the library, and add a document by URL. Uploading files through a connector is awkward, so no direct uploads.
- **Note:** it's our own product, so say so in the video.
