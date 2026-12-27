#!/usr/bin/env bash
# Writes what the page cannot ask by itself into a site that was just built.
set -euo pipefail

site=$1
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pages=40

fail() {
  echo "::error::$1" >&2
  exit 1
}

if ! address=$(gh api "repos/$GITHUB_REPOSITORY/pages" --jq .html_url) || [ -z "$address" ]; then
  fail "Pages is off. Choose GitHub Actions under Settings, Pages, Source, and run this again"
fi
path=/$(cut -d / -f 4- <<< "${address%/}/")
if ! [[ $path =~ ^/([A-Za-z0-9._-]+/)*$ ]]; then
  fail "Pages has an unexpected address: $address"
fi
sed -i.old -E "s#<base href=\"[^\"]*\"#<base href=\"$path\"#" "$site/404.html"
rm "$site/404.html.old"

owner=$(sed -nE 's/.*<meta name="owner" content="([^"]*)".*/\1/p' "$site/index.html")
owner=${owner:-$GITHUB_REPOSITORY_OWNER}

ask() {
  local try
  for try in 1 2 3; do
    # One refused field makes gh fail, and the rest of the answer is still good.
    gh api graphql -f owner="$owner" -F query=@"$here/collect.graphql" "$@" > "$work/answer" 2> "$work/problem" || true
    if jq -e '.data.repositoryOwner.repositories.nodes | type == "array"' "$work/answer" > /dev/null 2>&1; then
      return
    fi
    sleep "$((try * ${PAUSE:-5}))"
  done
  cat "$work/problem" >&2
  fail "GitHub did not list the repositories of $owner"
}

: > "$work/answers"
ask
for ((page = 1; page <= pages; page++)); do
  cat "$work/answer" >> "$work/answers"
  after=$(jq -r '.data.repositoryOwner.repositories.pageInfo | if .hasNextPage then .endCursor else "" end' "$work/answer")
  if [ -z "$after" ] || [ "$page" = "$pages" ]; then
    break
  fi
  ask -f after="$after"
done

# This program runs in a check of the commit it asks about, which would make that commit unfinished.
gh api graphql -f owner="${GITHUB_REPOSITORY%%/*}" -f name="${GITHUB_REPOSITORY#*/}" -F query=@"$here/own.graphql" > "$work/own" 2> /dev/null || true
own=$(jq -r --argjson run "${GITHUB_RUN_ID:-0}" -f "$here/own.jq" "$work/own" 2> /dev/null) || own=unknown

jq -s --arg repository "$GITHUB_REPOSITORY" --arg own "${own:-unknown}" --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" -f "$here/collect.jq" "$work/answers" > "$work/data.json"
jq -r '"\(.owner): \(.repositories | length) repositories"' "$work/data.json"
mv "$work/data.json" "$site/data.json"
chmod 644 "$site/data.json"
