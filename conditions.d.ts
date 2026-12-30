import { ObjectiveCondition, ObjectiveProgress } from './ObjectiveDefinition';
import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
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
/**
 * Whether `value`'s class, or one it extends, is called `name`: by the name a save has for it (`GoldYield`) or the
 *  class's own (`Gold`).
 */
export declare const isA: (value: unknown, name: string) => boolean;
/**
 * The city in `game` with the id `id`, standing or destroyed, or `null`. Looked for in `game`'s own cities: a game
 *  made to load into holds its own cities, under the ids the game it was saved from had.
 */
export declare const cityById: (game: Game, id: unknown) => City | null;
/**
 * The id of the city on the tile at `x`, `y`, for a `city-held` condition, or `null` when none was ever founded there:
 *  for a scenario, which places its cities by position, to name them once they are placed.
 *
 * It is the first city founded on the tile, standing or destroyed, and so the same answer after that city has been
 *  destroyed and another founded where it stood, and the same again in a game loaded from a save: definitions aren't
 *  saved, so a plugin asks again as it defines its objectives in the loaded game.
 */
export declare const cityIdAt: (
  game: Game,
  {
    x,
    y,
  }: {
    x: number;
    y: number;
  }
) => string | null;
/** A rectangle of the map: its north-west tile, and how many tiles it goes east and south. It doesn't go round an edge. */
export type Area = {
  x: number;
  y: number;
  width: number;
  height: number;
};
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
export declare const CONDITION_TYPES: readonly ObjectiveConditionType[];
export default CONDITION_TYPES;
