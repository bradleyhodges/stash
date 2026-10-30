# Full container recovery verification

Verified on 2026-10-30 after recovery orchestration fad49d9, signed-session fencing fddc838, archive cap 4dd448a and confirmed Pro branding 32962bd. This completes the real backup/restore packaging check, not the entire October goal.

`docker/smoke.mjs` now creates a synthetic administrator with a real password hash, precise financial data and binary storage; runs the native encrypted backup through the actual scheduler/maintenance barrier; starts a fresh destination with a different deployment encryption key; and streams the archive through the public first-run recovery endpoints. It checks restored rows/files, setup closure, original-password sign-in, and rejection of pre-restore signed cookies by both core and Next authentication even when AUTH_SECRET is reused. The fresh session remains valid after a container restart, while old cookies remain rejected.

The script uses random Compose project names, ports and volumes, redacts generated secrets, and removes only its disposable resources in `finally`. No existing application database, real provider credentials or notification recipients participate.

Validation actually run:

- Production Docker build with APP_COMMIT=32c065611b8ca1de83b2b917c54c775255a3bac9 passed, including Next compilation/TypeScript and the packaged core. Local image `stash:october-platform`, manifest sha256:3e1c20048ecf9cc5d08681c528b64e58139d77e10e070874057d8f7212a00bc6. Nothing was published.
- `node docker/smoke.mjs stash:october-platform` passed all four phases: fresh migrations/restricted role/route boundaries; encrypted backup/download/supervised restart; persistent database/checksums/credentials/archive; full streamed restore/sign-in/session fencing/restart.
- `pnpm lint:biome --check docker/smoke.mjs` reported zero findings.
- Independent review approved the smoke extension; the additional old-cookie check against Next authentication passed in the final run.

The build context included pre-existing user CSS/font work; those files are not part of this commit. Full web/server suites and browser checks are recorded separately. The live hosted notification adapter and final requirement audit remain open.
