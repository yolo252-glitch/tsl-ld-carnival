#!/usr/bin/env node
// Reads one LaunchDarkly flag and says whether it is safe to merge or roll out.
// Read-only. Exit codes: 0 pass, 1 blocked, 2 couldn't check.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

const USAGE = `Usage: check-flag-state.mjs --project <key> --env <key> --flag <key>
  --stage <merge|rollout> [--source <dir>] [--client-side] [--max-percent <0-100>]
  [--approve-rule "<rule name> where <attribute> is one of <a, b>"]...
  [--values <a,b,c> --safe-value <a>]
Join an approved rule's conditions with "and" if it has more than one.
Without --values, the flag must be an on/off flag whose safe value is false.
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
        'approve-rule': { type: 'string', multiple: true, default: [] },
        values: { type: 'string' },
        'safe-value': { type: 'string' },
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
  const approvals = new Map();
  for (const text of values['approve-rule']) {
    const { name, conditions } = readApproval(text);
    if (approvals.has(name)) {
      throw new CannotCheck(`--approve-rule is given twice for ${JSON.stringify(name)}`);
    }
    approvals.set(name, conditions);
  }
  return {
    ...values,
    clientSide: values['client-side'],
    maxPercent,
    approvals,
    kind: flagKind(values.values, values['safe-value']),
  };
}

/**
 * Reads an approval such as `Beta testers where group is one of beta-testers` into
 * the rule's name and, for each attribute, the values it may match. "is one of" is
 * the only condition an approval can state, so a rule that uses any other is blocked.
 */
function readApproval(text) {
  const bad = (why) =>
    new CannotCheck(
      `--approve-rule ${JSON.stringify(text)} ${why}. ` +
        'Write it as "<rule name> where <attribute> is one of <a, b>"',
    );
  const parts = text.split(' where ');
  if (parts.length !== 2) throw bad('must name a rule and say who it matches');
  const name = parts[0].trim();
  if (name === '') throw bad('has no rule name');

  const conditions = new Map();
  for (const condition of parts[1].split(/ and (?=\S+ is one of )/)) {
    const [, attribute, list] = condition.match(/^\s*(\S+) is one of (.+)$/) ?? [];
    if (!attribute) throw bad("has a condition that can't be read");
    if (conditions.has(attribute)) throw bad(`has two conditions on ${attribute}`);
    const values = list.split(',').map((value) => value.trim());
    if (values.includes('')) throw bad('has an empty value');
    conditions.set(attribute, new Set(values));
  }
  return { name, conditions };
}

/** What sort of flag to expect, and which value leaves people with the old behaviour. */
function flagKind(list, safeValue) {
  if (list === undefined) {
    if (safeValue !== undefined) throw new CannotCheck('--safe-value needs --values');
    return { values: [true, false], safe: false, name: 'boolean', changed: 'true' };
  }
  const values = list.split(',').map((value) => value.trim());
  if (values.length < 2 || values.includes('') || new Set(values).size !== values.length) {
    throw new CannotCheck('--values must list at least two different values');
  }
  if (!values.includes(safeValue)) {
    throw new CannotCheck('--safe-value must be one of --values');
  }
  return {
    values,
    safe: safeValue,
    name: `a choice of ${values.join(', ')}`,
    changed: `something other than ${safeValue}`,
  };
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

/**
 * The percentage of people a rule gives anything but the safe value, or undefined
 * if the shape is unknown.
 */
function percentChanged(rule, valueOf, safe) {
  if (Number.isInteger(rule?.variation)) {
    const value = valueOf(rule.variation);
    if (value === undefined) return undefined;
    return value === safe ? 0 : 100;
  }
  const parts = rule?.rollout?.variations;
  if (!Array.isArray(parts)) return undefined;
  if (parts.some((part) => valueOf(part.variation) === undefined)) return undefined;
  const weight = parts
    .filter((part) => valueOf(part.variation) !== safe)
    .reduce((sum, part) => sum + part.weight, 0);
  // LaunchDarkly weights are thousandths of a percent: 100000 is everyone.
  return Number.isFinite(weight) ? weight / 1000 : undefined;
}

/** A list LaunchDarkly may leave out when it's empty. */
function listOf(value, name) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new CannotCheck(`couldn't read the ${name}`);
  return value;
}

/**
 * How a live rule differs from its approved conditions, or an empty list if it
 * doesn't. Live values nobody approved are counted, not shown, because they can be
 * personal data.
 */
function changesFrom(conditions, rule, label) {
  const changes = [];
  const seen = new Set();
  if (rule.clauses !== undefined && !Array.isArray(rule.clauses)) {
    throw new CannotCheck(`couldn't read who ${label} matches`);
  }
  for (const clause of rule.clauses ?? []) {
    if (!clause?.op || !Array.isArray(clause.values)) {
      throw new CannotCheck(`couldn't read who ${label} matches`);
    }
    const attribute = clause.attribute || clause.op;
    const approved = conditions.get(attribute);
    const contextKind = clause.contextKind || 'user';
    if (!approved || seen.has(attribute) || contextKind !== 'user') {
      const about = contextKind === 'user' ? attribute : `${contextKind} ${attribute}`;
      changes.push(`extra condition on ${about}`);
      continue;
    }
    seen.add(attribute);
    if (clause.op !== 'in' || clause.negate) {
      const operator = clause.op === 'in' ? 'is one of' : clause.op;
      changes.push(
        `${attribute} is compared with "${clause.negate ? 'not ' : ''}${operator}", not "is one of"`,
      );
    }
    const extra = new Set(clause.values.filter((value) => !approved.has(value)));
    if (extra.size > 0) {
      changes.push(
        `${attribute} has ${extra.size} value${extra.size === 1 ? '' : 's'} nobody approved`,
      );
    }
    const missing = [...approved].filter((value) => !clause.values.includes(value));
    if (missing.length > 0) changes.push(`${attribute} no longer includes ${missing.join(', ')}`);
  }
  for (const [attribute, values] of conditions) {
    if (!seen.has(attribute)) {
      changes.push(`missing condition "${attribute} is one of ${[...values].join(', ')}"`);
    }
  }
  return changes;
}

/**
 * Fails any targeting rule over the limit, unless its name and who it matches were
 * approved. Also fails an approved rule that has changed, even under the limit.
 */
function checkRules(rules, valueOf, options) {
  const { kind, maxPercent, approvals } = options;
  const results = [];
  const timesUsed = (name) => rules.filter((rule) => rule?.description === name).length;

  for (const [index, rule] of rules.entries()) {
    const name = rule?.description;
    const label = `targeting rule ${index + 1} (${name ? JSON.stringify(name) : 'no name'})`;
    const share = percentChanged(rule, valueOf, kind.safe);
    if (share === undefined) throw new CannotCheck(`couldn't read ${label}`);
    if (share === 0) continue;

    const text = `${label} gives ${kind.changed} to ${share}% of the people it matches`;
    const conditions = approvals.get(name);
    if (!conditions) {
      if (share <= maxPercent) results.push({ note: true, text });
      else {
        const why = `over the ${maxPercent}% limit and not approved`;
        results.push({ ok: false, text: `${text}, ${why}` });
      }
      continue;
    }
    if (timesUsed(name) > 1) {
      // An approval must point at one rule, or a second rule could borrow it.
      results.push({ ok: false, text: `${text}, and its approved name is on more than one rule` });
      continue;
    }
    const changes = changesFrom(conditions, rule, label);
    results.push(
      changes.length === 0
        ? { ok: true, text: `${text}, and is approved for exactly those people` }
        : { ok: false, text: `${text}, but it isn't the rule approved: ${changes.join('; ')}` },
    );
  }
  for (const name of [...approvals.keys()].filter((name) => timesUsed(name) === 0)) {
    results.push({ note: true, text: `no targeting rule is called ${JSON.stringify(name)}` });
  }
  return results;
}

/**
 * How many people are targeted one by one, for each value. Gives counts only,
 * because the keys can be personal data and this output goes into pull requests.
 */
function describeTargets(environment, valueOf) {
  const groups = new Map();
  const targets = [
    ...listOf(environment.targets, 'individual targets'),
    ...listOf(environment.contextTargets, 'individual targets'),
  ];
  for (const target of targets) {
    const keys = listOf(target?.values, 'individual targets');
    if (keys.length === 0) continue;
    const value = valueOf(target.variation);
    if (value === undefined) throw new CannotCheck("couldn't read the individual targets");
    const id = JSON.stringify([target.contextKind || 'user', value]);
    groups.set(id, new Set([...(groups.get(id) ?? []), ...keys]));
  }
  if (groups.size === 0) return [{ note: true, text: 'no individually targeted users' }];
  return [...groups].map(([id, keys]) => {
    const [kind, value] = JSON.parse(id);
    return {
      note: true,
      text: `individually targeted: ${keys.size} ${kind}${keys.size === 1 ? '' : 's'} given ${value}`,
    };
  });
}

function check(flag, options) {
  const { kind } = options;
  const results = [];
  const expect = (ok, pass, fail) => results.push({ ok, text: ok ? pass : fail });

  expect(flag !== undefined, 'the flag exists', `no flag "${options.flag}" in this project`);
  if (flag) {
    const environment = flag.environments?.[options.env];
    if (!environment) throw new CannotCheck(`no environment "${options.env}" in the answer`);
    if (!Array.isArray(flag.variations)) throw new CannotCheck('the answer has no variations');
    const valueOf = (index) => flag.variations[index]?.value;

    const values = flag.variations.map((variation) => variation.value);
    const isExpectedKind =
      values.length === kind.values.length && kind.values.every((value) => values.includes(value));
    expect(isExpectedKind, `the flag is ${kind.name}`, `the flag is not ${kind.name}`);
    const archived = flag.archived === true || environment.archived === true;
    expect(!archived, 'the flag is live, not archived', 'the flag is archived');
    expect(
      valueOf(environment.offVariation) === kind.safe,
      `off serves ${kind.safe}`,
      `off does not serve ${kind.safe}, so turning it off would not undo the change`,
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
      const percent = percentChanged(environment.fallthrough, valueOf, kind.safe);
      if (percent === undefined) throw new CannotCheck("couldn't read the default rule");
      expect(
        percent <= options.maxPercent,
        `the default rule gives ${kind.changed} to ${percent}% of people`,
        `the default rule gives ${kind.changed} to ${percent}% of people, over the ${options.maxPercent}% limit`,
      );
      results.push({
        note: true,
        text: environment.on
          ? `the flag is on in ${options.env}`
          : `the flag is off in ${options.env}, so everyone gets ${kind.safe}`,
      });
      const rules = listOf(environment.rules, 'targeting rules');
      results.push(...checkRules(rules, valueOf, options));
    }
    results.push(...describeTargets(environment, valueOf));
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
