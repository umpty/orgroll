# Contributing

This project follows the [umpty handbook](https://github.com/umpty/handbook). Read `process.md` there before the first change.

```sh
make check
```

runs the lint, tests and audit of CI. `make fmt` formats, `make dev` serves the site and reloads it on every change. A change is ready when `make check` passes.

## Requirements

- Node 26
- make and jq
- `make setup` installs the rest, with Chromium, Firefox and WebKit in the cache of Playwright. On Linux the browsers also need system libraries: `sudo npx playwright install-deps`

## Deviations

- `BUDGET` is 50: a page that is only read has to be small.
- `.github/workflows/ci.yml` is not synced with the template, because the site is published by `pages.yml`, and `.github/dependabot.yml` is not, because nothing else would keep the actions in it up to date.
- `.github/workflows/tag.yml` and `release.yml` are not synced, because a fork that is synced may not make a release of its own.
- `test/e2e/site.ts` is not synced, because the page asks GitHub. The tests answer from `test/answers`, which was recorded once and cut down to the fields that are read.

## The file of the workflow

`.github/collect.sh dist` writes `dist/data.json` after `make build`. It needs `gh` with a token, `GITHUB_REPOSITORY` and `GITHUB_REPOSITORY_OWNER`. The file in `public/` is empty, and the page then leaves out what it would hold.
