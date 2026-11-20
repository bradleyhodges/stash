# Startup page

This is the page the core server serves while Stash starts. It works before Next,
the database, or migrations are ready. All assets are embedded in a single document.

## Customize

- `content.ts`: title, description, task labels, note and footer.
- `page.tsx`: layout and markup, using ordinary React/TSX.
- `styles.css`: colors, spacing, typography, dark mode and motion. Start with the
  `--startup-*` variables at the top. Dark-mode colors have their own overrides.
- `brand-logo.tsx` and `favicon.svg`: branding, embedded without network requests.
- `startup-client.ts`: polling, progress, reconnects and opening the current URL
  when the real server reports readiness.

Keep the task IDs and status element IDs when changing markup. They connect the
page to `/_core/startup/status`. Use CSS classes rather than inline style attributes:
this page intentionally has a strict Content Security Policy.

## Preview without starting Stash

From `apps/server`:

```sh
pnpm preview:startup
```

Open http://127.0.0.1:6355, edit the source, then refresh to rebuild. No database or
web server is started. This loopback-only preview uses clearly simulated status:

- `/?state=pending`: no work has started.
- `/`: connecting to the database.
- `/?state=migrations`: progress and an estimated remaining time.
- `/?state=retry`: a task waiting to retry.
- `/?state=maintenance`: maintenance messaging in an already open startup page.
- `/?state=offline`: connection failure and automatic retry.

Use your browser's appearance and reduced-motion settings to inspect those modes.
Set `STARTUP_PREVIEW_PORT` to change the preview port.

## Build and run

```sh
pnpm build:startup
```

This writes `out/startup/index.html` and `out/startup/page.json`. The latter contains
the HTML and its exact script/style CSP hashes. Both files are generated and ignored
by Git. The build uses esbuild and React static rendering; it does not run Next or
ship React to the browser. Use local, synchronous components without hooks or
framework providers. This standalone page uses its own small stylesheet so it can
render while the main design system and web app are unavailable.

`pnpm build`, `pnpm dev`, `pnpm test` and `pnpm typecheck` build the page automatically.
The production server bundles the HTML and policy into `dist`; deployment needs no
extra startup asset directory or development dependencies. After editing startup
files during normal development, restart `pnpm dev`. For production, rebuild and
restart the server. Running only `build:startup` does not replace a running process.

The previous web-app `/startup` prototype has moved here: use this preview to see
the same document and security policy that the core server actually serves.

## Validation

```sh
pnpm typecheck
pnpm test
pnpm build
```

Focused checks after building:

```sh
node --test tests/startup-build.test.mjs tests/startup-client.test.mjs
node --import tsx --conditions=react-server --test tests/startup.test.ts
```
