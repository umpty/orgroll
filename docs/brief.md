# Brief

| Field | Value |
|---|---|
| Size | tool |
| Blueprint | [site.md](https://github.com/umpty/handbook/blob/main/blueprints/site.md) |
| Stack | web |
| Owner | ssl |

## Problem

An organization with many repositories has no place that shows all of them at once with how they are doing. GitHub shows thirty on a page, without totals, versions or the state of the checks.

## Users

People who run an organization on GitHub, or are responsible for one, and visitors who want to know what is there. They know GitHub and do not want to set up a server or make a token.

## Prior art

| Tool | Used or read | Gets right | Gets wrong | We take |
|---|---|---|---|---|
| The repositories page of GitHub | Used | Always there, always right. Filters, search | Thirty on a page. No totals except their number, no version, no state of the checks | The filters for forks and archived ones |
| [org-metrics-dashboard](https://github.com/github-community-projects/org-metrics-dashboard) | Read | Runs on Pages. License, issues, pull requests and response times | Needs a personal token as a secret and a configuration file. Its numbers are those of the last run | Publishing from a workflow |
| [github-repositories-dashboard](https://github.com/camptocamp/github-repositories-dashboard) | Read | Asks GitHub from the browser. The organization is in the address | Its sign in needs a script on a server | `?org=` |
| [statusboard](https://github.com/pkgjs/statusboard) | Read | A board for a community on Pages | Calls itself unfinished | Nothing |

None of the last three was run: they need a token, a sign in or a build for one organization, and the owner asked for this project whatever exists.

## What makes this one worth using

1. It works for any organization by changing the address, and for your own by forking it. There is no token, no configuration and no server.
2. The numbers are those of now, and what is older says how old it is.

## Stack

Static files, because everything it needs is in the browser and in the public interface of GitHub ([stack.md](https://github.com/umpty/handbook/blob/main/stack.md), step 1). No package ships. The file of the workflow is made with bash, `gh` and `jq`, which every worker has.

## Scope

- Totals, filters, search and order for up to 1,000 public repositories of an organization or user.
- Live numbers within the limit of GitHub for visitors without an account.
- Checks, versions and commits from a workflow, without a commit for each time.
- Light and dark, from 320 pixels wide.

## Non goals

- Private repositories, signing in, or a token in the browser.
- History, charts, people and rankings.
- Other hosts than github.com.

## Updates

A reload is the update of the page. A fork is synced with the button of GitHub. The browser keeps the last numbers of three owners under `orgroll:numbers:` with a version. They are a copy of what GitHub says, so an older format is dropped and not migrated.

## Budgets

| Budget | Target | Measured by |
|---|---|---|
| Size of the site, compressed, without the pictures | under 50 kB | `make lint` |
| Requests that count for one owner, page left open | at most 31 in the first hour | `test/unit/refresh.test.ts` |

## Entry points

- **The address.** `?org=` has to look like a login before it becomes part of a request. The filter and the order come from fixed lists. The search is only compared.
- **Answers of GitHub.** Names, descriptions and topics are text of strangers. Each value is checked for its type and size, control characters and marks that turn text around are removed, and the page is made from elements and text. Links are made from the checked name and never taken from an answer.
- **Pictures.** They are shown as an image, in which scripts do not run and nothing else is loaded. The pictures in the file of the workflow stay inside that file: as files of the site they could be opened as a page of the same origin.
- **The file of the workflow.** The workflow asks for public repositories only, leaves out what does not say that it is public, and the page only adds to repositories that GitHub shows to a visitor without an account. A check that the token may not read is unknown and not passing.
- **Storage in the browser.** It is shared with other pages of the same address, so it is checked like an answer.

The policy of the page allows scripts from the site alone, and requests to the site and to GitHub alone.

## Deviations

- `pages.yml` publishes the site in place of the deploy job of the template, at every merge and by a schedule of every half hour, because the file with the checks is part of what is published. GitHub starts the schedules of this organization late: the daily one of `umpty/.github` came about seven hours after its time on four days in December 2026. No other trigger works without a stored token, so the page shows the age instead of a promise. It builds the commit that the checks passed on once more.
- A fork does not run the checks of umpty and makes no tags or releases: `ci.yml` and `tag.yml` stop there, and `fork.yml` publishes at every sync.
- The page has no canonical address: a fork would name the page of somebody else.
- `test/e2e/site.ts` belongs to this project. It allows requests to GitHub, which it answers from recorded answers.

## Done

- The page of umpty is on its own Pages, with checks, versions and commits.
- Another organization works by address only: shown with `?org=` for a few small and large ones, and with a test that opens the site as `<owner>.github.io`.
- At the limit of GitHub, without a connection and for a name that does not exist, the page says what is the matter, and the numbers it already has stay with their age.
- No private repository gets into the file, shown by a test with a token that sees one.
