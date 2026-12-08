# Anti-Slop Filter (Camera Lab)

> Applies when: writing HUD copy, README or docs prose, commit summaries or code comments.

Adapted from [miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) (MIT, v3.2.20). The full rulebook is vendored in `.kilo/skills/antislop`. This file is the project filter and wins for this repo.

## Default mode

Apply during the work. If the user asks for an audit, switch to after: list findings with the rule id, wait for approval, then fix only the approved items. Do not run the upstream install wizard again.

## Hard rules

- No em dashes in text we write. Use commas, periods, colons or parentheses. En dashes in ranges are fine.
- No fabricated metrics, test counts, browser passes, frame rates, benchmarks or feature claims. Run it or do not claim it.
- No buzzwords: "seamless", "powerful", "next generation", "cutting edge", "revolutionary", "AI-powered", "effortless", "game-changing".
- No dead HUD controls or labels for features that do not exist. Every button does something real.
- No filler prose in README or docs. State what the code does, how to run it and what is not wired.
- No comments that restate the next line. Keep comments that explain a non-obvious reason, invariant or tradeoff.
- Do not add decorative section banners to new code. Existing banners may stay.

## Copy test

Ask what concrete fact a sentence adds. If the answer is "it sounds polished", cut it. Prefer:

- "The camera pulls in when a pillar blocks the view."
- "Typecheck and Vitest pass" only after running both.

Avoid:

- "A seamless, next-generation camera experience."
- "Robust and scalable architecture."

## Delivery gate

Before handing back user-facing text or HUD changes:

1. Scan the changed files for em dashes, banned words, unsourced numbers and dead controls.
2. Confirm every claim traces to code, a command result or the user.
3. Run the relevant tests and report the actual result.
