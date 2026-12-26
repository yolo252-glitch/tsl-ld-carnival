# Open and close booths with LaunchDarkly

This is a self-serve guide for anyone new to LaunchDarkly. You use your own
LaunchDarkly account and your own fork to open a carnival booth with a
**feature flag**: a setting you change in LaunchDarkly that changes the running
app, with no new code and no redeploy. Then Tessl checks your flags for you.

| Part                                 | What you'll do                                               |
| ------------------------------------ | ------------------------------------------------------------ |
| [Start](#start)                      | Set up your fork, LaunchDarkly and `tessl.json`              |
| [Part 1](#part-1-see-it-work)        | Connect the carnival, and watch a booth open and close       |
| [Part 2](#part-2-go-further)         | Open a game for beta testers only, and change a game's speed |
| [Part 3](#part-3-let-tessl-check-it) | Break a rule on purpose, and see Tessl catch it              |

Stop after any part: each one leaves your flags safe. Stuck? Go to
[If something goes wrong](#if-something-goes-wrong).

**If you're a coding agent,** take the person through one step at a time, and
check each **Done when** with them. They make every change in LaunchDarkly
themselves. Never ask for a token, in the chat or in a file.

## Before you start

- **Your own fork, cloned to your laptop.** Fork the repository you're reading
  this in. Your copy needs `src/launchdarkly.ts` and `src/games/ring-toss/`. If
  they're missing, you forked a version without LaunchDarkly.
- **git, Node 22.13 or later, and the [GitHub CLI](https://cli.github.com),**
  logged in with `gh auth login`.
- **For Part 3, a factory on your fork.** The core path of the
  [agent path](agent.md) or the [browser path](browser.md) sets one up, and
  gives the Tessl GitHub App access to your fork. You also need the Tessl CLI,
  logged in with `tessl login`.

## Start

### Step 1: Set up your fork

**Do:** open your coding agent in your clone and type:

> Set up my fork

It turns on Issues, Actions and Pages, and locks your fork down. No coding agent?
Follow the steps by hand in [Set up your fork](../README.md#set-up-your-fork).

**Done when:** your Pages link opens the carnival, and your fork has an
**Issues** tab.

### Step 2: Get a LaunchDarkly account

**Learn:** a LaunchDarkly **project** holds your flags. Each project has
**environments**, and a new account starts with two: **Test** and
**Production**. Both have the same flags, but each has its own settings for them.

**Your trial can expire.** A new account starts as a
[14-day trial](https://launchdarkly.com/docs/home/getting-started#1-sign-up-for-a-free-trial),
then moves to the free Developer plan, which has lower limits and fewer features.
See [plans](https://launchdarkly.com/docs/home/account/plans).

**Do:**

1. [Sign up](https://app.launchdarkly.com/signup), or sign in to the account you
   have.
2. Click the **gear** icon in the left sidebar, then **All projects**. The
   project key is under each project's name. Note the key of the one you'll use:
   on a new account it's `default`.

**Done when:** you know your project key. If it isn't `default`, read
[Use a different project key](#use-a-different-project-key) before you go on.

### Step 3: Point `tessl.json` at your workspace

**Learn:** the `name` in `tessl.json` says which Tessl workspace and project the
file belongs to, as `<workspace>/<project>`. Your fork came with somebody else's
workspace in it. Until you change it, Tessl can't run Part 3's check for you.

Only doing Parts 1 and 2? Skip this step.

**Do:**

1. Find your workspace's name with `tessl workspace list`.
2. Make a branch: `git switch -c use-my-workspace`.
3. In `tessl.json`, change the part of `name` before the slash:

   ```json
   "name": "<your-workspace>/tessl-carnival",
   ```

4. If your LaunchDarkly project key isn't `default`, change it in the same file
   now: see [Use a different project key](#use-a-different-project-key).
5. Run `tessl project create`. It links your fork to its Tessl project, or
   creates one if there isn't one yet. It may update `name` to match.
6. Run `tessl loop validate`. A warning that the `launchdarkly-check`
   environment doesn't exist is fine: you create it in Part 3.
7. Commit `tessl.json`, open a pull request **on your own fork**, and merge it.
   Tessl only reads the copy on `main`.

The file has a schedule that runs the check every Monday at 08:00 Toronto time.
It can't start until you create its environment in Part 3.

**Done when:** `weekly-flag-check` is on your project's **Loops** tab in the
Tessl app.

## Part 1: See it work

### Step 1: Connect the carnival

**Learn:** the carnival finds your flags with a **client-side ID**. It's public by
design, so it can ship in a web page. LaunchDarkly has several values that are
easy to mix up:

| Value               | Looks like                               | Use it here?                                  |
| ------------------- | ---------------------------------------- | --------------------------------------------- |
| **Client-side ID**  | Letters and numbers, no dashes or prefix | **Yes**                                       |
| **SDK key**         | Starts with `sdk-`                       | No. It's a secret, for servers                |
| **Mobile key**      | Starts with `mob-`                       | No                                            |
| **Environment key** | A short name, such as `test`             | Not to connect. It only names the environment |

**Do:**

1. In LaunchDarkly, click the **gear** icon, then **SDK keys** under "Security".
2. Pick your project and the **Test** environment. Check it says Test: Production
   has a different ID, and with that one your changes in Test would do nothing.
3. Copy the **client-side ID**.
4. In the top folder of your clone, open or create `.env.local`, and add one line:

   ```text
   VITE_LD_CLIENT_SIDE_ID=<your client-side ID>
   ```

   Keep `VITE_LD_CLIENT_SIDE_ID=` in front. The ID on its own does nothing. Git
   ignores this file.

5. Start the carnival. If it's already running, stop it with Ctrl+C first,
   because it reads `.env.local` when it starts:

   ```bash
   npm ci
   npm run dev
   ```

6. Open `http://localhost:5173` and turn on **Pretend to be a beta tester**, then
   turn it off again.

**Done when:** the switch works, with no message under it. "Set up LaunchDarkly
to use this" means the ID wasn't read. "LaunchDarkly hasn't answered" usually
means it's the wrong value.

### Step 2: Create `release-ring-toss` safely

**Learn:** two settings decide what most people get:

- The **off variation** is what everyone gets while the flag is **off**.
- The **default rule** is what people get while it's **on**, unless another rule
  matches them.

LaunchDarkly gives a new on/off flag a default rule of `true`. Turning that flag
on opens the game to everyone at once, so you set it to `false` first.

**Do:**

1. In LaunchDarkly, click **+** in the left sidebar and choose **Flag**.
2. Name it `Release Ring Toss`, and check that the key is exactly
   `release-ring-toss`. You can't change a key later.
3. Keep **Custom**, and choose **Boolean** variations.
4. Set both default variations, on and off, to `false`.
5. Make sure the flag is available to SDKs that use a **client-side ID**. If it
   isn't, the browser can't see it.
6. Click **Create flag**.
7. On the **Targeting** tab, check the flag in **Test** and then **Production**.
   If you can't see an environment, click **+** next to the environment tabs. In
   each one, click **View targeting rules** if the rules are hidden, and read the
   **Default rule**.

**"Off, serving false" doesn't mean safe.** It only tells you what people get
now. The default rule tells you what they'd get if somebody turned the flag on.

**Done when:** in Test **and** Production, the flag is off, the off variation is
`false` and the default rule serves `false`.

### Step 3: Watch the booth open and close

Do all of this in **Test**, with the carnival open beside LaunchDarkly. Nothing
changes until you click **Review and save**, then **Save changes**.

1. Walk up to Ring Toss. Its card says **Closed by flag** `release-ring-toss`.
2. Turn the flag **On** and save. The booth stays closed, because the default rule
   serves `false`.
3. Under **Default rule**, click **Edit**, choose `true` and save. The booth opens
   within seconds, with no reload. Play a round.
4. Turn the flag **Off** and save. The booth closes.
5. **Put it back.** The default rule still serves `true`, so the next person to
   turn the flag on would open the game to everyone. Click **View targeting
   rules**, set the default rule to `false` and save.

**Done when:** you've seen the booth open and close, and in Test the flag is off
with a default rule of `false`.

## Part 2: Go further

### Step 1: Open Ring Toss for beta testers only

**Learn:** a **targeting rule** gives some people a different value. The
carnival's switch, **Pretend to be a beta tester**, tells LaunchDarkly that this
visitor's `group` is `beta-testers`. Your rule looks for that. The rule's name and
its value look alike, but they aren't the same thing:

| Setting       | Type exactly   | What it's for                            |
| ------------- | -------------- | ---------------------------------------- |
| **Rule name** | `Beta testers` | A label. Tessl's check looks for it      |
| **Attribute** | `group`        | What the rule looks at                   |
| **Value**     | `beta-testers` | What the carnival sends. It has to match |

**Do:** on `release-ring-toss`, in **Test**:

1. Click **View targeting rules** if the rules are hidden, then **+**, then
   **Build a custom rule**.
2. Name the rule `Beta testers`.
3. Set **Context kind** to **user**.
4. In **Attribute**, choose `group`. **If it isn't in the list, type `group` and
   press Tab.** The list only shows what LaunchDarkly has seen so far.
5. Set the operator to **is one of**, and the value to `beta-testers`. If it isn't
   in the list, type it and press Tab.
6. Set the rule to serve `true`. Leave the default rule on `false`.
7. **Turn the flag On.** Rules do nothing while a flag is off.
8. Click **Review and save**, check the changes, then **Save changes**.

Now try it. In the carnival, turn **Pretend to be a beta tester** on and off.

**You only changed Test.** Production still has no rule, and its flag is still
off. That's what you want here. If your deployed carnival uses Production's ID and
you want the same there, repeat these steps in Production.

**Done when:** Ring Toss opens with the switch on and closes with it off.

### Step 2: Change the water cannon's speed

**Learn:** a flag can also hold a value from a list. `water-cannon-speed` is
`easy`, `normal` or `hard`. LaunchDarkly makes the **first** variation the default
rule, so here a new flag would serve `easy` as soon as it's on.

**Do:**

1. Create a flag as before, with the key `water-cannon-speed`. This time choose
   **String** variations.
2. Click **+** to add a third variation, and set the values to `easy`, `normal`
   and `hard`, all lowercase.
3. Set both default variations, on and off, to `normal`.
4. Make it available to SDKs that use a **client-side ID**, and create it.
5. Check the default rule in **Test** and **Production**, as you did for Ring
   Toss. **"Off, serving normal" isn't enough:** the default rule has to say
   `normal` too.
6. In **Test**, set the default rule to `hard`, turn the flag **On** and save.
7. In the carnival, start a new round of the water cannon. The targets move
   faster and score more. A round keeps the speed it had at its first shot, so a
   round you've already started won't change.
8. **Put it back:** set the default rule to `normal`, turn the flag **Off** and
   save.

**Done when:** you've played a hard round, and in Test **and** Production the flag
is off with a default rule of `normal`.

## Part 3: Let Tessl check it

Anyone with access can change a flag, and no pull request shows it. The
`weekly-flag-check` loop reads your flags in Test and Production, and files a
GitHub issue for any that's unsafe. It never changes a flag. You need
[Start, step 3](#step-3-point-tessljson-at-your-workspace) merged first. Each run
uses Tessl credits.

### Step 1: Create a Reader token

**Learn:** the check needs a LaunchDarkly **API access token**. Unlike the
client-side ID, it's a secret. The **Reader** role can look but not change
anything.

**Do:**

1. In LaunchDarkly, click the **gear** icon, then **Authorization**, then **Create
   token**.
2. Name it `tessl-flag-check`, and set **Role** to **Reader**.
3. Leave the service token box unchecked, and click **Save token**.
4. Copy the token now, because LaunchDarkly shows it once. Go straight to the next
   step, or keep it in a password manager.

**The token goes in one place: the Tessl environment in the next step.** Never
paste it into a chat, a coding agent, an issue, `.env.local` or any other file in
the repository.

**Done when:** the token is in the list with the Reader role, and you've copied it.

### Step 2: Create the `launchdarkly-check` environment

**Learn:** a Tessl **environment** holds the secrets a loop runs with. It isn't the
same thing as a LaunchDarkly environment such as Test. Anyone who can start runs
in your project can use its secrets, which is one more reason for a Reader token.

**Do:** use the Tessl app, so the token never touches a file. You need to be an
admin of your Tessl organization.

1. Open your organization's **Settings → Environments** and click **Create
   environment**.
2. Name it exactly `launchdarkly-check`.
3. Add a variable called `LAUNCHDARKLY_ACCESS_TOKEN`, and paste the token as its
   value.
4. Set **GitHub access** to **Write**. The check needs it to file issues.
5. Save. Then, under **Bound projects**, click **Bind a project** and choose your
   carnival. A new environment isn't bound to any project, and the loop can't use
   it until it is.

**Done when:** `launchdarkly-check` lists `LAUNCHDARKLY_ACCESS_TOKEN` and your
project.

### Step 3: Run the check

**Do:** in the Tessl app, open your project's **Loops** tab, then
`weekly-flag-check`, and click **Run now**. Or use the CLI:

```bash
tessl loop list --workspace <your-workspace>
tessl loop trigger <loop id>
tessl loop runs <loop id>
```

Open the run to read its report. It has a line for each flag in each environment.
A note that Production has no rule called "Beta testers" is fine.

**Done when:** the report says both flags are safe in Test and Production, and
there's no new issue. **Not checked** isn't a pass: see
[If something goes wrong](#if-something-goes-wrong). If you've added games of your
own, their flags are checked too, and a missing flag gets an issue.

### Step 4: Break the rule on purpose

**Learn:** `tessl.json` approves one rule: `Beta testers where group is one of
beta-testers`. The check compares who the live rule matches, not just its name.

**Do:** on `release-ring-toss`, in **Test**:

1. Edit the `Beta testers` rule and add a second value, `staff`, next to
   `beta-testers`. No visitor has that group, so nobody sees a difference.
2. Click **Review and save**, then **Save changes**.
3. Run the check again, as in step 3.

**Done when:** your fork has a new issue that starts `Flag release-ring-toss:`. It
says the rule isn't the one approved, because `group` has a value nobody approved.

### Step 5: Fix it

**Do:**

1. In **Test**, remove `staff` from the rule, so `beta-testers` is the only value.
   Save the change.
2. Run the check again. The loop doesn't close issues, so the old one stays open.
3. Once the report says the flag is safe, close the issue **as completed**. Don't
   choose **not planned**: that tells the check the change was intended, and it
   won't report the same problem again.

**Done when:** the report says `release-ring-toss` is safe in Test, and the issue
is closed as completed.

### When you're finished

- **Keep the weekly check,** or stop it so it doesn't use credits: pause it on its
  page in the Tessl app, or run `tessl loop pause <loop id>`.
- **Finished for good?** Delete the token in LaunchDarkly under **Authorization**.
- **Want flags on your deployed carnival too?** Follow
  [Open new games with LaunchDarkly](../README.md#open-new-games-with-launchdarkly).
  It uses a repository variable, not `.env.local`. Pick Test's or Production's ID
  on purpose: the site follows that environment. Then redeploy.

## Use a different project key

This guide and `tessl.json` assume your LaunchDarkly project key is `default`. If
yours is different, use it in all of these places:

1. **When you copy the client-side ID,** pick your project on the **SDK keys** page.
   Every project and environment has its own ID.
2. **When you create the flags,** create both in that project.
3. **In `tessl.json`,** find `LaunchDarkly project: default.` in `instructions` and
   change `default` to your key. Use the key, not the project's name. Leave the
   rest of the line alone.
4. **If its environment keys aren't `test` and `production`,** change
   `Environments: test and production.` in the same line. This is where the
   environment **key** belongs, not the client-side ID.
5. **If you run the check script by hand,** pass your key to `--project`.

Merge the `tessl.json` change to `main`, or the check keeps using the old key.

## If something goes wrong

### The carnival

| What you see                                    | Try this                                                                                                                                                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Set up LaunchDarkly to use this"               | In `.env.local`, the line has to start with `VITE_LD_CLIENT_SIDE_ID=`, and the file has to be in the top folder of your clone. Then stop the carnival with Ctrl+C and run `npm run dev` again.                    |
| "LaunchDarkly hasn't answered"                  | You may have copied the environment key (`test`), the SDK key (`sdk-…`) or the mobile key (`mob-…`). Copy the **client-side ID**, and restart. If the ID is right, check your network or ad blocker.              |
| You change a flag and nothing happens           | Did you click **Review and save**, then **Save changes**? Did you change **Test**? Does the ID in `.env.local` match Test's on the **SDK keys** page, not Production's? Is the flag available to client-side IDs? |
| The flag is on, but the booth is closed         | The default rule serves `false`, which is the safe setting. Only people a rule matches get in.                                                                                                                    |
| Ring Toss opened for everyone                   | The default rule serves `true`. Turn the flag off, then set the default rule to `false`.                                                                                                                          |
| The water cannon's speed didn't change          | Start a new round. Check that the value is exactly `easy`, `normal` or `hard`, and that the flag is on.                                                                                                           |
| The right change is in Test, but not Production | Each environment has its own settings. Open the other environment's tab and make the change there too, if you want it there.                                                                                      |

### The beta testers rule

| What you see                                    | Try this                                                                                                                                             |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `group` isn't in the attribute list             | Type `group` and press Tab.                                                                                                                          |
| The switch is on, but the booth is closed       | Is the flag **On**? A rule does nothing while the flag is off. Is the value `beta-testers`, with a dash and no capitals? `Beta testers` is the name. |
| The check says no rule is called "Beta testers" | The rule's **name** has to be `Beta testers`, not `beta-testers`. In Production, this note is fine if you only added the rule in Test.               |

### The check

| What you see                                     | Try this                                                                                                                                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `weekly-flag-check` isn't on the **Loops** tab   | `tessl.json` has to be on `main` with your own workspace in `name`, and the Tessl GitHub App needs access to your fork. Then click **Read again** on the **Loops** tab.                       |
| The run doesn't start                            | Check the environment is called `launchdarkly-check` and is bound to your project. Check your credits with `tessl org usage`.                                                                 |
| **Not checked**: HTTP 401                        | The token is wrong or deleted. Create a new Reader token and update the environment in the Tessl app. An SDK key or client-side ID won't work here.                                           |
| It says there's no such flag                     | Check the flag's key, and that `tessl.json` names the project you created it in.                                                                                                              |
| It blocks a flag that says "Off, serving normal" | Its default rule serves something else, so turning it on would change the game for everyone. Set the default rule to `normal`. For Ring Toss, set it to `false`.                              |
| You fixed Test, and it still blocks the flag     | Read which environment the report names. You may need the same fix in Production, or you may not have clicked **Save changes**.                                                               |
| It found a problem but filed no issue            | Your fork needs **Issues** turned on, and the environment needs **GitHub access** set to **Write**. An issue that's already open isn't filed again, and nor is one you closed as not planned. |

**Pasted a token somewhere it shouldn't be?** Delete it in LaunchDarkly under
**Authorization** straight away, then create a new one. Deleting the message or the
commit isn't enough.

## Learn more

- LaunchDarkly: [creating flags](https://launchdarkly.com/docs/home/flags/new),
  [the default rule](https://launchdarkly.com/docs/home/flags/default-rule),
  [custom rules](https://launchdarkly.com/docs/home/flags/custom-rules),
  [SDK credentials](https://launchdarkly.com/docs/home/account/environment/keys)
  and [access tokens](https://launchdarkly.com/docs/home/account/api-create).
- Tessl: [schedules](https://docs.tessl.io/schedules/overview) and
  [environments](https://docs.tessl.io/schedules/environments).
- In this repository: [the release gate](../launchdarkly-release-gate/README.md),
  the skills behind the check.
