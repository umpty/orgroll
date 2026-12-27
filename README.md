<img src=".github/logo.svg" width="72" height="72" alt="">

# orgroll

Shows every repository of a GitHub organization on one page, with live numbers.

Not released yet.

## Install and update

Open <https://umpty.org/orgroll/?org=umpty> and put another organization or user after `org=`. Nothing is installed, and a reload is the update.

For a page of your own, which also shows checks, versions and commits:

1. Fork this repository into your organization.
2. Under Settings, Pages, choose GitHub Actions as the source.
3. Under Actions, allow workflows, open `pages`, enable it and run it.

The page is then at `https://<organization>.github.io/orgroll/`, or under the domain that the organization uses for Pages, and shows that organization. GitHub's button to sync the fork is the update.

To host it elsewhere, unpack `orgroll-v<version>.tar.gz` from the [latest release](https://github.com/umpty/orgroll/releases/latest) and serve the directory in it with any web server. Write the organization into the line `owner` in the head of its `index.html`; without that the page asks for a name. Replace the directory to update, and write the line again. Checks, versions and commits are not in the archive.

## Usage

The page has the totals of all repositories, and a row for each one: what it does, its language, open pull requests and issues, stars and the last push. Click on a column to sort by it, and again to turn the order around. The filter, the search and the order are in the address, so a link shows the same:

```text
https://umpty.org/orgroll/?org=umpty&q=mysql&sort=stars
```

The numbers come from GitHub to your browser, without an account or a token, and are asked again every two minutes while the page is visible. Nobody else is asked for anything, and nothing is counted.

- GitHub answers 60 requests an hour for each network address. The page uses at most half of that for one organization. When others behind the same address used the rest, it keeps the last numbers, says how old they are, and says when it goes on. It does the same a little before the limit.
- Of an organization with more than 1,000 repositories it shows the 1,000 pushed last, and says so.
- With more than 300 open pull requests in total, or when GitHub does not list them, there is one number for pull requests and issues together.

The total of commits leaves out forks, whose commits are mostly those of the original.

Checks, versions and commits need a request for each repository. The workflow `pages` reads them at every merge and by a schedule of every half hour, and publishes them with the page, without a commit. GitHub does not promise that schedule: it starts a run late, sometimes by hours, or leaves it out. Under Actions, `pages`, Run workflow reads them at once. They are shown with their age, and only for the organization that the page belongs to. GitHub stops the schedule of a repository without activity for 60 days: the age then shows it, and enabling the workflow again starts it.

Private repositories never appear. The file with the checks still has the name of a repository that was made private after it was written, until the workflow runs again.

A repository with a `.github/logo.svg` is shown with that picture, and any other with its first letter. The colour is that of the picture of the organization.

## Configuration

On Pages nothing has to be set. Two lines in the head of `index.html` can be:

| Name | Holds |
|---|---|
| `owner` | The organization or user to show, when it is not the one in the address or the one of the repository |
| `shared` | Repositories that serve the others, as `owner/name`, with spaces between them. Templates, `.github` and names that start with `homebrew-` are found by themselves |

The page takes its owner from the first of these that tells: `?org=` in the address, the line `owner`, the name before `.github.io`, the repository that published the page. Without any of them it asks, and only on `localhost` it shows umpty as an example.

## Development

```sh
make setup
make dev
make check
```

Vite builds the site. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
