def outcome:
  if .__typename == "StatusContext" then .state
  elif .status != "COMPLETED" then "PENDING"
  else .conclusion end;
if (.errors // []) != [] or .data.repository.defaultBranchRef.target == null then "unknown"
else
  .data.repository.defaultBranchRef.target.statusCheckRollup.contexts
  | if . == null then "none"
    elif .pageInfo.hasNextPage then "unknown"
    else
      [
        .nodes[]
        | select((.status // "COMPLETED") == "COMPLETED" or .checkSuite.workflowRun.databaseId != $run)
        | outcome
      ]
      | if . == [] then "none"
        elif any(IN("FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE")) then "failing"
        elif any(IN("PENDING", "EXPECTED")) then "running"
        elif all(IN("SUCCESS", "NEUTRAL", "SKIPPED")) then "passing"
        else "unknown" end
    end
end
