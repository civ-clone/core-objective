import { ObjectiveConditionType } from './conditions';
import {
  ObjectiveCondition,
  ObjectiveDefinition,
  ObjectiveProgress,
  ObjectiveReward,
  ObjectiveStatus,
} from './ObjectiveDefinition';
import PlayerObjective from './PlayerObjective';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import Priority from '@civ-clone/core-rule/Priority';
import Yield from '@civ-clone/core-yield/Yield';
/** Options for `registerObjectives`. */
export type ObjectiveOptions = {
  /**
   * The yield the treasury that gold is read from and paid into holds (the rule set's `Gold`), for `gold-held` and a
   *  reward. Without, it is the player's only treasury: a player with several has no gold that this package can
   *  find, which it warns of.
   */
  gold?: typeof Yield;
  /** The rule's id starts `<prefix>:`. `core-objective` without. */
  prefix?: string;
  /**
   * Where the check runs among the rules for the start of a player's turn: `Low` without, after a rule set's own
   *  passes, so that what the turn's start gave (gold, a discovery) counts in that turn.
   */
  turnStart?: Priority;
};
/**
 * The game `player` is in, of those objectives are registered in, or `null` when they are in none: the last
 *  registered that has them. For a plugin's own rules, which are made once and may be processed for more than one
 *  game: a game made to load into (core-save-game's `gameForLoad`) shares the rules of the game it was made from, so
 *  a rule that kept the game it was made with would be reading the wrong one.
 */
export declare const gameOf: (player: Player) => Game | null;
/** The id of the rule `registerObjectives` makes, so that anything can switch it off or replace it. */
export declare const objectiveRuleIds: (prefix?: string) => {
  turnStart: string;
};
/** The condition types `game` has: the built-in ones, and any registered since. */
export declare const conditionTypes: (game: Game) => ObjectiveConditionType[];
/**
 * Adds a kind of condition, or several, to `game`, for definitions to name as their `type`. The first type of a name
 *  is kept: registering a name the game already has does nothing, the built-in names included, so a plugin's own
 *  registration can run again in a game made to load into, which starts with the types of the game it was made from.
 *  With `replace`, the type given takes the name instead, in this game alone.
 */
export declare const registerConditionType: (
  game: Game,
  types: ObjectiveConditionType | ObjectiveConditionType[],
  {
    replace,
  }?: {
    replace?: boolean | undefined;
  }
) => void;
/** The objectives defined in `game`, in the order they were defined. */
export declare const objectiveDefinitions: (
  game: Game
) => ObjectiveDefinition[];
/** The objective defined in `game` as `id`, or `null`. */
export declare const objectiveDefinition: (
  game: Game,
  id: string
) => ObjectiveDefinition | null;
/**
 * Defines objectives in `game`, as a plugin loads: on a new game and on a load alike, as nothing of a definition is
 *  saved. They are checked first (`checkDefinitions`, against the game's condition types and the objectives it already
 *  has), and an `ObjectiveError` with every problem is thrown if any is found, with none of them defined. So register
 *  a condition type of your own before the definitions that use it.
 *
 * A definition the game already has, exactly as it is, is passed over, so this can run again. A different one under
 *  an id already taken is refused.
 *
 * A game made to load into starts with the definitions of the game it was made from, and those are only a start:
 *  defining one of them again, differently, takes its place. It has to be so for one that names a city (`city-held`),
 *  whose id in the save being loaded need not be its id in the game that was running.
 */
export declare const defineObjectives: (
  game: Game,
  ...definitions: ObjectiveDefinition[]
) => void;
/** The treasury `player`'s gold is in, or `null`: see `ObjectiveOptions.gold`. */
export declare const goldTreasuryOf: (
  player: Player,
  game: Game
) => PlayerTreasury | null;
/**
 * How far along `condition` is for `player`, read from `game` as it stands. `playerObjective` is the record it is
 *  being read for, whose count a `counted` condition reads: without one, nothing has been counted. Never throws: a condition of a type the
 *  game doesn't have, or one whose type throws or answers with something that isn't a number, is not met, and is
 *  warned of once.
 */
export declare const evaluateCondition: (
  condition: ObjectiveCondition,
  player: Player,
  game: Game,
  {
    playerObjective,
  }?: {
    playerObjective?: PlayerObjective | null | undefined;
  }
) => ObjectiveProgress;
/**
 * Checks `player`'s objectives against `game` as it stands. The start of each of their turns does this, and so does
 *  assigning one; call it yourself where waiting for the next turn would be too late. Without `game`, it is the game
 *  the player is in (`gameOf`): leave it out in a rule, which may be processed for a game other than the one it was
 *  made with. A player in no game (one defeated, whose rules may still be processed) has nothing to check.
 *
 * A check asked for while one is under way in the same game waits its turn. If one throws (a plugin's rule did),
 *  those waiting are still checked, and then what was thrown first is thrown on.
 *
 * Each `locked` one whose requirements are all complete becomes `active`. Each `active` one is read: its progress is
 *  noted, and if its condition is met it is completed, or else if its `failsWhen` is met it is failed. Completing one,
 *  in this order and once ever: its record says `complete`, with the turn; its reward is given; the
 *  `ObjectiveCompleted` rules are processed; the game is ended if it `endsGame`. Then the pass goes round again, so
 *  what that unlocked is active, and checked, at once. Failing one processes the `ObjectiveFailed` rules, and then
 *  ends the game, with no winner, if it has a `failureEndsGame`.
 *
 * A record whose objective nothing loaded here defines is left exactly as it is, and warned of once.
 */
export declare const evaluateObjectives: (player: Player, given?: Game) => void;
/** Which objectives to assign: their ids, or the `group` they are all defined with. */
export type ObjectiveSelection =
  | string[]
  | {
      group: string;
    };
/**
 * Sets `player` the objectives `which` (some ids, or every one defined in `game` with a `group`), with everything
 *  each requires, however indirectly, and checks them: at once, or from inside a rule for an objective, as soon as
 *  that objective is done with. One with nothing to wait for starts `active`, and the rest `locked`. Returns the
 *  records it made, those required first.
 *
 * There is no assigning everything defined: two plugins' objectives in one game are two players' stories.
 *
 * One the player already has is left as it is, so this is safe to call again: on a load, say, where the save's records
 *  are already in the game. An id nothing defines, or a group nothing is in, is refused, with an `ObjectiveError`,
 *  before anything is assigned. A computer player can be given objectives, and they are checked as anyone's are, but
 *  it does nothing about them.
 *
 * Without `game`, it is the game the player is in (`gameOf`): leave it out in a rule. A player in no game that
 *  objectives are registered in can't be assigned any, which throws.
 */
export declare function assignObjectives(
  player: Player,
  which: ObjectiveSelection
): PlayerObjective[];
export declare function assignObjectives(
  player: Player,
  game: Game,
  which: ObjectiveSelection
): PlayerObjective[];
/**
 * Counts `by` (1 without) towards `player`'s objective `id`, for a `counted` condition to read, and checks their
 *  objectives at once: for a plugin's own rules to call as something happens ("win three battles" counts each battle
 *  won). Only an `active` objective is counted towards: returns whether it was. What is counted is saved with the
 *  record. `by` is a whole number above nought: anything else throws.
 *
 * Leave `game` out in a rule: the player's own game is found (`gameOf`), where a game the rule was made with may be
 *  another, the one a game made to load into was made from. A player in no game (one defeated, whose rules may still
 *  be processed) has nothing counted.
 */
export declare function advanceObjective(
  player: Player,
  id: string,
  by?: number
): boolean;
export declare function advanceObjective(
  player: Player,
  game: Game,
  id: string,
  by?: number
): boolean;
/** One of a player's objectives, as their client is sent it: plain data, enough to draw a list with no rules. */
export type PlayerObjectiveData = {
  /** The definition's id, which a UI package words it by. */
  id: string;
  /** The group it was defined with, or `null`. */
  group: string | null;
  status: ObjectiveStatus;
  /**
   * What completes it, as it was defined: its type and parameters, for a page to say "30 tiles" from. A `city-held`
   *  condition, on its own or held by another, has a `name` besides: what its city is called now (what it was last
   *  called, once destroyed), or `null` when no such city is in the game.
   */
  condition: ObjectiveCondition;
  /** How far along it was when last checked: nought of nought for one that is `locked`. */
  progress: ObjectiveProgress;
  /**
   * How far along each part is, for a list with each on its own line: for an `active` one whose condition is an
   *  `all-of`, one for each of its `conditions`, in their order, read from the game as it stands. Empty for any other.
   */
  parts: ObjectiveProgress[];
  /** The ids of the objectives that must be complete first. */
  requires: string[];
  /** What completing it gives, or `null`. */
  reward: ObjectiveReward | null;
  /** The reason the game ends for when it is completed, or `null`. */
  endsGame: string | null;
  /** The turn it was completed in, or `null`. */
  completedTurn: number | null;
  /** The turn it failed in, or `null`. */
  failedTurn: number | null;
};
/**
 * `player`'s objectives as their client is sent them, in the order they were assigned. Read from the records and the
 *  definitions, and nothing is checked again: the progress is the last check's. Two things are read from the game: the
 *  name of a `city-held` condition's city, and how far along each part of an `all-of` is.
 *  A record whose objective nothing loaded here defines is left out, as there is nothing to say of it.
 */
export declare const playerObjectivesOf: (
  player: Player,
  game: Game
) => PlayerObjectiveData[];
/**
 * Each player's objectives as `objectives`, a key of that player's own data: `playerObjectivesOf`. A player's data
 *  holds their own and nobody else's. Who is sent a player's data in full is the host's to say.
 */
export declare const getAdditionalData: (game: Game) => AdditionalData[];
/**
 * Objectives in `game`, once: a second call does nothing, so each plugin that has objectives can call it, and the
 *  first one's options stand. It registers:
 *  - the record's class, so a save can name it (`game.classes`);
 *  - each player's `objectives` among their own data (`game.additionalData`, as `getAdditionalData`);
 *  - the rule that checks a player's objectives at the start of each of their turns (`objectiveRuleIds`).
 *
 * All of it is the game's own: importing this package registers nothing, and one game's objectives, condition types
 *  and records are no other's.
 *
 * A game made to load into from another (core-save-game's `gameForLoad`) shares that game's rules, classes and data
 *  keys. Register it too, before hydrating: the rule and the key then read it for its own players, and the game it
 *  was made from for that game's, and it starts with that game's definitions, condition types and options.
 */
export declare const registerObjectives: (
  game: Game,
  { gold, prefix, turnStart }?: ObjectiveOptions
) => void;
export default registerObjectives;
