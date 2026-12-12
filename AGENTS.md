# GLUniverse Dice

- Preserve Dice So Nice's public API and namespaces. Limit upstream edits to a marked import and call per `FORK.md` and record touched files there in the same commit. Keep `module/glu/index.js` first in `module/main.js`. Use `MODULE_ID` for asset paths and sockets.
- Change both physics workers and `tests/workerContract.test.mjs` together. Keep Rapier independent of GLUniverse. Check rendering, sockets and UI in running Foundry.
- Keep assets, credits and copyright notices intact. Use only AGPL-compatible code. See `CREDITS.md` for permissions.
- Public fork. Use PRs to `origin/main`. Leave `upstream-master` and the upstream remote untouched.
- For Foundry setup, throw flow and units see `DEVELOPMENT.md`.
