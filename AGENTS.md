<!-- clank-right
languages = []
checks    = []

[extra]
environment = "npm is a stub on this machine; use pnpm, npx, or bun."
code_conventions = "This repository is a fork of upstream single-file-core, which changes almost daily: where the rules above differ from the surrounding upstream code (camelCase names, sparse comments, tabs and double quotes), follow the upstream code, so that upstream changes keep merging cleanly."
checks = "`../SingleFile` bundles this checkout, linked as `single-file-core`; when an entry point or the module layout changes, check that its `./build.sh` still builds. Install with `pnpm install --config.resolution-mode=lowest-direct --config.lockfile=false` (the tests pin happy-dom 20.14.5), then run:\n\n\tdeno run --allow-read --allow-run test/run.js\n\tpnpm exec eslint ."
-->
