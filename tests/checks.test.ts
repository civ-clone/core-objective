import {
  ObjectiveError,
  assertDefinitions,
  checkCondition,
  checkDefinitions,
} from '../checks';
import { CITY_AT, STORY } from './lib/setUp';
import CONDITION_TYPES from '../conditions';
import { expect } from 'chai';

const good = { type: 'cities-owned', count: 1 },
  // One objective with something wrong, and what is said of it.
  problemsWith = (definition: unknown): string[] =>
    checkDefinitions([definition]);

describe('checkDefinitions', (): void => {
  it('should find nothing wrong with objectives that can be used', (): void => {
    expect(checkDefinitions(STORY, [...CONDITION_TYPES, CITY_AT])).eql([]);
    expect(checkDefinitions([])).eql([]);
    expect(() =>
      assertDefinitions(STORY, [...CONDITION_TYPES, CITY_AT])
    ).not.throw();
  });

  it('should say that objectives which are not a list, or one which is not a description, can’t be read', (): void => {
    expect(checkDefinitions({ id: 'a', condition: good })).eql([
      'the objectives are not a list',
    ]);
    expect(checkDefinitions([null, 'take-ye'])).eql([
      'objective 1 is not a description',
      'objective 2 is not a description',
    ]);
  });

  it('should ask for an id of lower-case words', (): void => {
    expect(problemsWith({ condition: good })).eql([
      'objective 1 needs an `id` of lower-case words and digits, joined by `-`, `.`, `:` or `/`',
    ]);
    expect(problemsWith({ id: 'Take Ye', condition: good })).eql([
      "objective 1 needs an `id` of lower-case words and digits, joined by `-`, `.`, `:` or `/`, and has 'Take Ye'",
    ]);
    expect(
      problemsWith({ id: 'three-kingdoms:wei/take-ye.2', condition: good })
    ).eql([]);
  });

  it('should say which id is used twice, and which is already defined', (): void => {
    expect(
      checkDefinitions([
        { id: 'take-ye', condition: good },
        { id: 'take-ye', condition: good },
        { id: 'hold-ye', condition: good },
      ])
    ).eql(["the id 'take-ye' is used by 2 objectives"]);

    expect(
      checkDefinitions([{ id: 'take-ye', condition: good }], undefined, [
        'take-ye',
      ])
    ).eql(["the objective 'take-ye' is already defined in this game"]);
  });

  it('should say which condition type is unknown, and which there are', (): void => {
    expect(
      problemsWith({ id: 'a', condition: { type: 'wonders-built', count: 1 } })
    ).eql([
      "the objective 'a': its condition is of the type 'wonders-built', which nothing loaded here has registered (there are: advance-known, all-of, any-of, cities-owned, city-held, counted, gold-held, improvement-built, players-met, tiles-seen, turn-reached, units-in-area, units-left, units-owned, year-reached)",
    ]);
    expect(
      problemsWith({ id: 'a', condition: good, failsWhen: { type: 'never' } })
    ).eql([
      "the objective 'a': its `failsWhen` is of the type 'never', which nothing loaded here has registered (there are: advance-known, all-of, any-of, cities-owned, city-held, counted, gold-held, improvement-built, players-met, tiles-seen, turn-reached, units-in-area, units-left, units-owned, year-reached)",
    ]);
  });

  it('should know a condition type it is told of', (): void => {
    const wonders = {
      name: 'wonders-built',
      evaluate: () => ({ current: 0, target: 1 }),
    };

    expect(
      checkDefinitions(
        [{ id: 'a', condition: { type: 'wonders-built' } }],
        [wonders]
      )
    ).eql([]);
    // Only those it is told of.
    expect(checkDefinitions([{ id: 'a', condition: good }], [wonders])).eql([
      "the objective 'a': its condition is of the type 'cities-owned', which nothing loaded here has registered (there are: wonders-built)",
    ]);
  });

  it('should say what is not a condition, and that a condition holds no function', (): void => {
    expect(problemsWith({ id: 'a' })).eql([
      "the objective 'a': its condition is not a condition: an object with a `type`, the name of a condition type",
    ]);
    expect(problemsWith({ id: 'a', condition: 'cities-owned' })).eql([
      "the objective 'a': its condition is not a condition: an object with a `type`, the name of a condition type",
    ]);
    expect(problemsWith({ id: 'a', condition: (): boolean => true })).eql([
      "the objective 'a': its condition holds a function: a condition is plain data, read by its type",
    ]);
    expect(
      problemsWith({
        id: 'a',
        condition: {
          type: 'all-of',
          conditions: [good, { type: 'cities-owned', count: (): number => 3 }],
        },
      })
    ).eql([
      "the objective 'a': its condition holds a function (`conditions.1.count`): a condition is plain data, read by its type",
    ]);
  });

  it('should say what each built-in condition type needs', (): void => {
    const said = (condition: object): string[] =>
      problemsWith({ id: 'a', condition }).map((problem) =>
        problem.replace("the objective 'a': its condition ", '')
      );

    expect(said({ type: 'cities-owned' })).eql([
      '(cities-owned) needs `count`, a whole number above nought',
    ]);
    expect(said({ type: 'cities-owned', count: 0 })).length(1);
    expect(said({ type: 'tiles-seen', count: 2.5 })).eql([
      '(tiles-seen) needs `count`, a whole number above nought',
    ]);
    expect(said({ type: 'gold-held', count: '100' })).eql([
      '(gold-held) needs `count`, a whole number above nought',
    ]);
    expect(said({ type: 'city-held' })).eql([
      "(city-held) needs `city`, the city's id (`cityIdAt`)",
    ]);
    expect(said({ type: 'city-held', city: 7 })).eql([
      "(city-held) needs `city`, the city's id (`cityIdAt`)",
    ]);
    expect(said({ type: 'city-held', city: 'City-1', orDestroyed: 'yes' })).eql(
      ['(city-held) has an `orDestroyed` that is neither true nor false']
    );
    expect(said({ type: 'city-held', city: 'City-1', orDestroyed: true })).eql(
      []
    );
    expect(said({ type: 'counted' })).eql([
      '(counted) needs `count`, a whole number above nought',
    ]);
    expect(said({ type: 'counted', count: 3 })).eql([]);
    expect(said({ type: 'city-held', city: 'City-1' })).eql([]);
    expect(said({ type: 'advance-known' })).eql([
      "(advance-known) needs `advance`, an advance's class name",
    ]);
    expect(said({ type: 'players-met' })).eql([
      "(players-met) needs one of `count`, a whole number above nought, and `civilization`, a civilization's class name",
    ]);
    expect(said({ type: 'players-met', count: -1 })).eql([
      '(players-met) needs `count` to be a whole number above nought',
    ]);
    expect(said({ type: 'players-met', civilization: 7 })).eql([
      "(players-met) needs `civilization` to be a civilization's class name",
    ]);
    expect(said({ type: 'players-met', civilization: 'Wu' })).eql([]);
    expect(said({ type: 'year-reached', year: '208' })).eql([
      '(year-reached) needs `year`, a whole number',
    ]);
    // A year before the common era is a year.
    expect(said({ type: 'year-reached', year: -4000 })).eql([]);
    expect(said({ type: 'units-owned', count: 0 })).eql([
      "(units-owned) needs `unit`, a unit's class name",
      '(units-owned) needs `count` to be a whole number above nought, or left out',
    ]);
    expect(said({ type: 'units-owned', unit: 'Junk' })).eql([]);
    expect(said({ type: 'all-of' })).eql([
      '(all-of) needs `conditions`, a list of one or more conditions',
    ]);
    expect(said({ type: 'any-of', conditions: [] })).eql([
      '(any-of) needs `conditions`, a list of one or more conditions',
    ]);
  });

  it('should say which parameter a condition doesn’t take, so a slip isn’t read as one left out', (): void => {
    expect(
      problemsWith({
        id: 'a',
        condition: { type: 'units-owned', unit: 'Junk', cuont: 3 },
      })
    ).eql([
      "the objective 'a': its condition (units-owned) has `cuont`, which it doesn't take (it takes: `unit`, `count`)",
    ]);
    expect(
      problemsWith({
        id: 'a',
        // A city is found by its id alone: neither by its name, which can be changed, nor by its tile, where
        //  another can be founded once it is destroyed.
        condition: {
          type: 'city-held',
          city: 'City-1',
          name: 'Ye',
          at: { x: 1, y: 1 },
        },
      })
    ).eql([
      "the objective 'a': its condition (city-held) has `name`, `at`, which it doesn't take (it takes: `city`, `orDestroyed`)",
    ]);
    // A type that doesn't say what it takes is let through.
    expect(
      checkCondition({ type: 'open', anything: 1 }, 'its condition', [
        { name: 'open', evaluate: () => ({ current: 0, target: 1 }) },
      ])
    ).eql([]);
  });

  it('should say where in a condition made of others the problem is', (): void => {
    expect(
      problemsWith({
        id: 'a',
        condition: {
          type: 'all-of',
          conditions: [
            good,
            { type: 'gold-held' },
            {
              type: 'any-of',
              conditions: [{ type: 'no-such' }, 'cities-owned'],
            },
          ],
        },
      })
    ).eql([
      "the objective 'a': its condition: condition 2 of its `conditions` (gold-held) needs `count`, a whole number above nought",
      "the objective 'a': its condition: condition 3 of its `conditions`: condition 1 of its `conditions` is of the type 'no-such', which nothing loaded here has registered (there are: advance-known, all-of, any-of, cities-owned, city-held, counted, gold-held, improvement-built, players-met, tiles-seen, turn-reached, units-in-area, units-left, units-owned, year-reached)",
      "the objective 'a': its condition: condition 3 of its `conditions`: condition 2 of its `conditions` is not a condition: an object with a `type`, the name of a condition type",
    ]);
  });

  it('should say which requirement is no objective, is no id, or is the objective itself', (): void => {
    expect(
      checkDefinitions([
        { id: 'a', condition: good, requires: ['b', 'c', 7, 'a'] },
        { id: 'b', condition: good, requires: 'a' },
      ])
    ).eql([
      "the objective 'a' requires 'c', which is no objective's id",
      "the objective 'a' requires 7, which is not an id",
      "the objective 'a' requires itself, so it could never be active",
      "the objective 'b': its `requires` is not a list of ids",
    ]);
    // One already defined can be required.
    expect(
      checkDefinitions(
        [{ id: 'a', condition: good, requires: ['earlier'] }],
        undefined,
        ['earlier']
      )
    ).eql([]);
  });

  it('should say which objectives require each other in a circle, each circle once', (): void => {
    expect(
      checkDefinitions([
        { id: 'a', condition: good, requires: ['b'] },
        { id: 'b', condition: good, requires: ['c'] },
        { id: 'c', condition: good, requires: ['a'] },
        // Leads into the circle, and is in none.
        { id: 'd', condition: good, requires: ['a'] },
        { id: 'e', condition: good, requires: ['f'] },
        { id: 'f', condition: good, requires: ['e'] },
        { id: 'g', condition: good, requires: ['d'] },
      ])
    ).eql([
      "the objective 'a' requires 'b', which requires 'c', which requires 'a': a circle, so none of them could ever be active",
      "the objective 'e' requires 'f', which requires 'e': a circle, so none of them could ever be active",
    ]);
  });

  it('should follow a long tangle of requirements quickly', (): void => {
    // Each requires the two before it: walked afresh from each, the ways through double with every step.
    const tangle = Array.from({ length: 200 }, (_, index) => ({
        id: `step-${index}`,
        condition: good,
        requires: [index - 1, index - 2]
          .filter((other) => other >= 0)
          .map((other) => `step-${other}`),
      })),
      started = Date.now();

    expect(checkDefinitions(tangle)).eql([]);
    expect(Date.now() - started).below(1000);
  });

  it('should say that a group which is not a name is none', (): void => {
    expect(problemsWith({ id: 'a', group: 'story', condition: good })).eql([]);
    expect(problemsWith({ id: 'a', group: ' ', condition: good })).eql([
      "the objective 'a': its `group` is not a name",
    ]);
    expect(problemsWith({ id: 'a', group: 7, condition: good })).length(1);
  });

  it('should say what is wrong with a reward', (): void => {
    const said = (reward: unknown): string[] =>
      problemsWith({ id: 'a', condition: good, reward });

    expect(said({ gold: 100 })).eql([]);
    expect(said(100)).eql([
      "the objective 'a': its reward is not a description",
    ]);
    expect(said({})).eql([
      "the objective 'a': its reward needs `gold`, a whole number above nought",
    ]);
    expect(said({ gold: 0 })).eql([
      "the objective 'a': its reward needs `gold`, a whole number above nought",
    ]);
    expect(said({ gold: 12.5 })).length(1);
    expect(said({ gold: 100, unit: 'Junk' })).eql([
      "the objective 'a': its reward has `unit`, and the only reward there is so far is `gold`",
    ]);
  });

  it('should say what is wrong with an ending for a failure', (): void => {
    const failsWhen = { type: 'units-left' },
      condition = { type: 'turn-reached', turn: 5 };

    expect(
      problemsWith({
        id: 'a',
        condition,
        failsWhen,
        failureEndsGame: { reason: 'king-fallen' },
      })
    ).eql([]);
    expect(
      problemsWith({
        id: 'a',
        condition,
        failsWhen,
        failureEndsGame: { reason: 'King Fallen' },
      })
    ).eql([
      "the objective 'a': its `failureEndsGame` needs a `reason` of lower-case words joined by hyphens",
    ]);
    expect(
      problemsWith({
        id: 'a',
        condition,
        failureEndsGame: { reason: 'king-fallen', winner: true },
      })
    ).eql([
      "the objective 'a': its `failureEndsGame` has only a `reason`: nobody wins by failing",
      "the objective 'a' has a `failureEndsGame` and no `failsWhen`, so it could never fail",
    ]);
  });

  it('should refuse parameters of the battle conditions that can’t be read', (): void => {
    const count = (condition: object): number =>
      problemsWith({ id: 'a', condition }).length;

    expect(count({ type: 'units-left', count: 0, unit: 'Junk' })).equal(0);
    expect(count({ type: 'units-left', count: -1 })).equal(1);
    expect(count({ type: 'units-left', unit: '' })).equal(1);
    expect(count({ type: 'units-left', civilization: 3 })).equal(1);
    expect(
      count({
        type: 'units-in-area',
        area: { x: 0, y: 0, width: 1, height: 1 },
      })
    ).equal(0);
    expect(count({ type: 'units-in-area' })).equal(1);
    expect(
      count({
        type: 'units-in-area',
        area: { x: 0, y: 0, width: 0, height: 1 },
      })
    ).equal(1);
    expect(count({ type: 'turn-reached', turn: 1.5 })).equal(1);
    expect(count({ type: 'improvement-built', improvement: 'Keep' })).equal(0);
    expect(count({ type: 'improvement-built' })).equal(1);
  });

  it('should say what is wrong with an ending', (): void => {
    const said = (endsGame: unknown): string[] =>
      problemsWith({ id: 'a', condition: good, endsGame });

    expect(said({ reason: 'wei-unites-the-north' })).eql([]);
    expect(said({ reason: 'time-up', winner: false })).eql([]);
    expect(said(true)).eql([
      "the objective 'a': its `endsGame` needs a `reason` of lower-case words joined by hyphens",
    ]);
    expect(said({ reason: 'Wei wins!' })).length(1);
    expect(said({ reason: 'time-up', winnner: false })).eql([
      "the objective 'a': its `endsGame` has `winnner`, and an ending has only `reason` and `winner`",
    ]);
    expect(said({ reason: 'time-up', winner: 'nobody' })).eql([
      "the objective 'a': its `endsGame` has a `winner` that is neither `true` nor `false`",
    ]);
  });

  it('should say which keys an objective doesn’t have, so a slip of the hand isn’t passed over', (): void => {
    expect(
      problemsWith({
        id: 'a',
        condition: good,
        require: ['b'],
        title: 'Take Ye',
      })
    ).eql([
      "the objective 'a' has `require`, `title`, which an objective doesn't have (it has: `id`, `group`, `condition`, `requires`, `reward`, `endsGame`, `failsWhen`, `failureEndsGame`)",
    ]);
  });

  it('should find every problem, and not only the first', (): void => {
    const problems = checkDefinitions([
      { id: 'a', condition: { type: 'cities-owned' }, requires: ['z'] },
      { id: 'a', condition: good, reward: { gold: -5 } },
      { id: 'b', condition: { type: 'no-such' }, endsGame: {} },
    ]);

    expect(problems).length(6);
    expect(() =>
      assertDefinitions([{ id: 'b', condition: { type: 'no-such' } }])
    ).throw(
      ObjectiveError,
      /^The objectives can't be used:\n- the objective 'b'/
    );

    try {
      assertDefinitions([
        { id: 'a', condition: { type: 'cities-owned' }, requires: ['z'] },
      ]);
      expect.fail('it should have thrown');
    } catch (error) {
      expect(error).instanceOf(ObjectiveError);
      expect((error as ObjectiveError).problems).eql([
        "the objective 'a': its condition (cities-owned) needs `count`, a whole number above nought",
        "the objective 'a' requires 'z', which is no objective's id",
      ]);
    }
  });

  it('should never throw, whatever it is given', (): void => {
    const unreadable = Object.create(null);

    [
      undefined,
      null,
      7,
      [undefined],
      [[]],
      [{ id: unreadable, condition: unreadable }],
      [{ id: 'a', condition: { type: unreadable } }],
      [{ id: 'a', condition: good, requires: [unreadable], reward: [] }],
      // A gap in a list.
      // eslint-disable-next-line no-sparse-arrays
      [, { id: 'a', condition: good }],
    ].forEach((definitions: unknown): void => {
      expect(() => checkDefinitions(definitions)).not.throw();
      expect(checkDefinitions(definitions)).not.eql([]);
    });
  });

  it('should say that a condition type’s own check failed, and not fail with it', (): void => {
    expect(
      checkCondition({ type: 'broken' }, 'its condition', [
        {
          name: 'broken',
          check: (): string[] => {
            throw new Error('not ready');
          },
          evaluate: () => ({ current: 0, target: 1 }),
        },
      ])
    ).eql(["its condition (broken) couldn't be checked: 'not ready'"]);
  });
});
