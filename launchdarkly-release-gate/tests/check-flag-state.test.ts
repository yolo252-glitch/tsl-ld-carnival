import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import process from 'node:process';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = join(
  import.meta.dirname,
  '../skills/flag-risky-change/scripts/check-flag-state.mjs',
);
const TOKEN = 'made-up-test-token';

/** What the stand-in for LaunchDarkly answers. Nothing here reaches the real one. */
let answer: { status: number; body: unknown };
let requests: { method?: string; url?: string; token?: string }[];

const server = createServer((request, response) => {
  const { method, url, headers } = request;
  requests.push({ method, url, token: headers.authorization });
  response.writeHead(answer.status, { 'content-type': 'application/json' });
  response.end(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body));
});
beforeAll(() => new Promise<void>((done) => server.listen(0, '127.0.0.1', done)));
afterAll(() => new Promise((done) => server.close(done)));
beforeEach(() => {
  requests = [];
});

function run(args: string[], env: Record<string, string> = {}) {
  const { port } = server.address() as AddressInfo;
  return new Promise<{ code: number; output: string }>((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, '--project', 'default', '--env', 'test', ...args],
      {
        // Only these variables, so a real token on this machine is never used.
        env: {
          LAUNCHDARKLY_ACCESS_TOKEN: TOKEN,
          LAUNCHDARKLY_BASE_URL: `http://127.0.0.1:${port}`,
          ...env,
        },
      },
      (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
    );
  });
}

type Settings = Record<string, unknown>;

/** Variation 0 is true and variation 1 is false, as LaunchDarkly makes them. */
const TRUE = 0;
const FALSE = 1;
const booleanFlag = (environment: Settings = {}, flag: Settings = {}) => ({
  variations: [{ value: true }, { value: false }],
  clientSideAvailability: { usingEnvironmentId: true },
  environments: {
    test: {
      on: false,
      offVariation: FALSE,
      fallthrough: { variation: FALSE },
      rules: [],
      targets: [],
      contextTargets: [],
      ...environment,
    },
  },
  ...flag,
});

const EASY = 0;
const NORMAL = 1;
const HARD = 2;
const speedFlag = (environment: Settings = {}, flag: Settings = {}) =>
  booleanFlag(
    { offVariation: NORMAL, fallthrough: { variation: NORMAL }, ...environment },
    { variations: [{ value: 'easy' }, { value: 'normal' }, { value: 'hard' }], ...flag },
  );

const split = (first: number, percent: number, second: number) => ({
  rollout: {
    variations: [
      { variation: first, weight: percent * 1000 },
      { variation: second, weight: (100 - percent) * 1000 },
    ],
  },
});
const isOneOf = (attribute: string, ...values: unknown[]) => ({
  attribute,
  op: 'in',
  values,
  negate: false,
  contextKind: 'user',
});
const betaClause = isOneOf('group', 'beta-testers');
const betaRule = { description: 'Beta testers', variation: TRUE, clauses: [betaClause] };
const APPROVE_BETA = 'Beta testers where group is one of beta-testers';

const checkRingToss = (flag: unknown, stage: 'merge' | 'rollout', ...extra: string[]) => {
  answer = { status: 200, body: flag };
  return run(['--flag', 'release-ring-toss', '--stage', stage, '--client-side', ...extra]);
};
const checkSpeed = (flag: unknown, stage: 'merge' | 'rollout', ...extra: string[]) => {
  answer = { status: 200, body: flag };
  const kind = ['--values', 'easy,normal,hard', '--safe-value', 'normal'];
  return run(['--flag', 'water-cannon-speed', '--stage', stage, ...kind, ...extra]);
};

describe('on/off flags', () => {
  it('pass the merge stage when they are off and safe, with one read-only request', async () => {
    const { code, output } = await checkRingToss(booleanFlag(), 'merge');
    expect(output).toContain('PASS: release-ring-toss in default/test, merge stage');
    expect(code).toBe(0);
    expect(requests).toEqual([
      { method: 'GET', url: '/api/v2/flags/default/release-ring-toss?env=test', token: TOKEN },
    ]);
    expect(output).not.toContain(TOKEN);
  });

  it('block the merge stage when they are already on', async () => {
    const { code, output } = await checkRingToss(booleanFlag({ on: true }), 'merge');
    expect(output).toContain('FAIL  the flag is already on');
    expect(code).toBe(1);
  });

  it.each([
    ['off serves true', booleanFlag({ offVariation: TRUE }), 'off does not serve false'],
    ['there is no off value', booleanFlag({ offVariation: undefined }), 'off does not serve false'],
    ['they are archived', booleanFlag({}, { archived: true }), 'the flag is archived'],
    [
      'browsers cannot read them',
      booleanFlag({}, { clientSideAvailability: { usingEnvironmentId: false } }),
      'browsers cannot read the flag',
    ],
    ['they have other values', speedFlag(), 'the flag is not boolean'],
    [
      'their values are the words true and false',
      booleanFlag({}, { variations: [{ value: 'true' }, { value: 'false' }] }),
      'the flag is not boolean',
    ],
  ])('block both stages when %s', async (_when, flag, reason) => {
    for (const stage of ['merge', 'rollout'] as const) {
      const { code, output } = await checkRingToss(flag, stage);
      expect(output).toContain(`FAIL  ${reason}`);
      expect(code).toBe(1);
    }
  });

  it('block when the flag does not exist', async () => {
    answer = { status: 404, body: {} };
    const { code, output } = await run(['--flag', 'nope', '--stage', 'merge']);
    expect(output).toContain('no flag "nope" in this project');
    expect(code).toBe(1);
  });

  it('hold the default rule to the limit at rollout', async () => {
    const atLimit = await checkRingToss(
      booleanFlag({ fallthrough: split(TRUE, 10, FALSE) }),
      'rollout',
    );
    expect(atLimit.output).toContain('the default rule gives true to 10% of people');
    expect(atLimit.code).toBe(0);

    const over = await checkRingToss(
      booleanFlag({ fallthrough: split(TRUE, 11, FALSE) }),
      'rollout',
    );
    expect(over.output).toContain('FAIL  the default rule gives true to 11% of people');
    expect(over.code).toBe(1);

    // The Custom template's trap: off, but true for everyone once switched on.
    const trap = await checkRingToss(booleanFlag({ fallthrough: { variation: TRUE } }), 'rollout');
    expect(trap.code).toBe(1);
  });

  it('cannot be passed off as flags with set values', async () => {
    const flag = booleanFlag({ offVariation: TRUE, fallthrough: { variation: TRUE } });
    const kind = ['--values', 'true,false', '--safe-value', 'true'];
    const { code, output } = await checkRingToss(flag, 'rollout', ...kind);
    expect(output).toContain('FAIL  the flag is not a choice of true, false');
    expect(code).toBe(1);
  });

  it('must be used by the code when --source is given', async () => {
    const source = join(import.meta.dirname, '../../src/games');
    expect((await checkRingToss(booleanFlag(), 'merge', '--source', source)).code).toBe(0);

    answer = { status: 200, body: booleanFlag() };
    const unused = ['--flag', 'release-nothing', '--stage', 'merge', '--source', source];
    const { code, output } = await run(unused);
    expect(output).toContain('uses "release-nothing"');
    expect(code).toBe(1);
  });
});

describe('targeting rules at rollout', () => {
  const withRules = (...rules: unknown[]) => booleanFlag({ on: true, rules });

  it('block when a rule opens the feature to everyone it matches', async () => {
    const { code, output } = await checkRingToss(withRules(betaRule), 'rollout');
    expect(output).toContain(
      'FAIL  targeting rule 1 ("Beta testers") gives true to 100% of the people it matches, over the 10% limit and not approved',
    );
    expect(code).toBe(1);
  });

  it('block even while the flag is off, before anyone turns it on', async () => {
    const flag = booleanFlag({ on: false, rules: [betaRule] });
    expect((await checkRingToss(flag, 'rollout')).code).toBe(1);
  });

  it('pass when the name and who it matches are approved, and say so', async () => {
    const approve = ['--approve-rule', APPROVE_BETA];
    const { code, output } = await checkRingToss(withRules(betaRule), 'rollout', ...approve);
    expect(output).toContain('people it matches, and is approved for exactly those people');
    expect(code).toBe(0);
  });

  it('approve only the exact name', async () => {
    for (const name of ['beta testers', 'Beta', '1']) {
      const approve = ['--approve-rule', `${name} where group is one of beta-testers`];
      const result = await checkRingToss(withRules(betaRule), 'rollout', ...approve);
      expect(result.code, name).toBe(1);
      expect(result.output).toContain(`no targeting rule is called "${name}"`);
    }
  });

  it('still block a second rule that is not approved', async () => {
    const staff = { description: 'Staff', variation: TRUE, clauses: [isOneOf('team', 'carnival')] };
    const one = ['--approve-rule', APPROVE_BETA];
    const blocked = await checkRingToss(withRules(betaRule, staff), 'rollout', ...one);
    expect(blocked.output).toContain('FAIL  targeting rule 2 ("Staff")');
    expect(blocked.code).toBe(1);

    const both = [...one, '--approve-rule', 'Staff where team is one of carnival'];
    expect((await checkRingToss(withRules(betaRule, staff), 'rollout', ...both)).code).toBe(0);
  });

  it('never let two rules share one approval', async () => {
    const approve = ['--approve-rule', APPROVE_BETA];
    const flag = withRules(betaRule, { ...betaRule });
    const { code, output } = await checkRingToss(flag, 'rollout', ...approve);
    expect(output).toContain('its approved name is on more than one rule');
    expect(code).toBe(1);
  });

  it('block a rule with no name, whatever is approved', async () => {
    const flag = withRules({ variation: TRUE, clauses: [betaClause] });
    for (const name of ['undefined', 'no name']) {
      const approve = ['--approve-rule', `${name} where group is one of beta-testers`];
      const { code, output } = await checkRingToss(flag, 'rollout', ...approve);
      expect(output).toContain('FAIL  targeting rule 1 (no name)');
      expect(code).toBe(1);
    }
  });

  it('hold a percentage rollout inside a rule to the same limit', async () => {
    const rule = (percent: number) => ({ description: 'Canada', ...split(TRUE, percent, FALSE) });
    expect((await checkRingToss(withRules(rule(10)), 'rollout')).code).toBe(0);
    expect((await checkRingToss(withRules(rule(50)), 'rollout')).code).toBe(1);
    const higher = ['--max-percent', '50'];
    expect((await checkRingToss(withRules(rule(50)), 'rollout', ...higher)).code).toBe(0);
  });

  it('ignore a rule that keeps the feature closed', async () => {
    const flag = withRules({ description: 'Blocked', variation: FALSE });
    const { code, output } = await checkRingToss(flag, 'rollout');
    expect(output).not.toContain('targeting rule 1');
    expect(code).toBe(0);
  });

  it("don't approve anything else that is wrong", async () => {
    const flag = booleanFlag({ rules: [betaRule], fallthrough: { variation: TRUE } });
    const approve = ['--approve-rule', APPROVE_BETA];
    expect((await checkRingToss(flag, 'rollout', ...approve)).code).toBe(1);
  });
});

describe('an approved rule must match who was approved', () => {
  const live = (clauses: unknown, rule: Settings = {}) =>
    booleanFlag({ on: true, rules: [{ ...betaRule, clauses, ...rule }] });
  const checkRule = (flag: unknown, approval = APPROVE_BETA) =>
    checkRingToss(flag, 'rollout', '--approve-rule', approval);

  it.each([
    [
      'another value is added',
      [isOneOf('group', 'beta-testers', 'ada@example.com')],
      ['group has 1 value nobody approved'],
    ],
    [
      'the value is replaced',
      [isOneOf('group', 'everyone')],
      ['group has 1 value nobody approved', 'group no longer includes beta-testers'],
    ],
    [
      'the value only looks the same',
      [isOneOf('group', 'Beta-testers')],
      ['group has 1 value nobody approved'],
    ],
    [
      'a condition is added',
      [betaClause, isOneOf('country', 'CA')],
      ['extra condition on country'],
    ],
    [
      'a second condition uses the same attribute',
      [betaClause, isOneOf('group', 'staff')],
      ['extra condition on group'],
    ],
    [
      'the condition is on another attribute',
      [isOneOf('team', 'beta-testers')],
      ['extra condition on team', 'missing condition "group is one of beta-testers"'],
    ],
    [
      'the condition is on another kind of context',
      [{ ...betaClause, contextKind: 'device' }],
      ['extra condition on device group', 'missing condition "group is one of beta-testers"'],
    ],
    [
      'the condition is reversed',
      [{ ...betaClause, negate: true }],
      ['group is compared with "not is one of", not "is one of"'],
    ],
    [
      'the comparison changes',
      [{ ...betaClause, op: 'startsWith' }],
      ['group is compared with "startsWith", not "is one of"'],
    ],
    [
      'it matches a segment instead',
      [{ attribute: '', op: 'segmentMatch', values: ['beta'], negate: false }],
      ['extra condition on segmentMatch', 'missing condition "group is one of beta-testers"'],
    ],
    ['every condition is removed', [], ['missing condition "group is one of beta-testers"']],
    [
      'its conditions are left out',
      undefined,
      ['missing condition "group is one of beta-testers"'],
    ],
  ])('blocks and says what changed when %s', async (_when, clauses, changes) => {
    const { code, output } = await checkRule(live(clauses));
    expect(output).toContain("but it isn't the rule approved: ");
    for (const change of changes) expect(output).toContain(change);
    // Values nobody approved can be personal data, so they are only counted.
    expect(output).not.toContain('example.com');
    expect(code).toBe(1);
  });

  it('blocks a changed rule even when it is under the limit', async () => {
    const small = { variation: undefined, ...split(TRUE, 5, FALSE) };
    expect((await checkRule(live([betaClause], small))).code).toBe(0);
    expect((await checkRule(live([isOneOf('group', 'everyone')], small))).code).toBe(1);
  });

  it('accepts several values and conditions, in any order', async () => {
    const approval =
      'Beta testers where group is one of beta-testers, staff and country is one of CA';
    const same = live([isOneOf('country', 'CA'), isOneOf('group', 'staff', 'beta-testers')]);
    expect((await checkRule(same, approval)).code).toBe(0);

    const { code, output } = await checkRule(live([isOneOf('group', 'beta-testers')]), approval);
    expect(output).toContain('group no longer includes staff');
    expect(output).toContain('missing condition "country is one of CA"');
    expect(code).toBe(1);
  });

  it('treats a context kind LaunchDarkly leaves out as user', async () => {
    const clause = { attribute: 'group', op: 'in', values: ['beta-testers'] };
    expect((await checkRule(live([clause]))).code).toBe(0);
  });

  it.each([
    ['are not a list', {}],
    ['have no comparison', [{ attribute: 'group', values: ['beta-testers'] }]],
    ['have no values', [{ attribute: 'group', op: 'in' }]],
  ])('exits 2 when the conditions %s', async (_when, clauses) => {
    const { code, output } = await checkRule(live(clauses));
    expect(output).toContain('NOT CHECKED');
    expect(code).toBe(2);
  });
});

describe('individually targeted users', () => {
  it('are counted for each value, without their keys', async () => {
    const flag = booleanFlag({
      targets: [
        { values: ['ada@example.com', 'grace@example.com'], variation: TRUE },
        { values: ['alan@example.com'], variation: FALSE },
      ],
      // LaunchDarkly repeats user targets here with no keys in them.
      contextTargets: [
        { contextKind: 'user', values: [], variation: TRUE },
        { contextKind: 'device', values: ['kiosk-1'], variation: TRUE },
      ],
    });
    for (const stage of ['merge', 'rollout'] as const) {
      const { code, output } = await checkRingToss(flag, stage);
      expect(output).toContain('note  individually targeted: 2 users given true');
      expect(output).toContain('note  individually targeted: 1 user given false');
      expect(output).toContain('note  individually targeted: 1 device given true');
      expect(output).not.toContain('example.com');
      expect(code).toBe(0);
    }
  });

  it('are reported as none when there are none, or LaunchDarkly leaves them out', async () => {
    for (const targets of [[], undefined]) {
      const flag = booleanFlag({ targets, contextTargets: targets });
      const { code, output } = await checkRingToss(flag, 'rollout');
      expect(output).toContain('no individually targeted users');
      expect(code).toBe(0);
    }
  });
});

describe('flags with set values', () => {
  it('pass both stages when they are off and serve the safe value', async () => {
    for (const stage of ['merge', 'rollout'] as const) {
      const { code, output } = await checkSpeed(speedFlag(), stage, '--client-side');
      expect(output).toContain('the flag is a choice of easy, normal, hard');
      expect(output).toContain('off serves normal');
      expect(code).toBe(0);
    }
  });

  it.each([
    ['off serves another value', speedFlag({ offVariation: HARD }), 'off does not serve normal'],
    ['the flag is on/off', booleanFlag(), 'the flag is not a choice of'],
    [
      'a value is missing',
      speedFlag({}, { variations: [{ value: 'easy' }, { value: 'normal' }] }),
      'the flag is not a choice of',
    ],
    [
      'there is an extra value',
      speedFlag({}, { variations: ['easy', 'normal', 'hard', 'max'].map((value) => ({ value })) }),
      'the flag is not a choice of',
    ],
  ])('block when %s', async (_when, flag, reason) => {
    const { code, output } = await checkSpeed(flag, 'merge');
    expect(output).toContain(`FAIL  ${reason}`);
    expect(code).toBe(1);
  });

  it('block the merge stage when they are already on', async () => {
    expect((await checkSpeed(speedFlag({ on: true }), 'merge')).code).toBe(1);
  });

  it('hold every value but the safe one to the limit, added together', async () => {
    const mix = (easy: number, hard: number) => ({
      rollout: {
        variations: [
          { variation: EASY, weight: easy * 1000 },
          { variation: NORMAL, weight: (100 - easy - hard) * 1000 },
          { variation: HARD, weight: hard * 1000 },
        ],
      },
    });
    expect((await checkSpeed(speedFlag({ fallthrough: mix(5, 5) }), 'rollout')).code).toBe(0);
    const over = await checkSpeed(speedFlag({ fallthrough: mix(6, 6) }), 'rollout');
    expect(over.output).toContain('gives something other than normal to 12% of people');
    expect(over.code).toBe(1);
  });

  it('hold targeting rules to the limit unless approved', async () => {
    const flag = speedFlag({
      rules: [{ description: 'Experts', variation: HARD, clauses: [isOneOf('level', 'expert')] }],
    });
    expect((await checkSpeed(flag, 'rollout')).code).toBe(1);
    const approve = ['--approve-rule', 'Experts where level is one of expert'];
    expect((await checkSpeed(flag, 'rollout', ...approve)).code).toBe(0);
  });
});

describe('when it cannot check', () => {
  it.each([
    ['LaunchDarkly refuses the token', 401, {}],
    ['LaunchDarkly is down', 503, {}],
    ["the answer isn't JSON", 200, '<html>'],
    ['the environment is missing', 200, { variations: [], environments: {} }],
    ['the default rule is unreadable', 200, booleanFlag({ fallthrough: {} })],
    ['the default rule serves no known value', 200, booleanFlag({ fallthrough: { variation: 9 } })],
    ['a rule is unreadable', 200, booleanFlag({ rules: [{ description: 'Odd' }] })],
    ['the rules are not a list', 200, booleanFlag({ rules: {} })],
    ['the targets are not a list', 200, booleanFlag({ targets: {} })],
    [
      'a target has no known value',
      200,
      booleanFlag({ targets: [{ values: ['a'], variation: 9 }] }),
    ],
  ])('exits 2, never a pass, when %s', async (_when, status, body) => {
    answer = { status, body };
    const { code, output } = await run(['--flag', 'release-ring-toss', '--stage', 'rollout']);
    expect(output).toContain('NOT CHECKED');
    expect(code).toBe(2);
  });

  it.each([
    ['--safe-value is missing', ['--values', 'easy,normal']],
    ['--safe-value is not on the list', ['--values', 'easy,normal', '--safe-value', 'hard']],
    ['--safe-value is used alone', ['--safe-value', 'normal']],
    ['--values has one value', ['--values', 'normal', '--safe-value', 'normal']],
    ['--values repeats a value', ['--values', 'easy,easy', '--safe-value', 'easy']],
    ['--max-percent is not a number', ['--max-percent', 'lots']],
    ['an option is unknown', ['--approve-all']],
    ['an approval is only a name', ['--approve-rule', 'Beta testers']],
    ['an approval is empty', ['--approve-rule', '']],
    ['an approval has no name', ['--approve-rule', ' where group is one of beta-testers']],
    ['an approval has no values', ['--approve-rule', 'Beta testers where group is one of ']],
    ['an approval has an empty value', ['--approve-rule', 'Beta where group is one of a,,b']],
    ['an approval uses another comparison', ['--approve-rule', 'Beta where group is not a']],
    [
      'an approval repeats an attribute',
      ['--approve-rule', 'Beta where group is one of a and group is one of b'],
    ],
    ['a rule is approved twice', ['--approve-rule', APPROVE_BETA, '--approve-rule', APPROVE_BETA]],
  ])('exits 2 without calling LaunchDarkly when %s', async (_when, extra) => {
    const { code } = await run(['--flag', 'some-flag', '--stage', 'rollout', ...extra]);
    expect(code).toBe(2);
    expect(requests).toEqual([]);
  });

  it('exits 2 without calling LaunchDarkly when there is no token', async () => {
    const args = ['--flag', 'some-flag', '--stage', 'merge'];
    const { code } = await run(args, { LAUNCHDARKLY_ACCESS_TOKEN: '' });
    expect(code).toBe(2);
    expect(requests).toEqual([]);
  });

  it('never sends the token over plain HTTP to another machine', async () => {
    const args = ['--flag', 'some-flag', '--stage', 'merge'];
    const { code, output } = await run(args, { LAUNCHDARKLY_BASE_URL: 'http://example.com' });
    expect(output).toContain('must use https');
    expect(code).toBe(2);
  });
});
