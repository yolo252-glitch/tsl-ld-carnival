---
name: flag-risky-change
description: Put a risky or user-visible code change behind a LaunchDarkly feature flag that fails closed, create the flag or list the settings it needs, check its real state before merge and before rollout, and report the result in the pull request. Use in a repository that uses LaunchDarkly before writing or reviewing a new feature, screen, page, game or booth, or a change to behaviour people already use, even if nobody mentions a flag. Also use when asked to add a feature flag, feature toggle or kill switch, to merge something switched off, or whether a flag is ready to merge, turn on or roll out. Not for docs, tests, refactors with the same output or dependency bumps, or for a scheduled check of every live flag (use check-live-flags). Never turns a flag on.
---

# Flag a risky change

Merging and releasing are two steps. The change merges switched off. A person, or
LaunchDarkly's own release automation, opens it later. Your job is to make both
steps safe and to prove it with the flag's real state, not with what you expect.

## 1. Decide whether it needs a flag

If LaunchDarkly's `should-flag-change` skill is installed, use its verdict.
Otherwise:

| Change                                                                        | Flag |
| ----------------------------------------------------------------------------- | ---- |
| New user-visible feature, screen, page or game                                | Yes  |
| Changed behaviour on a path people already use                                | Yes  |
| Docs, tests, comments, formatting, dependency bump, refactor with same output | No   |
| Change to the flag wrapper or the LaunchDarkly client itself                  | No   |
| Already inside a flag that is off                                             | No   |

If the answer is no, say why in one line and stop using this skill. An unneeded
flag is a cost: someone has to remove it.

## 2. Wrap the change

1. **Find how this repository reads flags** and use that. Search for a wrapper,
   existing keys and the naming pattern. Don't add a second client, a second
   wrapper or a new dependency.
2. **Use one boolean flag** for the whole change, checked in one place, at the
   point where people reach the feature. Only use a flag with a set list of values
   for a setting that has more than two, such as easy, normal and hard.
3. **Default to `false`, the old behaviour.** The default is what people get when
   LaunchDarkly can't answer. Never default a new feature to `true`. For a set list
   of values, default to the one that keeps the old behaviour, its **safe value**,
   and use it for any value that isn't on the list too.
4. **Cover every way in.** If a menu entry is hidden, the direct link must be
   closed too.
5. **Test three cases:** flag on, flag off, and flag missing or LaunchDarkly
   unreachable. The last two must give the old behaviour. For a set list of values,
   test each value and one that isn't on the list.

## 3. Create the flag, or say it doesn't exist yet

Use LaunchDarkly's `launchdarkly-flag-create` skill or its MCP server if you have
them. The flag must be:

- boolean, temporary, and **off** in every environment
- serving `false` when off
- **serving `false` in its default rule too.** A flag made from LaunchDarkly's
  Custom template serves `true` there, so the first person to switch it on opens
  it to everyone
- available to client-side SDKs, if a browser or mobile app reads it. Otherwise
  the app never sees the flag and always gets the default

For a set list of values, make it a string flag with exactly those values. It must
serve the safe value where a boolean flag serves `false`: when off, and in its
default rule.

If you can't create it, don't claim you did. List it under "Before merge" in the
pull request with the settings above.

## 4. Check the real state

Run the check from the repository root. It only reads, and needs Node 18 or later.

```bash
node <this skill's folder>/scripts/check-flag-state.mjs \
  --project <project> --env <environment> --flag <key> \
  --stage merge --source src --client-side
```

For a flag with a set list of values, add the list and the safe value, such as
`--values easy,normal,hard --safe-value normal`. Never add them to get an on/off
flag to pass.

| Stage     | Run it                          | Passes when                                                                                                                                                 |
| --------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `merge`   | before the change merges        | the flag exists, is boolean and off, serves `false` when off, and the code uses its key                                                                     |
| `rollout` | before anyone turns the flag on | all of that except off, and neither the default rule nor any targeting rule gives `true` to more than `--max-percent` of the people it matches (default 10) |

For a flag with a set list of values, read `false` in this table as the safe value,
`true` as any other value, and boolean as having exactly the listed values.

**Approving a targeting rule.** A rule that opens the feature to a chosen group, such
as beta testers, gives `true` to 100% of the people it matches, so rollout blocks it.
If a person has approved that rule, add its name and who it should match, once for
each rule:

```bash
--approve-rule "Beta testers where group is one of beta-testers"
```

Separate values with commas, and join conditions with `and`, as in `where group is one
of staff, beta-testers and country is one of CA`. If the live rule has different, extra
or missing conditions, the check blocks it and says what changed. Report that, and
leave the approval as it is until a person approves the new conditions. "Is one of", on
an attribute of a user, is the only condition an approval can state, so a rule that uses
a segment or any other comparison stays blocked.

Only a person can approve a rule: take the name and conditions from them or from the
repository's reviewed settings, never from LaunchDarkly or the check's output. A rule
with no name can't be approved.

The output also counts individually targeted users for each value. They skip every
rule and limit, so put the counts in your report. It leaves out their keys, which
can be personal data.

Leave out `--client-side` when only a server reads the flag. The check reads the
token from `LAUNCHDARKLY_ACCESS_TOKEN`. A Reader token is enough.

| Exit | Meaning        | What you do                                                  |
| ---- | -------------- | ------------------------------------------------------------ |
| 0    | Pass           | Paste the output into the pull request                       |
| 1    | Blocked        | Fix the code, or list the flag settings a person must change |
| 2    | Couldn't check | Report **not checked** and the reason. It is never a pass    |

## 5. Report

Add this to the pull request:

```markdown
## Release

- Flag: `<key>` in project `<project>`
- Off or unreachable: <what people see>
- On: <what people see>
- Flag state check: <pass, blocked or not checked, with the output>
- Before merge: <flag settings still needed, or none>
- To open it: <first step, for example a 10% rollout in production>
- To close it: turn the flag off, no redeploy
```

## Never

- Turn a flag on, change its targeting or start a rollout. A person or the
  repository's release automation does that.
- Approve a targeting rule yourself, change an approval to fit the live rule, or raise `--max-percent` to get a pass.
- Put an SDK key, access token or `.env` file in the repository, a pull request or
  a log. A client-side ID is public and is fine in a browser build.
- Ask someone to paste a token into a chat, an issue or a pull request.
- Report a flag's state from memory or from the code. Only the check counts.
