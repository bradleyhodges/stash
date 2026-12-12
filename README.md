<p align="center">
  <img src="apps/docs/public/og_image.png" alt="Stash" width="100%" />
</p>

<p align="center">
  <strong>Stash is the most powerful personal finance app ever built. It's free, open-source, and completely private.</strong>
</p>

<p align="center">
  <a href="https://github.com/bradleyhodges/stash/releases"><img src="https://img.shields.io/github/v/release/bradleyhodges/stash?include_prereleases&style=flat-square&color=114df7" alt="Latest Release" /></a>
  <a href="https://ghcr.io/bradleyhodges/stash"><img src="https://img.shields.io/badge/ghcr.io-stash-blue?style=flat-square&logo=docker&logoColor=white" alt="Docker" /></a>
  <a href="https://github.com/bradleyhodges/stash/blob/main/LICENSE"><img src="https://img.shields.io/github/license/bradleyhodges/stash?style=flat-square" alt="License" /></a>
  <a href="https://docs.usestash.net"><img src="https://img.shields.io/badge/docs-usestash.net-114DF7?style=flat-square" alt="Documentation" /></a>
  <a href="https://buymeacoffee.com/bradleyhodges"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee%20-Support%20-ffdd00?style=flat-square&logo=buymeacoffee&logoColor=white" alt="Buy Me a Coffee" /></a>
</p>

---

Stash adds up your accounts, property, vehicles, investments and super, subtracts your loans, and records the result every day. **Over time you get a history of your wealth without lifting a finger.**

[Website](https://usestash.net) · [Documentation](https://docs.usestash.net) · [Issues](https://github.com/bradleyhodges/stash/issues)

> [!IMPORTANT]
> Stash is in **early alpha**. Expect bugs, incomplete features, and breaking changes between builds. Keep a backup before upgrading, and don’t rely on Stash as your only financial record yet. Please [report all issues you encounter](https://github.com/bradleyhodges/stash/issues/new/choose).

Screenshots and the feature tour are at [usestash.net](https://usestash.net), and full documentation at [docs.usestash.net](https://docs.usestash.net). Both are updated with every release. This file is the short version.

## What you can do

- **Track accounts and transactions.** Sync balances and activity from supported banks through [Redbark](https://redbark.com). Use categories and transaction rules to organise your spending.
- **Build a budget around how you get paid.** Record regular income and expenses on their own schedules, see upcoming payments in the bills calendar, and compare what you planned with what you actually spent.
- **See your net worth over time.** Track cash, property, vehicles, investments, and superannuation alongside debts. Link financed assets to their loans so you can see both sides of the balance sheet.
- **Set money aside for what matters.** Track progress towards savings goals alongside your day-to-day budget.
- **Back up and move your records.** Create an encrypted backup and restore it on another Stash instance with the matching recovery key.

## Get started

### Before you install

You’ll need a host with Docker and Docker Compose. The [Compose template](./docker-compose.yaml) runs Stash and PostgreSQL 18 together, so you don’t need to set up a separate database server. Stash is designed for a single owner running it on a private network.

You’ll also need a [Redbark](https://redbark.com) account with a live API key to complete first-run setup. Redbark is a separate service with its own pricing. Check that it supports your bank before signing up if bank sync is important to you. You can finish setting up Stash before choosing which bank accounts to connect.

### Install and open Stash

1. Follow the [Docker Compose installation guide](https://docs.usestash.net/getting-started/install) to create your data directories and generate the required secrets in a private `.env` file.
2. Save the [Compose template](./docker-compose.yaml) as `docker-compose.yaml` in the same directory as `.env`. Replace the two `/path/to/stash/` volume paths with the data paths on your host.
3. Use the image tag shown in the [release notes](https://github.com/bradleyhodges/stash/releases) to pin a specific build. The `ghcr.io/bradleyhodges/stash:alpha` tag follows the alpha channel.
4. Start the containers with `docker compose up -d`. If you’re on the Docker host and kept the default port, open `http://localhost:6350` in your browser.
5. Follow [first-run setup](https://docs.usestash.net/getting-started/set-up) to create your administrator account, choose your currency and time zone, and verify your Redbark API key.

Once you’re in, try [adding a recurring bill](https://docs.usestash.net/getting-started/first-budget) and checking its next due date in the calendar. When you’re ready, [connect a bank account](https://docs.usestash.net/features/accounts) to bring in balances and transactions.

## Your data and Stash Pro

Your instance stores its financial records in your database. Bank sync retrieves balances and transactions through Redbark. Stash does not initiate payments or move money.

Official Docker images send unexpected application errors and sampled performance data to Sentry by default. You can turn either option off in **Application settings → General → Diagnostics** or [opt out before first start](https://docs.usestash.net/operations/deployment-settings#turn-off-diagnostics).

**Stash Pro is optional.** There is no paywall - all app features are available whether you have a Pro subscription or not. [Stash Pro](https://docs.usestash.net/operations/stash-pro) adds hosted services such as market data, encrypted off-site backups, and uptime monitoring. Your Stash instance still runs on your own infrastructure.

## Backups and upgrades

Before upgrading, read the release notes and [create an encrypted backup](https://docs.usestash.net/features/backups). Keep a copy away from the Stash server and store its matching recovery key separately. Keep a secure copy of your `.env` as well. The [upgrade guide](https://docs.usestash.net/operations/upgrade) covers replacing the app container and checking that your records are still accessible.

## Help and contributions

- **Questions, suggestions, and feature requests** go in [GitHub Discussions](https://github.com/bradleyhodges/stash/discussions).
- **Bugs** go in [GitHub Issues](https://github.com/bradleyhodges/stash/issues). Include your Stash version, what you expected to happen, and how to reproduce the problem. Remove account details, balances, and secrets from any logs or screenshots.
- **Contributions** are welcome. Read the [contributing guide](./CONTRIBUTING.md) for the development setup and how to discuss a change before starting work.
- **Suspected vulnerabilities** should be reported privately through the [security policy](./SECURITY.md).

## Licence

Stash is licensed under the [GNU Affero General Public License v3.0](./LICENSE).