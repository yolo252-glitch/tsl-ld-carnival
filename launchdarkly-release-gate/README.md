# LaunchDarkly release gate

Two skills that keep feature flags safe:

- `flag-risky-change`: an agent uses it to merge risky work switched off, and to
  check the flag's real state before merge and before rollout.
- `check-live-flags`: the `weekly-flag-check` schedule in `tessl.json` runs it every
  Monday at 08:00 Toronto time. It files an issue for any flag that is missing or
  unsafe, and never changes code or flags.

Both run the same read-only check, `check-flag-state.mjs`. Before a rollout, it blocks
a flag whose default rule or targeting rules open the feature to more than 10% of the
people they match. A person can approve a targeting rule by giving its name and
who it matches, for example `Beta testers where group is one of beta-testers`. If the
live rule matches anyone else, or has extra or missing conditions, the check blocks it
and says what changed. It also counts individually targeted users, and can check flags with a
set list of values as well as on/off flags. Its tests are in `tests/`, and never call
LaunchDarkly.

For the weekly check, approved rules and lists of values go in the schedule's
instructions in `tessl.json`, so every change to them is reviewed.

The schedule needs a Tessl environment called `launchdarkly-check`, with GitHub
access set to write and a LaunchDarkly Reader token in
`LAUNCHDARKLY_ACCESS_TOKEN`. Never put the token in this repository.
