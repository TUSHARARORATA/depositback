# DepositBack

An AI agent that helps renters in India get a fair security deposit refund.

[Try it](https://depositback-75w3axdqqq-el.a.run.app) · [Watch the 98-second video](https://depositback-75w3axdqqq-el.a.run.app/watch.html)

## Problem
Renters often pay several months' rent as a deposit. When they leave, the landlord may cut money for old cracks, normal wear or "full painting". Most renters have no inventory list and don't know what is fair.

## Solution
Give the agent the rent agreement, a move-in and a move-out photo of each room, and the landlord's list of deductions. The agent:

1. reads the agreement and quotes the clauses that matter
2. compares each room's photos and marks every defect as **new damage**, **normal wear** or **already there**
3. looks again when it is not sure
4. checks every item on the landlord's list
5. works out the refund
6. writes a request, a reminder and a final notice in English or Hindi, plus a calendar reminder

You can correct any finding, and the refund updates at once.

## How it works
**The AI chooses and reads. Code decides the money.**

- `lib/agent.mjs`: the agent loop. Gemini picks the next tool with function calling. Code runs it, refuses steps in the wrong order, and finishes the job if the planner stops early (the page says so when that happens).
- `lib/rules.mjs`: the money rules. No AI. Old items cost less, unsure findings are not charged, and the landlord never gets more than they asked for.
- `lib/letter.mjs`: checks every rupee amount in an AI letter against the calculation. If a letter fails twice, a built-in template is used.
- `lib/gemini.mjs`: asks a second Gemini model if the first is slow or fails.
- `server.mjs`: serves the page, keeps the API key on the server and limits use. It does not store photos.

There are no npm packages to install.

## Run it
Needs Node 22 or newer and a Gemini API key.

```bash
GEMINI_API_KEY=your-key npm start   # http://localhost:8080
npm test
```

## Limits
- Repair costs are our own rough estimates, not quotes.
- The AI can miss or misjudge a defect. Check each finding before you send a letter.
- Letters cite only the agreement, not the law. This is not legal advice.
- A photo fingerprint shows that a file was not changed later. It does not prove when the photo was taken.
- The sample flat is drawn and its names are made up. The saved run replays a real earlier run on it.
