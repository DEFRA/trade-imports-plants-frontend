# trade-imports-plants-frontend

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-plants-frontend&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-plants-frontend)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-plants-frontend&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-plants-frontend)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_trade-imports-plants-frontend&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_trade-imports-plants-frontend)

The frontend for the high-risk plants import notification journey. It runs on
the same obligation and journey platform as the live-animals frontend: a
journey-agnostic engine under `src/server/app/`, with all journey content in
the `high-risk-plants` set beneath it. The set provides the notification
journey from commodity selection through declaration and confirmation.

- [Platform documentation](src/server/app/docs/README.md)
- [High-risk-plants set and journey documentation](src/server/app/sets/high-risk-plants/docs/README.md)
- [Accessible autocomplete guide](src/server/common/components/accessible-autocomplete/README.md)

Run the set's unit suite from the repo root: `npm run test:high-risk-plants`.

## Current state

The high-risk-plants journey is implemented, with a notification dashboard,
a task-list hub, collecting pages and a review and submission flow. The entry
guard sends an unstarted notification to the commodity-type question. See
[The served surface today](src/server/app/sets/high-risk-plants/docs/README.md#the-served-surface-today)
for the registered routes and tasks, and
[Recipe exemplars](src/server/app/sets/high-risk-plants/docs/README.md#recipe-exemplars)
for real features to follow when extending the journey.

Deployed end-to-end tests for this service live in the shared tests repository
`trade-imports-ins-tests`, as its `plants` domain (`tests/plants/`) alongside
`animals`, `animals-admin` and `ins`. See
[Cross-repo test ownership](src/server/app/docs/test-ownership.md).

- [Requirements](#requirements)
- [Server-side caching](#server-side-caching)
- [Redis](#redis)
- [Call counts](#call-counts)
- [Proxy](#proxy)
- [Local development](#local-development)
- [Auth](#authentication-trade-imports-defra-id-stub)
- [Docker](#docker)
- [Lighthouse](#lighthouse)
- [SonarCloud](#sonarcloud)
- [Licence](#licence)

## Requirements

### Node.js

Node 26.15.1 or later, and npm 11.6.2 or later — the floor in `engines`.
`.nvmrc` pins Node 26.15.1.

To use the correct version of Node.js for this application, via nvm:

```bash
cd trade-imports-plants-frontend
nvm use
```

## Server-side caching

We use Catbox for server-side caching. By default the service uses CatboxRedis
when deployed and CatboxMemory for local development. Override with
`SESSION_CACHE_ENGINE`, set to either `redis` or `memory`.

CatboxMemory (`memory`) is _not_ suitable for production use: the cache is not
shared between instances of the service and does not survive a restart.

## Redis

Redis is an in-memory key-value store. Every instance of a service has access to
the same Redis key-value store, similar to how services might have a database.
All frontend services are given a namespaced prefix that matches the service
name, so `my-service` has access to everything in Redis prefixed with
`my-service`.

The client pins the RESP2 protocol. ioredis 6 defaults to RESP3, and RESP2
keeps the session store's AUTH and SELECT handshake unchanged.

## Call counts

For every page request it handles, the service counts the calls that request
made to its journey backend, the times it read the signed-in session record
from the session store, and every call it made to an HTTP dependency, by
dependency and operation (the journey backend included). Commands sent to the
session store are not counted there. A page request is every request except
`GET /health`, `GET /favicon.ico`, the static asset route and `/call-counts`
itself: form posts, redirects, rendered pages and the 404 page all count. A
backend call is one call to the journey backend through `backendFetch`,
counted once even when a refused or slow connection is retried. A session
resolution is one read of the session record by the auth plugin or by the view
context; the session state yar loads is not counted.

A request's counts live in an `AsyncLocalStorage` store. hapi gives no public
hook that runs the whole request inside one async context, so the call-counts
plugin wraps each request's private `_lifecycle` and `_postCycle` methods to run
inside the store, the same way `@defra/hapi-tracing` keeps its trace id. A
view renders outside that async context, so a session resolution is counted
against the request it is read for rather than through the store.

Running totals are kept per route and served at `GET /call-counts`. `DELETE
/call-counts` clears them.

```json
{
  "service": "trade-imports-plants-frontend",
  "since": "2026-10-07T12:00:00.000Z",
  "totals": {
    "pageRequests": 2,
    "backendCalls": 3,
    "sessionResolutions": 4,
    "externalCalls": {
      "plants-backend": { "get-fulfilment": 2, "replace-notification": 1 },
      "address-book": { "list-addresses": 1 }
    }
  },
  "routes": [
    {
      "method": "get",
      "path": "/high-risk-plants/notifications/{id}/origin",
      "pageRequests": 2,
      "backendCalls": 3,
      "sessionResolutions": 4,
      "externalCalls": {
        "plants-backend": { "get-fulfilment": 2, "replace-notification": 1 },
        "address-book": { "list-addresses": 1 }
      }
    }
  ]
}
```

| Variable                       | Default                        | Effect                                                                                                                             |
| ------------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `CALL_COUNTS_ENDPOINT_ENABLED` | `true` locally, `false` on CDP | Serves `GET` and `DELETE /call-counts`, which need no sign-in                                                                      |
| `CALL_COUNTS_METRICS_ENABLED`  | `false` locally, `true` on CDP | Writes one EMF document per page request: `page.request.backend.calls` and `page.request.session.resolutions`, `request.kind=page` |

The performance-test suite reads these counts and reports the ratios; see Call
ratios in the trade-imports-performance-tests README.

## Proxy

When `HTTP_PROXY` is set, `setupProxy` sends every `fetch` and every Wreck
call through it. A `fetch` that needs its own dispatcher, such as one with a
connect timeout, builds it with `createProxyDispatcher` so it takes the same
route:

```javascript
import { createProxyDispatcher } from './src/server/common/helpers/proxy/setup-proxy.js'

const dispatcher = createProxyDispatcher(config.get('httpProxy'), {
  connectTimeout: 2000
})
```

[Outbound proxy](src/server/app/docs/architecture.md#outbound-proxy) says how
each route is wired.

## Local development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

`npm install` installs the pre-commit hook — `postinstall` runs
`npm run setup:husky`. The hook runs `npm run git:pre-commit-hook`: format
check, lint and the unit suite.

### Development

To run the application in `development` mode:

```bash
npm run dev
```

It serves on port 3003.

### Production

To mimic the application running in `production` mode locally:

```bash
npm start
```

### Npm scripts

All available npm scripts are in [package.json](./package.json). To list them:

```bash
npm run
```

The ones you will use most:

```bash
npm run test:high-risk-plants   # the set's own Vitest suite, no coverage
npm test                        # the full Vitest suite with coverage
PORT=3053 npm run test:fit:features
npm run test:fit:journeys
npm run lint                    # JS, template comments, stylesheet and dependency-cruiser
npm run format
npm run fit:start:workspace     # the workspace-backed start, see below
```

`npm run fit:start:workspace` is `fit:start` with
[scripts/check-workspace-stack.js](./scripts/check-workspace-stack.js) chained
ahead of it, so a run against the workspace stack refuses to start when the
stack is down instead of failing later with confusing errors. Plain
`npm run fit:start` — the one the Playwright web server uses — stays
stub-backed and needs no stack.

`npm run lint:arch` runs Dependency Cruiser over `src/server/app` and enforces
the L1–L4 layer rules in `.dependency-cruiser.cjs`. Production code cannot use
test exemptions.

`eslint.config.js` ignores everything `.gitignore` lists, because neostandard
scopes its own `ignores` to its own layers. It gives Playwright specs the
browser globals their `page.evaluate` callbacks use, runs the SonarCloud
quality-gate rules that have ESLint equivalents on `src/server`, and runs the
house rules in `eslint-rules/code-quality.js`. `npm run lint:templates` checks
Nunjucks comments for the same tracking references.

## AUTHENTICATION (trade-imports-defra-id-stub)

For local cross-service development the recommended path is the workspace docker
stack at <https://github.com/DEFRA/trade-imports-workspace> — it stands the stub
up alongside the frontend with the right env wiring; no `/etc/hosts` edits
required.

If running this service standalone against the stub on `localhost:3007`, create
an env file:

```
DEFRA_ID_OIDC_CONFIGURATION_URL=http://localhost:3007/idphub/b2c/b2c_1a_cui_cpdev_signupsigninsfi/.well-known/openid-configuration
DEFRA_ID_CLIENT_ID=8c5e0bd-8223-4908-a5aa-c9c1d7cddaac
DEFRA_ID_CLIENT_SECRET=test_value
DEFRA_ID_SERVICE_ID=aeaa0a80-15f3-48b2-8bd7-0e02874b3d32
DEFRA_ID_POLICY=b2c_1a_cui_cpdev_signupsigninsfi
```

Alternatively set `STUB_MODE=true`, which serves stub data and signs its own
session instead of doing the Defra ID OIDC exchange. Auth is still enforced —
only the external round-trip is bypassed — and the switch is refused in
production. The Playwright suite sets it for its own web server, so
`npm run test:fit` needs no other service running.

### Cookie SameSite settings

| Cookie                       | SameSite         | Set by                                                            |
| ---------------------------- | ---------------- | ----------------------------------------------------------------- |
| Session cookie               | `Strict`         | fixed in the auth plugin                                          |
| Defra ID (Bell) state cookie | `Lax` by default | `DEFRA_ID_STATE_COOKIE_SAME_SITE` (`defraId.stateCookieSameSite`) |

The Defra ID callback is a cross-site, top-level navigation. A `Strict` state cookie is not sent on it, so sign-in fails.

## Docker

### Development image

> [!TIP]
> On Apple Silicon you may need to add `--platform linux/amd64` to the
> `docker build` command, for example
> `docker build --platform=linux/amd64 --no-cache --tag trade-imports-plants-frontend .`

Build:

```bash
docker build --target development --no-cache --tag trade-imports-plants-frontend:development .
```

Run:

```bash
docker run -p 3003:3003 trade-imports-plants-frontend:development
```

### Production image

Build:

```bash
docker build --no-cache --tag trade-imports-plants-frontend .
```

Run:

```bash
docker run -p 3003:3003 trade-imports-plants-frontend
```

### Local stack

This repository carries no compose file of its own. The full local environment
(MongoDB, Floci, Redis, the stubs, and every trade-imports service including
this one) is the workspace stack in
[DEFRA/trade-imports-workspace](https://github.com/DEFRA/trade-imports-workspace):

```bash
# from the workspace root
tim docker up                     # full stack from published images
tim docker dev                    # built from local source under repos/
tim docker up -e plants-frontend  # everything except this service (run it via npm run dev)
```

A cross-repo change must use the **same branch name** in every repository it
touches: the stack probes each repository for a branch-tagged image and falls
back to `:latest` per service, so a mismatched name silently picks up someone
else's image.

## Lighthouse

`npm run lighthouse` seeds its audit targets from the app's own registered
routes, then runs Lighthouse CI against them.

The set registers journey pages, which supply the derived audit URL list. The
[Lighthouse guide](src/server/app/sets/high-risk-plants/docs/lighthouse.md)
covers what each page increment adds, the score floors and the contribution
steps.

## SonarCloud

Instructions for setting up SonarCloud are in
[sonar-project.properties](./sonar-project.properties).

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE
found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and
applications when using this information.

> Contains public sector information licensed under the Open Government license v3
