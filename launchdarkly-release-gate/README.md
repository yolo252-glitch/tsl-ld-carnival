# LaunchDarkly release gate

Two skills that keep feature flags safe:

- `flag-risky-change`: an agent uses it to merge risky work switched off, and to
  check the flag's real state before merge and before rollout.
- `check-live-flags`: the `weekly-flag-check` schedule in `tessl.json` runs it every
  Monday at 08:00 Toronto time. It files an issue for any flag that is missing or
  unsafe, and never changes code or flags.

The schedule needs a Tessl environment called `launchdarkly-check`, with GitHub
access set to write and a LaunchDarkly Reader token in
`LAUNCHDARKLY_ACCESS_TOKEN`. Never put the token in this repository.
