# Capsule Tests (`tests/`)

Run all capsule tests from the capsule root (`projects/corporate/properworks`):

```bash
node --test tests/capsule-paths.test.mjs tests/server-routes.test.mjs tests/standalone-contract.test.mjs
```

- `capsule-paths.test.mjs`: Verifies required SAFRS structure and preserved template assets.
- `server-routes.test.mjs`: Verifies all 8 HTML routes, static assets, MP4 Range streaming, 3 JSON GET fixtures, 2 validated POST form endpoints, and path-traversal guards.
- `standalone-contract.test.mjs`: Verifies `project.contract.json`, `package.json`, pinned `Dockerfile`, deterministic `dist/` build, built-server HTTP smoke, and tamper detection in `deploy-dry-run.mjs`.
