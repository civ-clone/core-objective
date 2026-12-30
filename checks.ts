import CONDITION_TYPES, { ObjectiveConditionType } from './conditions';
import { ObjectiveCondition, ObjectiveDefinition } from './ObjectiveDefinition';

/** What is wrong with some objectives, every problem found and not only the first: `problems` has one line for each. */
export class ObjectiveError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(
      `The objectives can't be used:\n${problems
        .map((problem: string): string => `- ${problem}`)
        .join('\n')}`
    );

    this.name = 'ObjectiveError';
    this.problems = problems;
  }
}

/** What an objective's id must be: lower-case words and digits, joined by single `-`, `.`, `:` or `/`. */
const ID = /^[a-z0-9]+([-.:/][a-z0-9]+)*$/;

/** What a reason for the game ending must be, as core-turn-based-game's are: lower-case words joined by hyphens. */
const REASON = /^[a-z]+(-[a-z]+)*$/;

/** What a condition type's name must be. */
export const CONDITION_TYPE_NAME =
  /^([a-z0-9]+(-[a-z0-9]+)*:)?[a-z0-9]+(-[a-z0-9]+)*$/;

const KEYS = [
  'id',
  'group',
  'condition',
  'requires',
  'reward',
  'endsGame',
  'failsWhen',
  'failureEndsGame',
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` as words for a problem: never throws, as `String` does for an object with no way to be a string. */
const said = (value: unknown): string => {
  try {
    return typeof value === 'string' ? `'${value}'` : String(value);
  } catch {
    return `a value that can't be read (${typeof value})`;
  }
};

const listed = (names: string[]): string =>
  names.map((name: string): string => `\`${name}\``).join(', ');

// Where in `value` there is a function, as a path (`conditions.0.when`), or `null`: a condition is plain data.
const functionIn = (
  value: unknown,
  path: string[] = [],
  seen: Set<unknown> = new Set()
): string | null => {
  if (typeof value === 'function') {
    return path.join('.');
  }

  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return null;
  }

  seen.add(value);

  for (const [key, held] of Object.entries(value)) {
    const found = functionIn(held, [...path, key], seen);

    if (found !== null) {
      return found;
    }
  }

  return null;
};

/**
 * What is wrong with `condition`, said of `what` ("its condition"): none for one that can be read. `types` are the
 *  condition types it may be of.
 */
export const checkCondition = (
  condition: unknown,
  what: string,
  types: Iterable<ObjectiveConditionType> = CONDITION_TYPES
): string[] => {
  const byName = new Map<string, ObjectiveConditionType>(
      Array.from(types).map((type) => [type.name, type])
    ),
    held = functionIn(condition);

  if (held !== null) {
    return [
      `${what} holds a function${
        held === '' ? '' : ` (\`${held}\`)`
      }: a condition is plain data, read by its type`,
    ];
  }

  const check = (nested: unknown, nestedWhat: string): string[] => {
    if (!isObject(nested) || typeof nested.type !== 'string') {
      return [
        `${nestedWhat} is not a condition: an object with a \`type\`, the name of a condition type`,
      ];
    }

    const type = byName.get(nested.type);

    if (type === undefined) {
      return [
        `${nestedWhat} is of the type '${
          nested.type
        }', which nothing loaded here has registered (there are: ${[
          ...byName.keys(),
        ]
          .sort()
          .join(', ')})`,
      ];
    }

    const { parameters } = type,
      others =
        parameters === undefined
          ? []
          : Object.keys(nested).filter(
              (key: string): boolean =>
                key !== 'type' && !parameters.includes(key)
            ),
      mistaken =
        others.length === 0
          ? []
          : [
              `${nestedWhat} (${type.name}) has ${listed(
                others
              )}, which it doesn't take${
                parameters === undefined || parameters.length === 0
                  ? ''
                  : ` (it takes: ${listed([...parameters])})`
              }`,
            ];

    // What the conditions it holds were found to have wrong: each already says where it is, so is passed on whole.
    const whole = new Set<string>();

    try {
      return [
        ...mistaken,
        ...(
          type.check?.(nested as ObjectiveCondition, {
            nested: (inner: unknown, innerWhat: string): string[] => {
              const found = check(inner, `${nestedWhat}: ${innerWhat}`);

              found.forEach((problem: string) => whole.add(problem));

              return found;
            },
          }) ?? []
        ).map((problem: string): string =>
          whole.has(problem)
            ? problem
            : `${nestedWhat} (${type.name}) ${problem}`
        ),
      ];
    } catch (error) {
      return [
        `${nestedWhat} (${type.name}) couldn't be checked: ${said(
          (error as Error)?.message ?? error
        )}`,
      ];
    }
  };

  return check(condition, what);
};

// The first circle of requirements found from `id`, as the ids round it (the first again at the end), or `null`.
//  `clear` are the ids already known to lead to no circle, so each is walked once however many require it.
const circleFrom = (
  id: string,
  requires: Map<string, string[]>,
  clear: Set<string>,
  path: string[] = []
): string[] | null => {
  if (clear.has(id)) {
    return null;
  }

  const at = path.indexOf(id);

  if (at !== -1) {
    return [...path.slice(at), id];
  }

  for (const required of requires.get(id) ?? []) {
    const circle = circleFrom(required, requires, clear, [...path, id]);

    if (circle !== null) {
      return circle;
    }
  }

  clear.add(id);

  return null;
};

/**
 * What is wrong with `definitions`, in plain language, with no game needed: none for objectives that can be used.
 *  For a plugin's own tests, and what `defineObjectives` refuses them for.
 *
 * `types` are the condition types a condition may be of: the built-in ones, without. `known` are the ids of objectives
 *  already defined, which these may require and may not repeat.
 *
 * It doesn't ask whether what a condition names (an advance, a unit, a city) is in the game: a name nothing has is
 *  simply never met.
 */
export const checkDefinitions = (
  definitions: unknown,
  types: Iterable<ObjectiveConditionType> = CONDITION_TYPES,
  known: Iterable<string> = []
): string[] => {
  if (!Array.isArray(definitions)) {
    return ['the objectives are not a list'];
  }

  const problems: string[] = [],
    typeList = Array.from(types),
    knownIds = new Set(known),
    counts = new Map<string, number>(),
    requires = new Map<string, string[]>(),
    list: unknown[] = Array.from(definitions);

  list.forEach((definition: unknown): void => {
    if (isObject(definition) && typeof definition.id === 'string') {
      counts.set(definition.id, (counts.get(definition.id) ?? 0) + 1);
    }
  });

  counts.forEach((count: number, id: string): void => {
    if (count > 1) {
      problems.push(`the id '${id}' is used by ${count} objectives`);
    }

    if (knownIds.has(id)) {
      problems.push(`the objective '${id}' is already defined in this game`);
    }
  });

  list.forEach((definition: unknown, index: number): void => {
    if (!isObject(definition)) {
      problems.push(`objective ${index + 1} is not a description`);

      return;
    }

    const { id } = definition;

    if (typeof id !== 'string' || !ID.test(id)) {
      problems.push(
        `objective ${
          index + 1
        } needs an \`id\` of lower-case words and digits, joined by \`-\`, \`.\`, \`:\` or \`/\`${
          id === undefined ? '' : `, and has ${said(id)}`
        }`
      );

      return;
    }

    const the = `the objective '${id}'`,
      unknown = Object.keys(definition).filter(
        (key: string): boolean => !KEYS.includes(key)
      );

    if (unknown.length > 0) {
      problems.push(
        `${the} has ${listed(
          unknown
        )}, which an objective doesn't have (it has: ${listed(KEYS)})`
      );
    }

    if (
      definition.group !== undefined &&
      (typeof definition.group !== 'string' || definition.group.trim() === '')
    ) {
      problems.push(`${the}: its \`group\` is not a name`);
    }

    problems.push(
      ...checkCondition(definition.condition, `${the}: its condition`, typeList)
    );

    if (definition.failsWhen !== undefined) {
      problems.push(
        ...checkCondition(
          definition.failsWhen,
          `${the}: its \`failsWhen\``,
          typeList
        )
      );
    }

    if (definition.requires !== undefined) {
      if (!Array.isArray(definition.requires)) {
        problems.push(`${the}: its \`requires\` is not a list of ids`);
      } else {
        const required: string[] = [];

        Array.from(definition.requires).forEach((other: unknown): void => {
          if (typeof other !== 'string') {
            problems.push(`${the} requires ${said(other)}, which is not an id`);
          } else if (other === id) {
            problems.push(
              `${the} requires itself, so it could never be active`
            );
          } else if (!counts.has(other) && !knownIds.has(other)) {
            problems.push(
              `${the} requires '${other}', which is no objective's id`
            );
          } else {
            required.push(other);
          }
        });

        requires.set(id, required);
      }
    }

    if (definition.reward !== undefined) {
      const { reward } = definition;

      if (!isObject(reward)) {
        problems.push(`${the}: its reward is not a description`);
      } else {
        const others = Object.keys(reward).filter(
          (key: string): boolean => key !== 'gold'
        );

        if (others.length > 0) {
          problems.push(
            `${the}: its reward has ${listed(
              others
            )}, and the only reward there is so far is \`gold\``
          );
        }

        if (
          'gold' in reward
            ? !Number.isInteger(reward.gold) || (reward.gold as number) <= 0
            : others.length === 0
        ) {
          problems.push(
            `${the}: its reward needs \`gold\`, a whole number above nought`
          );
        }
      }
    }

    if (definition.failureEndsGame !== undefined) {
      const { failureEndsGame } = definition;

      if (
        !isObject(failureEndsGame) ||
        typeof failureEndsGame.reason !== 'string' ||
        !REASON.test(failureEndsGame.reason)
      ) {
        problems.push(
          `${the}: its \`failureEndsGame\` needs a \`reason\` of lower-case words joined by hyphens`
        );
      } else if (Object.keys(failureEndsGame).length > 1) {
        problems.push(
          `${the}: its \`failureEndsGame\` has only a \`reason\`: nobody wins by failing`
        );
      }

      if (definition.failsWhen === undefined) {
        problems.push(
          `${the} has a \`failureEndsGame\` and no \`failsWhen\`, so it could never fail`
        );
      }
    }

    if (definition.endsGame !== undefined) {
      const { endsGame } = definition;

      if (
        !isObject(endsGame) ||
        typeof endsGame.reason !== 'string' ||
        !REASON.test(endsGame.reason)
      ) {
        problems.push(
          `${the}: its \`endsGame\` needs a \`reason\` of lower-case words joined by hyphens`
        );
      } else {
        const others = Object.keys(endsGame).filter(
          (key: string): boolean => !['reason', 'winner'].includes(key)
        );

        if (others.length > 0) {
          problems.push(
            `${the}: its \`endsGame\` has ${listed(
              others
            )}, and an ending has only \`reason\` and \`winner\``
          );
        }

        if (
          endsGame.winner !== undefined &&
          typeof endsGame.winner !== 'boolean'
        ) {
          problems.push(
            `${the}: its \`endsGame\` has a \`winner\` that is neither \`true\` nor \`false\``
          );
        }
      }
    }
  });

  // Each circle once, whichever of its objectives it is found from.
  const told = new Set<string>(),
    clear = new Set<string>();

  [...requires.keys()].forEach((id: string): void => {
    const circle = circleFrom(id, requires, clear);

    if (circle === null) {
      return;
    }

    const key = [...new Set(circle)].sort().join('\n');

    if (told.has(key)) {
      return;
    }

    told.add(key);

    const [first, ...rest] = circle;

    problems.push(
      `the objective '${first}' requires ${rest
        .map((other: string): string => `'${other}'`)
        .join(
          ', which requires '
        )}: a circle, so none of them could ever be active`
    );
  });

  return problems;
};

/** Throws an `ObjectiveError` with everything `checkDefinitions` finds wrong, if anything is. */
export function assertDefinitions(
  definitions: unknown,
  types: Iterable<ObjectiveConditionType> = CONDITION_TYPES,
  known: Iterable<string> = []
): asserts definitions is ObjectiveDefinition[] {
  const problems = checkDefinitions(definitions, types, known);

  if (problems.length > 0) {
    throw new ObjectiveError(problems);
  }
}

export default checkDefinitions;
