def checks:
  if . == null then "none"
  elif .state == "SUCCESS" then "passing"
  elif .state == "FAILURE" or .state == "ERROR" then "failing"
  elif .state == "PENDING" or .state == "EXPECTED" then "running"
  else "unknown" end;
def mark:
  if . == null then false
  elif (.text | type) == "string" and .byteSize <= 8192 then .text
  else true end;
{
  version: 1,
  owner: .[0].data.repositoryOwner.login,
  at: $at,
  repositories: (
    [
      .[] | ([.errors[]? | .path? // [] | map(tostring) | join("/")]) as $refused
      | .data.repositoryOwner.repositories.nodes | to_entries[]
      | "repositoryOwner/repositories/nodes/\(.key)/" as $path
      | .value | select(. != null and .isPrivate == false and .visibility == "PUBLIC")
      | ([$refused[] | select(startswith($path))] | length > 0) as $unsure
      | {
          key: .name,
          value: {
            version: (.latestRelease.tagName // ""),
            commits: .defaultBranchRef.target.history.totalCount,
            checks: (if $unsure then "unknown" else .defaultBranchRef.target.statusCheckRollup | checks end),
            mark: (.mark | mark)
          }
        }
    ] | from_entries
  )
}
| ($repository | split("/")) as [$owner, $name]
| if ($owner | ascii_downcase) == (.owner | ascii_downcase) and .repositories[$name] != null
  then .repositories[$name].checks = $own
  else . end
