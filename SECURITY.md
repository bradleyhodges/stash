# Security Policy

> [!CAUTION]
> Unedited LLM "audit" reports waste my time and will be closed without a detailed response. Repeat offenders get blocked. See [AI / LLM-generated reports](#ai--llm-generated-reports) below for what's acceptable.

Stash is a self-hosted budgeting and wealth management tool for a single owner. It's designed to run on infrastructure you control, behind your own network, with one administrator account. The threat model is "the authenticated owner is fully trusted; everyone else is denied at the auth layer." Reports must apply to that deployment model.

## Supported Versions

The latest tagged release and current `stable` branch receive security fixes. Older releases do not. If you're running an older release, upgrade, and check whether the issue still occurs before you report it.

| Version                  | Supported          |
| ------------------------ | ------------------ |
| 0.8.1 (latest release)   | :white_check_mark: |
| 0.8.x                    | :white_check_mark: |
| < 0.8                    | :x:                |

## Reporting a Vulnerability

Vulnerabilities must be reported via GitHub. You can do that, either by [clicking here](https://github.com/bradleyhodges/stash/security/advisories/new), or via the **GitHub's "Report a vulnerability" button** under the *Security and quality* tab of this repo. The report comes directly to me and lets us work privately through GitHub Security Advisories, including requesting a CVE where applicable.

If GitHub private reporting is unavailable, email `security@usestash.net` with `[Stash Security]` in the subject line.

**Do not open a public issue for a suspected vulnerability.**

## What to include

Include enough detail for me to reproduce the issue and assess its impact.

- The Stash version, or the commit SHA if you tested against `stable`.
- A working proof of concept against an unmodified Stash deployment.
- The relevant HTTP requests and responses, or the exact code path you exercised.
- What you expected, what happened, and the practical impact on a Stash installation or its owner.

The proof of concept must demonstrate a security impact without relying on existing database access, the JWT signing secret, host code execution, or an equivalent level of access. See [Out of Scope](#out-of-scope).

## Response

I'm a solo developer working on this in my spare time. Best-effort targets:

- Acknowledgement within 5 business days
- Confirmation or rejection within 14 days
- Release a fix within 90 days of confirmation, or sooner if the impact warrants it.

If you don't hear back, ping me in [the Discord](https://discord.gg/uuqfJCVfzq).

## Disclosure

Coordinated disclosure. Once a fix ships, I publish a GitHub Security Advisory (with credit, if you want it) at least 14 days after release so users have time to update. Please keep the details private until the advisory is published.

If 90 days pass without a fix and you decide to disclose the issue, let me know before publishing so I can give users advance notice.

## In Scope

- Authentication bypass without existing credentials or host access.
- Exposure of tokens or credentials to an unauthorised party.
- Stored cross-site scripting (XSS) or HTML injection that reaches the owner's browser.
- Remote code execution on the Stash host caused by a crafted response from Redbark, CoinMarketCap, Brandfetch, GoldAPI, OpenAI, or Stripe.
- SQL injection.
- Server-side request forgery (SSRF) that reaches internal targets without owner authentication.
- Information disclosure through unauthenticated endpoints.
- Anything that breaks the "owner-only access" model from outside.

## Out of scope

These are not vulnerabilities and reports will be closed:

- **Anything requiring DB or filesystem access on the host.** If you can write to the DB you've already won; no auth model survives that.
- **Anything requiring `AUTH_SECRET` or `STASH_ENCRYPTION_KEY`.** Same reasoning. With the secret you can mint owner tokens directly.
- **Anything requiring a non-owner login.** Stash has no multi-user login. Only the owner can authenticate. Reports assuming non-owner accounts can be created are not actionable.
- **Owner-authenticated routes where the owner is the only "victim".** The owner is trusted by design. CSRF, missing rate limits, IDOR, etc. on owner-only endpoints are not vulnerabilities unless they cross a trust boundary.
- **Upstream vulnerabilities** in Redbark, CoinMarketCap, Brandfetch, GoldAPI, OpenAI, Stripe, or third-party dependencies. Report those upstream. I'll bump versions when fixes ship.
- **Missing security headers** (CSP, HSTS, etc.) without a demonstrated exploit. PRs welcome, but it isn't a security finding on its own.
- **Self-XSS, clickjacking, tabnabbing** on owner-only routes.
- **DoS via misconfiguration** (polling intervals, no rate limit on local API, etc.).
- **Theoretical findings without a PoC.** "This pattern _could_ be exploitable if X were true" doesn't count unless X is reachable.

## AI / LLM-generated Reports

Reports drafted with AI help are fine. Pasting AI output without verification isn't. You are responsible for verifying what you submit.

If you used AI to find or write up the issue:

- **Run the proof of concept yourself** on a real Stash deployment you control. Confirm that the behaviour and impact match what you describe. Static analysis hallucinates exploits constantly. Running the code is the only way to confirm.
- **Disclose the AI assistance** in the report. Briefly name the tool and say how you used it. Something like _"This was drafted with Claude Code"_ or _"I used ChatGPT to map the codebase but verified the exploit manually"_ is enough.
- **Sanity-check the assumptions.** LLMs reading this codebase consistently invent things that don't exist in the product: non-owner logins, multi-tenant scenarios, user invite endpoints, role promotion APIs. If your reproduction steps start with something the product can't actually do, the report will be closed.

Unedited LLM audit output will be closed without a detailed response. Repeat offenders get blocked. This isn't personal; triaging that kind of report eats hours I'd rather spend fixing real bugs.

## Safe Harbor

Good-faith security research is welcome. I will not pursue civil or criminal action, or report you to law enforcement, for activity that:

- Stays on your own deployment
- Doesn't degrade or disrupt service for other users
- Doesn't access, modify, or exfiltrate data you don't own
- Gives me reasonable time to fix before public disclosure

If you're not sure whether something crosses a line, ask first.

## Bounties

Every verified, in-scope vulnerability qualifies for free Stash Pro access based on its severity. Critical vulnerabilities receive a free lifetime Stash Pro subscription.

I can credit you in the security advisory and changelog. If you'd like your public credit to include a link, provide it in your report.