import { ObjectiveCondition, ObjectiveProgress } from './ObjectiveDefinition';
import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

/** What a condition type is given to read a condition for one player. */
export type ConditionContext = {
  game: Game;
  player: Player;
  /** How far along another condition is for the same player, for a type made of other conditions (`all-of`). */
  evaluate(condition: ObjectiveCondition): ObjectiveProgress;
  /**
   * What has been counted towards the objective being checked (`advanceObjective`): nought for a condition read on
   *  its own, with no objective.
   */
  count(): number;
  /**
   * Warns of something wrong with a condition that its check couldn't have known (a city that isn't in the game),
   *  once a game for each `key`.
   */
  warn(key: string, message: string): void;
  /** The treasury the player's gold is in (`registerObjectives`' `gold`), or `null` when they have none. */
  treasury(): PlayerTreasury | null;
};

/** What a condition type is given to check a condition's parameters. */
export type ConditionCheck = {
  /**
   * The problems with another condition held by this one, said of `what` ("condition 2 of its `conditions`"): return
   *  them as they are, with the type's own.
   */
  nested(condition: unknown, what: string): string[];
};

/**
 * A kind of condition, by the name a definition gives as its `type`. Any package can add one to a game with
 *  `registerConditionType`.
 */
export type ObjectiveConditionType = {
  /**
   * Lower-case words joined by hyphens (`cities-owned`), after its owner's name and a `:` for a package's own
   *  (`my-plugin:turns-played`), so two packages can't meet on a name.
   */
  name: string;
  /**
   * The parameters a condition of this type takes, besides its `type`. Given them, a condition with any other is
   *  refused, so a slip (`cuont`) isn't read as a parameter left out. Without, anything is let through.
   */
  parameters?: readonly string[];
  /**
   * What is wrong with a condition's parameters, in plain language, each as what follows "its condition": "needs
   *  `count`, a whole number above nought". None, or no `check`, for a condition that can be read.
   */
  check?(condition: ObjectiveCondition, check: ConditionCheck): string[];
  /**
   * How far along the condition is for `context.player`, read from the game as it stands. It is called at the start
   *  of each of the player's turns while the objective is active, as it is assigned, and, held by an `all-of`, each
   *  time the player's data is made to be sent, so it should be quick. That may be before the player has a world,
   *  research or a treasury: read anything missing as nought. One that throws is read as not met, with a warning.
   */
  evaluate(
    condition: ObjectiveCondition,
    context: ConditionContext
  ): ObjectiveProgress;
};

type Named = { name: string; type?: string };

/**
 * Whether `value`'s class, or one it extends, is called `name`: by the name a save has for it (`GoldYield`) or the
 *  class's own (`Gold`).
 */
export const isA = (value: unknown, name: string): boolean => {
  let Class: unknown =
    typeof value === 'function'
      ? value
      : (value as { constructor?: unknown } | null | undefined)?.constructor;

  while (typeof Class === 'function' && Class !== Function.prototype) {
    if (Class.name === name || typeNameOf(Class as Named) === name) {
      return true;
    }

    Class = Object.getPrototypeOf(Class);
  }

  return false;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

const needsCount = (condition: ObjectiveCondition): string[] =>
  isCount(condition.count)
    ? []
    : ['needs `count`, a whole number above nought'];

const met = (is: boolean): ObjectiveProgress => ({
  current: is ? 1 : 0,
  target: 1,
});

const isMet = ({ current, target }: ObjectiveProgress): boolean =>
  current >= target;

/**
 * The city in `game` with the id `id`, standing or destroyed, or `null`. Looked for in `game`'s own cities: a game
 *  made to load into holds its own cities, under the ids the game it was saved from had.
 */
export const cityById = (game: Game, id: unknown): City | null =>
  typeof id !== 'string'
    ? null
    : game.cities.entries().find((city: City): boolean => city.id() === id) ??
      null;

/**
 * The id of the city on the tile at `x`, `y`, for a `city-held` condition, or `null` when none was ever founded there:
 *  for a scenario, which places its cities by position, to name them once they are placed.
 *
 * It is the first city founded on the tile, standing or destroyed, and so the same answer after that city has been
 *  destroyed and another founded where it stood, and the same again in a game loaded from a save: definitions aren't
 *  saved, so a plugin asks again as it defines its objectives in the loaded game.
 */
export const cityIdAt = (
  game: Game,
  { x, y }: { x: number; y: number }
): string | null =>
  game.cities
    .entries()
    .find(
      (city: City): boolean => city.tile().x() === x && city.tile().y() === y
    )
    ?.id() ?? null;

const citiesOf = ({ game, player }: ConditionContext): City[] =>
  game.cities
    .getByPlayer(player)
    .filter((city: City): boolean => !city.destroyed());

// Everyone the player has had anything to do with: each interaction (a contact, a treaty, a talk) is between players
//  who have met.
const metBy = ({ game, player }: ConditionContext): Player[] => [
  ...new Set(
    game.interactions
      .getByPlayer(player)
      .flatMap((interaction): Player[] => interaction.players())
      .filter((other: Player): boolean => other !== player)
  ),
];

// Whether `player` is of the civilization called `name`: not, while they have none (asking throws).
const isOfCivilization = (player: Player, name: string): boolean => {
  try {
    return isA(player.civilization(), name);
  } catch {
    return false;
  }
};

const optionalCount = (count: unknown): string[] =>
  count === undefined || isCount(count)
    ? []
    : ['needs `count` to be a whole number above nought, or left out'];

const optionalName = (name: string, value: unknown, what: string): string[] =>
  value === undefined || isText(value)
    ? []
    : [`needs \`${name}\` to be ${what}'s class name, or left out`];

/** A rectangle of the map: its north-west tile, and how many tiles it goes east and south. It doesn't go round an edge. */
export type Area = { x: number; y: number; width: number; height: number };

const isArea = (value: unknown): value is Area =>
  isObject(value) &&
  [value.x, value.y].every(
    (at: unknown): boolean => Number.isInteger(at) && (at as number) >= 0
  ) &&
  isCount(value.width) &&
  isCount(value.height) &&
  Object.keys(value).length === 4;

const nestedConditions = (
  condition: ObjectiveCondition,
  check: ConditionCheck
): string[] => {
  const { conditions } = condition;

  if (!Array.isArray(conditions) || conditions.length === 0) {
    return ['needs `conditions`, a list of one or more conditions'];
  }

  return Array.from(conditions).flatMap((nested: unknown, index: number) =>
    check.nested(nested, `condition ${index + 1} of its \`conditions\``)
  );
};

const progressOfEach = (
  condition: ObjectiveCondition,
  context: ConditionContext
): ObjectiveProgress[] =>
  (Array.isArray(condition.conditions) ? condition.conditions : []).map(
    (nested: ObjectiveCondition): ObjectiveProgress => context.evaluate(nested)
  );

/**
 * The condition types every game has.
 *
 * | `type` | Parameters | Met when the player… |
 * | - | - | - |
 * | `cities-owned` | `count` | has that many cities |
 * | `city-held` | `city` (a city's id), `orDestroyed` (optional) | holds that city, or with `orDestroyed`, holds it or it has been destroyed |
 * | `tiles-seen` | `count` | has seen that many tiles |
 * | `advance-known` | `advance` (a class name) | has discovered it |
 * | `players-met` | `count`, or `civilization` (a class name) | has met that many other players, or that one |
 * | `year-reached` | `year` | is in that year or a later one |
 * | `gold-held` | `count` | has that much gold |
 * | `units-owned` | `unit` (a class name), `count` (1 without) | has that many units of that class, or of one that extends it |
 * | `units-left` | `count` (none without), `unit` and `civilization` (class names, both optional) | has no more than that many units left; with `civilization`, when that civilization's players have no more. With `unit`, of that class. Met from the start by a player who has none yet |
 * | `units-in-area` | `area` (`{ x, y, width, height }`), `count` (1 without), `unit` (optional) | has that many units on those tiles |
 * | `turn-reached` | `turn` | is in that turn or a later one |
 * | `improvement-built` | `improvement` (a class name), `count` (1 without) | has that city improvement in that many cities |
 * | `all-of` | `conditions` | meets every one of them |
 * | `any-of` | `conditions` | meets one of them |
 * | `counted` | `count` | has had that much counted towards the objective, by `advanceObjective` |
 */
export const CONDITION_TYPES: readonly ObjectiveConditionType[] = [
  {
    name: 'cities-owned',
    parameters: ['count'],
    check: needsCount,
    evaluate: (condition, context) => ({
      current: citiesOf(context).length,
      target: condition.count as number,
    }),
  },
  {
    name: 'city-held',
    // The city itself, by its id, and neither its name nor its tile: a city can be renamed to anything by whoever
    //  holds it, and once it is destroyed another can be founded where it stood, under its name even.
    parameters: ['city', 'orDestroyed'],
    check: ({ city, orDestroyed }) => [
      ...(isText(city) ? [] : ["needs `city`, the city's id (`cityIdAt`)"]),
      ...(orDestroyed === undefined || typeof orDestroyed === 'boolean'
        ? []
        : ['has an `orDestroyed` that is neither true nor false']),
    ],
    evaluate: ({ city: id, orDestroyed }, context) => {
      const city = cityById(context.game, id);

      if (city === null) {
        context.warn(
          `city:${String(id)}`,
          `no city in this game has the id '${String(
            id
          )}', so a \`city-held\` condition that names it is never met.`
        );

        return met(false);
      }

      // Asked of the city, and before whose it is: a destroyed city still says who held it last.
      if (city.destroyed()) {
        return met(orDestroyed === true);
      }

      return met(city.player() === context.player);
    },
  },
  {
    name: 'tiles-seen',
    parameters: ['count'],
    check: needsCount,
    evaluate: (condition, { game, player }) => ({
      current: game.playerWorlds
        .getBy('player', player)
        .reduce(
          (total: number, playerWorld): number =>
            total + playerWorld.entries().length,
          0
        ),
      target: condition.count as number,
    }),
  },
  {
    name: 'advance-known',
    parameters: ['advance'],
    check: ({ advance }) =>
      isText(advance) ? [] : ["needs `advance`, an advance's class name"],
    evaluate: ({ advance }, { game, player }) =>
      met(
        game.playerResearch
          .getBy('player', player)
          .some((playerResearch): boolean =>
            playerResearch
              .complete()
              .some((known): boolean => isA(known, String(advance)))
          )
      ),
  },
  {
    name: 'players-met',
    parameters: ['count', 'civilization'],
    check: ({ count, civilization }) =>
      (count === undefined) === (civilization === undefined)
        ? [
            "needs one of `count`, a whole number above nought, and `civilization`, a civilization's class name",
          ]
        : count !== undefined && !isCount(count)
        ? ['needs `count` to be a whole number above nought']
        : civilization !== undefined && !isText(civilization)
        ? ["needs `civilization` to be a civilization's class name"]
        : [],
    evaluate: ({ count, civilization }, context) => {
      const others = metBy(context);

      return civilization === undefined
        ? { current: others.length, target: count as number }
        : met(
            others.some((other: Player): boolean =>
              isA(other.civilization(), String(civilization))
            )
          );
    },
  },
  {
    name: 'year-reached',
    parameters: ['year'],
    check: ({ year }) =>
      Number.isInteger(year) ? [] : ['needs `year`, a whole number'],
    evaluate: ({ year }, { game }) => ({
      current: game.year.value(game.turn.value()),
      target: year as number,
    }),
  },
  {
    name: 'gold-held',
    parameters: ['count'],
    check: needsCount,
    evaluate: (condition, context) => ({
      current: context.treasury()?.value() ?? 0,
      target: condition.count as number,
    }),
  },
  {
    name: 'units-owned',
    parameters: ['unit', 'count'],
    check: ({ unit, count }) => [
      ...(isText(unit) ? [] : ["needs `unit`, a unit's class name"]),
      ...(count === undefined || isCount(count)
        ? []
        : ['needs `count` to be a whole number above nought, or left out']),
    ],
    evaluate: ({ unit, count }, { game, player }) => ({
      current: game.units
        .getByPlayer(player)
        .filter((owned): boolean => isA(owned, String(unit))).length,
      target: isCount(count) ? count : 1,
    }),
  },
  {
    name: 'units-left',
    // For a battle: an army beaten when few enough of it are left, or a leader lost when none is.
    parameters: ['count', 'unit', 'civilization'],
    check: ({ count, unit, civilization }) => [
      ...(count === undefined || count === 0 || isCount(count)
        ? []
        : ['needs `count` to be a whole number, nought or more, or left out']),
      ...optionalName('unit', unit, 'a unit'),
      ...optionalName('civilization', civilization, 'a civilization'),
    ],
    evaluate: ({ count, unit, civilization }, { game, player, warn }) => {
      // Read as nobody left, it would be met at once: a slip, or a civilization already defeated.
      if (
        civilization !== undefined &&
        !game.players
          .entries()
          .some((other): boolean =>
            isOfCivilization(other, String(civilization))
          )
      ) {
        warn(
          `civilization:${String(civilization)}`,
          `nobody in this game is '${String(
            civilization
          )}', so a \`units-left\` condition that names it is met.`
        );
      }

      return met(
        game.units
          .entries()
          .filter(
            (left): boolean =>
              !left.destroyed() &&
              (civilization === undefined
                ? left.player() === player
                : isOfCivilization(left.player(), String(civilization))) &&
              (unit === undefined || isA(left, String(unit)))
          ).length <= ((count as number | undefined) ?? 0)
      );
    },
  },
  {
    name: 'units-in-area',
    parameters: ['area', 'count', 'unit'],
    check: ({ area, count, unit }) => [
      ...(isArea(area)
        ? []
        : [
            'needs `area`, with `x` and `y` from nought and `width` and `height` above it, all whole numbers',
          ]),
      ...optionalCount(count),
      ...optionalName('unit', unit, 'a unit'),
    ],
    evaluate: ({ area, count, unit }, { game, player }) => {
      const { x, y, width, height } = area as Area;

      return {
        current: game.units.getByPlayer(player).filter((owned): boolean => {
          const tile = owned.tile();

          return (
            !owned.destroyed() &&
            tile.x() >= x &&
            tile.x() < x + width &&
            tile.y() >= y &&
            tile.y() < y + height &&
            (unit === undefined || isA(owned, String(unit)))
          );
        }).length,
        target: isCount(count) ? count : 1,
      };
    },
  },
  {
    name: 'turn-reached',
    // For a calendar whose turns are shorter than a year, which `year-reached` can't tell apart.
    parameters: ['turn'],
    check: ({ turn }) =>
      isCount(turn) ? [] : ['needs `turn`, a whole number above nought'],
    evaluate: ({ turn }, { game }) => ({
      current: game.turn.value(),
      target: turn as number,
    }),
  },
  {
    name: 'improvement-built',
    parameters: ['improvement', 'count'],
    check: ({ improvement, count }) => [
      ...(isText(improvement)
        ? []
        : ["needs `improvement`, a city improvement's class name"]),
      ...optionalCount(count),
    ],
    evaluate: ({ improvement, count }, context) => ({
      current: citiesOf(context).filter((city: City): boolean =>
        context.game.cityImprovements
          .getByCity(city)
          .some((built): boolean => isA(built, String(improvement)))
      ).length,
      target: isCount(count) ? count : 1,
    }),
  },
  {
    name: 'all-of',
    parameters: ['conditions'],
    check: nestedConditions,
    evaluate: (condition, context) => {
      const each = progressOfEach(condition, context);

      return { current: each.filter(isMet).length, target: each.length };
    },
  },
  {
    name: 'any-of',
    parameters: ['conditions'],
    check: nestedConditions,
    evaluate: (condition, context) =>
      met(progressOfEach(condition, context).some(isMet)),
  },
  {
    name: 'counted',
    parameters: ['count'],
    check: needsCount,
    evaluate: ({ count }, context) => ({
      current: context.count(),
      target: count as number,
    }),
  },
];

export default CONDITION_TYPES;
