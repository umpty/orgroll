<img src=".github/logo.svg" width="72" height="72" alt="">

# orgroll

Shows every repository of a GitHub organization on one page, with live numbers.

Not released yet.

## Install and update

Open <https://umpty.github.io/orgroll/>. A reload is the update.

To host it yourself, unpack `orgroll-v<version>.tar.gz` from the [latest release](https://github.com/umpty/orgroll/releases/latest) and serve the directory in it with any web server. Replace the directory to update.

## Usage

Type a name. The page greets it, and remembers it in the browser.

## Development

```sh
make setup
make dev
make check
```

Vite builds the site. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
