# Play every role in Kula

Open [the demo](https://kula-hub.pages.dev/?tour=1) or choose **Try a full swap** below the form. The ordinary home page starts empty. Use that page with a provider key to exercise the five live agents.

1. The bike owner wants a film camera. Follow the ring to see who can supply it and why two handoffs still need checks.
2. Select **Replay board checks**, then **Create proposal**. Review the terms and approve. The organizer is the first of four people to confirm.
3. Open **Demo as Maya** on Maple Hall. Decline and choose **Record & return to Kula**. In the original tab choose **Find another route**.
4. Replay the new checks. Sam now needs to inspect a drill. Devon offers the bike. Approve a fresh proposal.
5. Confirm as Sam at Fixit Cafe, Nadia at Oak Street Tool Library and Devon at Riverside. The demo handoff pass shows the exchange and the separate repair visit.

You can accept the first proposal instead. If someone declines and there is no other route, restart the demo. No messages go to real participants.

Open **Experiments** on the home page or use the Kula logo during a demo. **Back to demo** returns to the same example and step in that tab. The decline experiment opens on the selected pair. Conditional routes get a separate simulation outside the exact-match counts. If you revisit a saved demo from the home page, choose **Continue demo** or **Start over**. **Exit demo** clears the current example.

## Other routes

Choose **Examples**, select a pair, then choose **Try this swap**. You can also open this link in **Assistant → Settings** before adding a key. Your choice of catalog items and the public meetup setting carry over. Custom descriptions and chat need an API key. Setup keeps your draft in this tab for you to review and send. Only catalog choices can open a matching sample.

- **Tent → espresso maker** has three exact handoffs. Open a role and confirm to see the original tab update.
- **Headphones → turntable** needs a public meeting if you keep the public-only rule. Select **Review meetup** to see Elena’s offer, then **Use this meetup** to choose it yourself. This is a manual choice. The member must still confirm.
- **Monitor → bike** also has a dead end. If Sam declines, nobody else wants the monitor. The four boards now count 59 available listings. **Restart demo** clears the current sample’s replies.

A different catalog route may have no recording for a required check. Exit the demo and use the live boards to ask. The handoff pass links to the [experiments](../experiments/README.md). The 528 simulated refusals there start from exact routes. The monitor walkthrough begins with two open checks and is a separate example.

## Where the checks came from

The [fixture](../sites/hub/tour-recording.js) freezes the 60 fictional listings at revision `e4d6e2c` and the search date of 2026-12-29. The recordings predate the more specific repair questions. The demo revalidates the saved clause IDs against the current local rules. The four passing outcomes were transcribed from the two proposal reviews in the local Gemini 3.8 Flash walkthrough on that date. The timecodes below identify the start of each review in the full cut, in minutes, seconds and frames at 30 fps.

| Review | Offer → request | Published clause used |
| --- | --- | --- |
| First, 00:49:24 | Sam → Leo | Fixit Cafe can inspect the amplifier on Saturday. The owner covers replacement components. |
| First, 00:49:24 | Maya → organizer | Maya can meet at Campus Library Plaza on Saturday. |
| Revised, 01:22:17 | Sam → Nadia | The same repair clause was checked separately for the drill. |
| Revised, 01:22:17 | Devon → organizer | Devon can bring the bike to Library Front Steps on Sunday afternoon. |

Each entry stores the offer ID, request ID, passing verdict, clause ID and published clause text. This is a reconstruction of the reviewed outcomes. The fixture contains no model transcript, provider credentials or participant decisions.

## What runs in the browser

The demo skips model setup and the live agent runtime. It loads the frozen listings into a separate Hub state and reuses the normal matcher, clause checks, proposal builder and member reply pages. Replays accept only recorded results for the current route. A personal meetup selection is labeled separately. A change of route closes the previous proposal and requires fresh replies. The demo cannot measure live latency or predict a provider’s next answer.

Each demo item pair and meetup setting has its own local storage namespace. Each **Demo as** link carries a single-use return value in the URL fragment. The Hub checks the local value and the current proposal, member and terms before recording a pending reply automatically. The role tab attempts to close after a successful write. If shared storage is unavailable, copy the code and review it in the original tab.

Ordinary invitations omit that value. A reply link or pasted code opens a review and the organizer must choose **Record reply**. The terms reference cannot identify the sender. Verify their identity in the community chat before recording the reply.
