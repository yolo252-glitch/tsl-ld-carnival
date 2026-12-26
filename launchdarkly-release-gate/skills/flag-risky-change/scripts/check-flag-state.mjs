#!/usr/bin/env node
// Reads one LaunchDarkly flag and says whether it is safe to merge or roll out.
// Read-only. Exit codes: 0 pass, 1 blocked, 2 couldn't check.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

const USAGE = `Usage: check-flag-state.mjs --project <key> --env <key> --flag <key>
  --stage <merge|rollout> [--source <dir>] [--client-side] [--max-percent <0-100>]
Needs LAUNCHDARKLY_ACCESS_TOKEN. Set LAUNCHDARKLY_BASE_URL for an EU or federal instance.`;

class CannotCheck extends Error {}

function readOptions() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        project: { type: 'string' },
        env: { type: 'string' },
        flag: { type: 'string' },
        stage: { type: 'string' },
        source: { type: 'string' },
        'client-side': { type: 'boolean', default: false },
        'max-percent': { type: 'string', default: '10' },
      },
    }));
  } catch (error) {
    throw new CannotCheck(`${error.message}\n${USAGE}`);
  }
  for (const name of ['project', 'env', 'flag', 'stage']) {
    if (!values[name]) throw new CannotCheck(`--${name} is missing\n${USAGE}`);
  }
  if (!['merge', 'rollout'].includes(values.stage)) {
    throw new CannotCheck(`--stage must be merge or rollout, not "${values.stage}"`);
  }
  const maxPercent = Number(values['max-percent']);
  if (!(maxPercent >= 0 && maxPercent <= 100)) {
    throw new CannotCheck('--max-percent must be a number from 0 to 100');
  }
  return { ...values, clientSide: values['client-side'], maxPercent };
}

function baseUrl() {
  const url = new URL(process.env.LAUNCHDARKLY_BASE_URL ?? 'https://app.launchdarkly.com');
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // The token goes to this address, so never send it over plain HTTP to another machine.
  if (url.protocol !== 'https:' && !local)
    throw new CannotCheck('LAUNCHDARKLY_BASE_URL must use https');
  return url;
}

/** The flag, or undefined if LaunchDarkly says it doesn't exist. */
async function fetchFlag({ project, env, flag }) {
  const token = process.env.LAUNCHDARKLY_ACCESS_TOKEN;
  if (!token) throw new CannotCheck('LAUNCHDARKLY_ACCESS_TOKEN is not set');

  const path = `/api/v2/flags/${encodeURIComponent(project)}/${encodeURIComponent(flag)}`;
  const url = new URL(path, baseUrl());
  url.searchParams.set('env', env);

  let response;
  try {
    response = await fetch(url, {
      headers: { Authorization: token },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new CannotCheck(`couldn't reach ${url.host}: ${error.cause?.message ?? error.message}`);
  }
  if (response.status === 404) return undefined;
  if (!response.ok) throw new CannotCheck(`LaunchDarkly answered HTTP ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new CannotCheck("LaunchDarkly's answer wasn't JSON");
  }
}

function sourceMentions(path, key) {
  if (statSync(path).isFile()) return readFileSync(path, 'utf8').includes(key);
  return readdirSync(path).some(
    (name) =>
      !['node_modules', '.git', 'dist'].includes(name) && sourceMentions(join(path, name), key),
  );
}

/** The percentage of people a rule gives `true`, or undefined if the shape is unknown. */
function percentTrue(rule, valueOf) {
  if (Number.isInteger(rule?.variation)) return valueOf(rule.variation) === true ? 100 : 0;
  const parts = rule?.rollout?.variations;
  if (!Array.isArray(parts)) return undefined;
  const weight = parts
    .filter((part) => valueOf(part.variation) === true)
    .reduce((sum, part) => sum + part.weight, 0);
  // LaunchDarkly weights are thousandths of a percent: 100000 is everyone.
  return Number.isFinite(weight) ? weight / 1000 : undefined;
}

function check(flag, options) {
  const results = [];
  const expect = (ok, pass, fail) => results.push({ ok, text: ok ? pass : fail });

  expect(flag !== undefined, 'the flag exists', `no flag "${options.flag}" in this project`);
  if (flag) {
    const environment = flag.environments?.[options.env];
    if (!environment) throw new CannotCheck(`no environment "${options.env}" in the answer`);
    if (!Array.isArray(flag.variations)) throw new CannotCheck('the answer has no variations');
    const valueOf = (index) => flag.variations[index]?.value;

    const values = flag.variations.map((variation) => variation.value);
    const isBoolean = values.length === 2 && values.includes(true) && values.includes(false);
    expect(isBoolean, 'the flag is boolean', 'the flag is not boolean');
    const archived = flag.archived === true || environment.archived === true;
    expect(!archived, 'the flag is live, not archived', 'the flag is archived');
    expect(
      valueOf(environment.offVariation) === false,
      'off serves false',
      'off does not serve false, so turning it off would not close the feature',
    );
    if (options.clientSide) {
      expect(
        flag.clientSideAvailability?.usingEnvironmentId === true,
        'browsers can read the flag',
        'browsers cannot read the flag: make it available to client-side SDKs',
      );
    }

    if (options.stage === 'merge') {
      expect(
        environment.on === false,
        `the flag is off in ${options.env}`,
        `the flag is already on in ${options.env}, so merging could release the change`,
      );
    } else {
      const percent = percentTrue(environment.fallthrough, valueOf);
      if (percent === undefined) throw new CannotCheck("couldn't read the default rule");
      expect(
        percent <= options.maxPercent,
        `the default rule gives true to ${percent}% of people`,
        `the default rule gives true to ${percent}% of people, over the ${options.maxPercent}% limit`,
      );
      results.push({
        note: true,
        text: environment.on
          ? `the flag is on in ${options.env}`
          : `the flag is off in ${options.env}, so nobody gets true yet`,
      });
      for (const [index, rule] of (environment.rules ?? []).entries()) {
        const share = percentTrue(rule, valueOf);
        if (share === undefined) throw new CannotCheck(`couldn't read targeting rule ${index + 1}`);
        if (share > 0) {
          results.push({
            note: true,
            text: `targeting rule ${index + 1} gives true to ${share}% of the people it matches`,
          });
        }
      }
    }
  }

  if (options.source) {
    let found;
    try {
      found = sourceMentions(options.source, options.flag);
    } catch (error) {
      throw new CannotCheck(`couldn't read --source: ${error.message}`);
    }
    expect(
      found,
      `the code uses "${options.flag}"`,
      `nothing in ${options.source} uses "${options.flag}"`,
    );
  }
  return results;
}

try {
  const options = readOptions();
  const results = check(await fetchFlag(options), options);
  const blocked = results.some((result) => result.ok === false);
  console.log(
    `${blocked ? 'BLOCKED' : 'PASS'}: ${options.flag} in ${options.project}/${options.env}, ${options.stage} stage`,
  );
  for (const { ok, note, text } of results) {
    console.log(`  ${note ? 'note' : ok ? 'ok  ' : 'FAIL'}  ${text}`);
  }
  process.exitCode = blocked ? 1 : 0;
} catch (error) {
  if (!(error instanceof CannotCheck)) throw error;
  console.error(`NOT CHECKED: ${error.message}`);
  process.exitCode = 2;
}
