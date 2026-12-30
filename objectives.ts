import {
  CONDITION_TYPE_NAME,
  ObjectiveError,
  assertDefinitions,
} from './checks';
import CONDITION_TYPES, {
  ConditionContext,
  cityById,
  ObjectiveConditionType,
} from './conditions';
import {
  ObjectiveCondition,
  ObjectiveDefinition,
  ObjectiveProgress,
  ObjectiveReward,
  ObjectiveStatus,
} from './ObjectiveDefinition';
import PlayerObjective, { playerObjectives } from './PlayerObjective';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import Game from '@civ-clone/core-game/Game';
import Low from '@civ-clone/core-rule/Priorities/Low';
import ObjectiveCompleted from './Rules/ObjectiveCompleted';
import ObjectiveFailed from './Rules/ObjectiveFailed';
import Player from '@civ-clone/core-player/Player';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import Priority from '@civ-clone/core-rule/Priority';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import Yield from '@civ-clone/core-yield/Yield';
import endGame from '@civ-clone/core-turn-based-game/lib/endGame';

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

// What one game holds that isn't saved: what its plugins defined as they loaded.
type Book = {
  conditionTypes: Map<string, ObjectiveConditionType>;
  definitions: Map<string, ObjectiveDefinition>;
  // The ids of those it started with, from the game it was made to load a save of, and has not defined itself.
  inherited: Set<string>;
  gold: typeof Yield | null;
  prefix: string | undefined;
  registered: boolean;
  // Whether a check is under way in this game, and the players waiting for one meanwhile.
  checking: boolean;
  waiting: Set<Player>;
  warned: Set<string>;
};

const books = new WeakMap<Game, Book>();

// The games objectives are registered in, oldest first, to find the game a player is in. Each is held weakly, and no
//  rule or key holds one, so a game nothing else uses any more is let go.
let registered: WeakRef<Game>[] = [];

const registeredGames = (): Game[] =>
  registered
    .map((held: WeakRef<Game>): Game | undefined => held.deref())
    .filter((game: Game | undefined): game is Game => game !== undefined);

// Those that share a rule registry: a game made to load into (core-save-game's `gameForLoad`) shares the rules of the
//  game it was made from.
const sharing = (rules: object): Game[] =>
  registeredGames().filter((game: Game): boolean => game.rules === rules);

/**
 * The game `player` is in, of those objectives are registered in, or `null` when they are in none: the last
 *  registered that has them. For a plugin's own rules, which are made once and may be processed for more than one
 *  game: a game made to load into (core-save-game's `gameForLoad`) shares the rules of the game it was made from, so
 *  a rule that kept the game it was made with would be reading the wrong one.
 */
export const gameOf = (player: Player): Game | null =>
  registeredGames()
    .reverse()
    .find((game: Game): boolean => game.players.includes(player)) ?? null;

// For a call that left its game out.
const gameFor = (player: Player): Game => {
  const game = gameOf(player);

  if (game === null) {
    throw new TypeError(
      'This player is in no game that objectives are registered in, so can be assigned none: register the game (`registerObjectives`) and add the player to it first, or pass the game.'
    );
  }

  return game;
};

// By game, and never shared: a second game in the same process starts with the built-in condition types and nothing
//  else.
const bookOf = (game: Game): Book => {
  let book = books.get(game);

  if (book === undefined) {
    book = {
      conditionTypes: new Map(
        CONDITION_TYPES.map((type): [string, ObjectiveConditionType] => [
          type.name,
          type,
        ])
      ),
      definitions: new Map(),
      inherited: new Set(),
      gold: null,
      prefix: undefined,
      registered: false,
      checking: false,
      waiting: new Set(),
      warned: new Set(),
    };

    books.set(game, book);
  }

  return book;
};

// Each thing once a game: a check runs every turn.
const warnOnce = (game: Game, key: string, message: string): void => {
  const { warned } = bookOf(game);

  if (warned.has(key)) {
    return;
  }

  warned.add(key);
  console.warn(`core-objective: ${message}`);
};

/** The id of the rule `registerObjectives` makes, so that anything can switch it off or replace it. */
export const objectiveRuleIds = (prefix: string = 'core-objective') => ({
  turnStart: `${prefix}:player/turn-start/objectives`,
});

/** The condition types `game` has: the built-in ones, and any registered since. */
export const conditionTypes = (game: Game): ObjectiveConditionType[] => [
  ...bookOf(game).conditionTypes.values(),
];

/**
 * Adds a kind of condition, or several, to `game`, for definitions to name as their `type`. The first type of a name
 *  is kept: registering a name the game already has does nothing, the built-in names included, so a plugin's own
 *  registration can run again in a game made to load into, which starts with the types of the game it was made from.
 *  With `replace`, the type given takes the name instead, in this game alone.
 */
export const registerConditionType = (
  game: Game,
  types: ObjectiveConditionType | ObjectiveConditionType[],
  { replace = false }: { replace?: boolean } = {}
): void => {
  const book = bookOf(game);

  (Array.isArray(types) ? types : [types]).forEach(
    (type: ObjectiveConditionType): void => {
      if (
        typeof type?.name !== 'string' ||
        !CONDITION_TYPE_NAME.test(type.name) ||
        typeof type.evaluate !== 'function'
      ) {
        throw new TypeError(
          'A condition type has a `name` of lower-case words and digits joined by hyphens, which may follow an owner and a `:`, and an `evaluate` function.'
        );
      }

      if (book.conditionTypes.has(type.name) && !replace) {
        return;
      }

      book.conditionTypes.set(type.name, type);
    }
  );
};

// `value` as text that is the same for the same plain data, whatever order its keys were written in.
const canonical = (value: unknown): string =>
  JSON.stringify(value, (key: string, held: unknown): unknown =>
    typeof held === 'object' && held !== null && !Array.isArray(held)
      ? Object.fromEntries(
          Object.entries(held).sort(([a], [b]): number =>
            a < b ? -1 : a > b ? 1 : 0
          )
        )
      : held
  );

const sameData = (a: unknown, b: unknown): boolean => {
  try {
    return canonical(a) === canonical(b);
  } catch {
    return false;
  }
};

/** The objectives defined in `game`, in the order they were defined. */
export const objectiveDefinitions = (game: Game): ObjectiveDefinition[] => [
  ...bookOf(game).definitions.values(),
];

/** The objective defined in `game` as `id`, or `null`. */
export const objectiveDefinition = (
  game: Game,
  id: string
): ObjectiveDefinition | null => bookOf(game).definitions.get(id) ?? null;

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
export const defineObjectives = (
  game: Game,
  ...definitions: ObjectiveDefinition[]
): void => {
  const book = bookOf(game),
    types = [...book.conditionTypes.values()],
    // Those the game has as they are, which are passed over.
    same = new Set<string>();

  if (Array.isArray(definitions)) {
    definitions = definitions.filter((definition: ObjectiveDefinition) => {
      const existing = book.definitions.get(definition?.id);

      if (existing !== undefined && sameData(existing, definition)) {
        same.add(definition.id);

        return false;
      }

      return true;
    });
  }

  // One the game only started with gives way to a different one defined here: the rest it has are taken.
  const replaced = new Set<string>(
      (Array.isArray(definitions) ? definitions : [])
        .map((definition: ObjectiveDefinition): string => definition?.id)
        .filter((id: string): boolean => book.inherited.has(id))
    ),
    known = [...book.definitions.keys()].filter(
      (id: string): boolean => !replaced.has(id)
    );

  assertDefinitions(definitions, types, known);

  // Copies, which are all plain data: changing what was handed in afterwards changes nothing. What can't be copied
  //  as plain data (something that holds itself, say) is refused, and the copies are what is checked and kept.
  const copies = definitions.map(
    (definition: ObjectiveDefinition): ObjectiveDefinition => {
      try {
        return JSON.parse(JSON.stringify(definition));
      } catch (error) {
        throw new ObjectiveError([
          `the objective '${definition.id}' is not plain data: ${String(
            (error as Error)?.message ?? error
          )}`,
        ]);
      }
    }
  );

  assertDefinitions(copies, types, known);

  // Where one took another's place, what the game has may require it: everything together, as it would be, so that
  //  no circle is made through the one replaced.
  if (replaced.size > 0) {
    const byId = new Map(
      copies.map((copy: ObjectiveDefinition): [string, ObjectiveDefinition] => [
        copy.id,
        copy,
      ])
    );

    assertDefinitions(
      [
        ...[...book.definitions.values()].map(
          (existing: ObjectiveDefinition): ObjectiveDefinition =>
            byId.get(existing.id) ?? existing
        ),
        ...copies.filter(
          ({ id }: ObjectiveDefinition): boolean => !book.definitions.has(id)
        ),
      ],
      types
    );
  }

  // Nothing is changed before here: a call that throws leaves the game as it was.
  copies.forEach((definition: ObjectiveDefinition): void => {
    book.definitions.set(definition.id, definition);
    book.inherited.delete(definition.id);
  });
  // Offered here as they are, they are the game's own from here on.
  same.forEach((id: string): boolean => book.inherited.delete(id));
};

/** The treasury `player`'s gold is in, or `null`: see `ObjectiveOptions.gold`. */
export const goldTreasuryOf = (
  player: Player,
  game: Game
): PlayerTreasury | null => {
  const { gold } = bookOf(game),
    treasuries = game.playerTreasuries.getByPlayer(player);

  if (gold !== null) {
    return (
      treasuries.find(
        (treasury: PlayerTreasury): boolean => treasury.yield() === gold
      ) ?? null
    );
  }

  if (treasuries.length > 1) {
    warnOnce(
      game,
      'treasuries',
      'a player has more than one treasury, so say which holds gold (`registerObjectives(game, { gold })`): until then nobody has any gold that an objective can see or add to.'
    );

    return null;
  }

  return treasuries[0] ?? null;
};

const NOT_MET: ObjectiveProgress = { current: 0, target: 1 };

/**
 * How far along `condition` is for `player`, read from `game` as it stands. `playerObjective` is the record it is
 *  being read for, whose count a `counted` condition reads: without one, nothing has been counted. Never throws: a condition of a type the
 *  game doesn't have, or one whose type throws or answers with something that isn't a number, is not met, and is
 *  warned of once.
 */
export const evaluateCondition = (
  condition: ObjectiveCondition,
  player: Player,
  game: Game,
  { playerObjective = null }: { playerObjective?: PlayerObjective | null } = {}
): ObjectiveProgress => {
  const type = bookOf(game).conditionTypes.get(condition?.type);

  if (type === undefined) {
    warnOnce(
      game,
      `type:${String(condition?.type)}`,
      `no condition type '${String(
        condition?.type
      )}' is registered in this game, so a condition of that type is never met.`
    );

    return { ...NOT_MET };
  }

  const context: ConditionContext = {
    game,
    player,
    count: (): number => playerObjective?.count() ?? 0,
    evaluate: (nested: ObjectiveCondition): ObjectiveProgress =>
      evaluateCondition(nested, player, game, { playerObjective }),
    treasury: (): PlayerTreasury | null => goldTreasuryOf(player, game),
    warn: (key: string, message: string): void =>
      warnOnce(game, `condition:${type.name}:${key}`, message),
  };

  try {
    const { current, target } = type.evaluate(condition, context);

    if (!Number.isFinite(current) || !Number.isFinite(target)) {
      throw new TypeError(
        `it answered ${String(current)} of ${String(target)}`
      );
    }

    return { current, target };
  } catch (error) {
    warnOnce(
      game,
      `evaluate:${type.name}`,
      `a condition of the type '${
        type.name
      }' couldn't be read, so it is not met: ${String(
        (error as Error)?.message ?? error
      )}`
    );

    return { ...NOT_MET };
  }
};

const isMet = ({ current, target }: ObjectiveProgress): boolean =>
  current >= target;

// Gives a reward, or notes it as owed where its player has nowhere to put it yet: it is given at a later check.
const giveReward = (
  { gold }: ObjectiveReward,
  playerObjective: PlayerObjective,
  game: Game
): void => {
  if (gold === undefined) {
    playerObjective.setRewardOwed(false);

    return;
  }

  const treasury = goldTreasuryOf(playerObjective.player(), game);

  if (treasury === null) {
    warnOnce(
      game,
      `reward:${playerObjective.id()}`,
      `the ${gold} gold for completing '${playerObjective.objective()}' can't be given yet: its player has no treasury for it. It is given once they have.`
    );

    return;
  }

  // Before it is paid: nothing can come between the two, and a reward is never given twice.
  playerObjective.setRewardOwed(false);
  treasury.add(gold);
};

const endFor = (
  { endsGame }: ObjectiveDefinition,
  player: Player,
  game: Game
): void => {
  if (endsGame === undefined) {
    return;
  }

  endGame(
    endsGame.reason,
    endsGame.winner === false ? null : player,
    game.gameResult,
    game.rules,
    game.turn
  );
};

// Nobody wins by failing.
const endForFailure = (
  { failureEndsGame }: ObjectiveDefinition,
  game: Game
): void => {
  if (failureEndsGame === undefined) {
    return;
  }

  endGame(failureEndsGame.reason, null, game.gameResult, game.rules, game.turn);
};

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
export const evaluateObjectives = (player: Player, given?: Game): void => {
  const game = given ?? gameOf(player);

  // In no game any more (defeated, say): nothing of theirs to check.
  if (game === null) {
    return;
  }

  const book = bookOf(game);

  book.waiting.add(player);

  // Asked for while a check is under way in this game, for this player or another (a rule for one objective
  //  assigning another): it waits until the objective being completed is done with, rules, ending and all, so
  //  nothing is completed, and no game ended, part way through a rule.
  if (book.checking) {
    return;
  }

  book.checking = true;

  // What a check threw (a rule of a plugin's): the players waiting are still checked, each of them, and then the
  //  first thing thrown is thrown on.
  const thrown: unknown[] = [];

  try {
    while (book.waiting.size > 0) {
      const [next] = book.waiting;

      book.waiting.delete(next);

      try {
        checkAll(next, game, book);
      } catch (error) {
        thrown.push(error);
      }
    }
  } finally {
    book.checking = false;
  }

  if (thrown.length > 0) {
    throw thrown[0];
  }
};

const checkAll = (player: Player, game: Game, book: Book): void => {
  const registry = game.extension(playerObjectives);

  let changed: boolean;

  do {
    changed = false;

    registry
      .getByPlayer(player)
      .forEach((playerObjective: PlayerObjective): void => {
        const status = playerObjective.status(),
          definition = book.definitions.get(playerObjective.objective());

        if (status === 'failed') {
          // As for one that is complete, below: a save made from inside a rule came before the ending.
          if (definition !== undefined && playerObjective.endingOwed()) {
            playerObjective.setEndingOwed(false);
            endForFailure(definition, game);
          }

          return;
        }

        if (status === 'complete') {
          // What completing it left undone: a reward its player had no treasury for, and an ending that a save made
          //  from inside a rule came before.
          if (definition !== undefined) {
            if (
              playerObjective.rewardOwed() &&
              definition.reward !== undefined
            ) {
              giveReward(definition.reward, playerObjective, game);
            }

            if (playerObjective.endingOwed()) {
              playerObjective.setEndingOwed(false);
              endFor(definition, player, game);
            }
          }

          return;
        }

        if (definition === undefined) {
          warnOnce(
            game,
            `unknown:${playerObjective.objective()}`,
            `the objective '${playerObjective.objective()}' is a player's, and nothing loaded here defines it: it is kept as it is, and not checked.`
          );

          return;
        }

        if (status === 'locked') {
          if (
            !(definition.requires ?? []).every(
              (required: string): boolean =>
                registry.getByPlayerAndObjective(player, required)?.status() ===
                'complete'
            )
          ) {
            return;
          }

          playerObjective.activate();
          changed = true;
        }

        const progress = evaluateCondition(definition.condition, player, game, {
          playerObjective,
        });

        playerObjective.setProgress(progress);

        if (isMet(progress)) {
          // The record first: whatever the reward or a rule does next, a save made from here on has it as complete.
          if (!playerObjective.complete(game.turn.value())) {
            return;
          }

          changed = true;

          if (definition.reward !== undefined) {
            playerObjective.setRewardOwed(true);
            giveReward(definition.reward, playerObjective, game);
          }

          playerObjective.setEndingOwed(definition.endsGame !== undefined);

          try {
            game.rules.process(
              ObjectiveCompleted,
              playerObjective,
              definition,
              game
            );
          } finally {
            // Whatever a rule threw, the game it should have ended is ended.
            playerObjective.setEndingOwed(false);
            endFor(definition, player, game);
          }

          return;
        }

        if (
          definition.failsWhen !== undefined &&
          isMet(
            evaluateCondition(definition.failsWhen, player, game, {
              playerObjective,
            })
          ) &&
          playerObjective.fail(game.turn.value())
        ) {
          changed = true;

          playerObjective.setEndingOwed(
            definition.failureEndsGame !== undefined
          );

          try {
            game.rules.process(
              ObjectiveFailed,
              playerObjective,
              definition,
              game
            );
          } finally {
            playerObjective.setEndingOwed(false);
            endForFailure(definition, game);
          }
        }
      });
  } while (changed);
};

/** Which objectives to assign: their ids, or the `group` they are all defined with. */
export type ObjectiveSelection = string[] | { group: string };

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
export function assignObjectives(
  player: Player,
  which: ObjectiveSelection
): PlayerObjective[];
export function assignObjectives(
  player: Player,
  game: Game,
  which: ObjectiveSelection
): PlayerObjective[];
export function assignObjectives(
  player: Player,
  gameOrWhich: Game | ObjectiveSelection,
  selection?: ObjectiveSelection
): PlayerObjective[] {
  // The game is given when something follows it, or when what follows the player is a game and no selection.
  const withGame =
      selection !== undefined ||
      typeof (gameOrWhich as { extension?: unknown } | null | undefined)
        ?.extension === 'function',
    which = (withGame ? selection : gameOrWhich) as ObjectiveSelection;

  // Before the game is looked for, so a slip in the selection is said as that.
  if (
    !Array.isArray(which) &&
    (typeof which !== 'object' ||
      which === null ||
      typeof which.group !== 'string')
  ) {
    throw new ObjectiveError([
      'say which objectives to assign: a list of ids, or `{ group }`',
    ]);
  }

  const game = withGame ? (gameOrWhich as Game) : gameFor(player),
    book = bookOf(game),
    registry = game.extension(playerObjectives);

  const asked = Array.isArray(which)
      ? which
      : [...book.definitions.values()]
          .filter(({ group }): boolean => group === which.group)
          .map(({ id }): string => id),
    unknown = asked.filter((id: string): boolean => !book.definitions.has(id));

  if (!Array.isArray(which) && asked.length === 0) {
    throw new ObjectiveError([
      `no objective defined in this game is in the group '${which.group}'`,
    ]);
  }

  if (unknown.length > 0) {
    throw new ObjectiveError(
      unknown.map(
        (id: string): string =>
          `'${String(
            id
          )}' can't be assigned: it is no objective defined in this game`
      )
    );
  }

  const made: PlayerObjective[] = [],
    visited = new Set<string>(),
    assign = (id: string): void => {
      if (visited.has(id)) {
        return;
      }

      visited.add(id);

      // Defined ones only require defined ones, in no circle: `defineObjectives` saw to it.
      (book.definitions.get(id)?.requires ?? []).forEach(assign);

      if (registry.getByPlayerAndObjective(player, id) !== null) {
        return;
      }

      const playerObjective = new PlayerObjective(player, id);

      registry.register(playerObjective);
      made.push(playerObjective);
    };

  asked.forEach(assign);

  evaluateObjectives(player, game);

  return made;
}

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
export function advanceObjective(
  player: Player,
  id: string,
  by?: number
): boolean;
export function advanceObjective(
  player: Player,
  game: Game,
  id: string,
  by?: number
): boolean;
export function advanceObjective(
  player: Player,
  gameOrId: Game | string,
  idOrBy?: string | number,
  amount?: number
): boolean {
  const without = typeof gameOrId === 'string',
    game = without ? gameOf(player) : (gameOrId as Game),
    id = (without ? gameOrId : idOrBy) as string,
    given: unknown = without ? idOrBy : amount,
    by = given === undefined ? 1 : given;

  if (typeof by !== 'number' || !Number.isInteger(by) || by <= 0) {
    throw new TypeError(
      `What is counted towards an objective is a whole number above nought, and not ${String(
        by
      )}.`
    );
  }

  // In no game any more (defeated, say): nothing of theirs to count towards.
  if (game === null) {
    return false;
  }

  const playerObjective = game
    .extension(playerObjectives)
    .getByPlayerAndObjective(player, id);

  if (playerObjective === null || playerObjective.status() !== 'active') {
    return false;
  }

  playerObjective.addCount(by);
  evaluateObjectives(player, game);

  return true;
}

// A copy of `condition` for a client, saying what a page can't find for itself: the name of the city a `city-held`
//  condition is about, as it is called now (its last name, once destroyed), or `null` where no such city is in the
//  game. Its name and nothing else of it: the player may never have seen the city. Conditions held by it likewise.
const described = (condition: ObjectiveCondition, game: Game): any => {
  const copy = JSON.parse(JSON.stringify(condition));

  // Something a type of a plugin's own let through that is no condition: sent as it is.
  if (typeof copy !== 'object' || copy === null) {
    return copy;
  }

  if (copy.type === 'city-held') {
    copy.name = cityById(game, copy.city)?.name() ?? null;
  }

  if (Array.isArray(copy.conditions)) {
    copy.conditions = copy.conditions.map((nested: ObjectiveCondition): any =>
      described(nested, game)
    );
  }

  return copy;
};

// How far along each condition an `all-of` holds is, for the player whose record this is, while there is still
//  something to do.
const partsOf = (
  { type, conditions }: ObjectiveCondition,
  playerObjective: PlayerObjective,
  game: Game
): ObjectiveProgress[] =>
  playerObjective.status() === 'active' &&
  type === 'all-of' &&
  Array.isArray(conditions)
    ? conditions.map(
        (condition: ObjectiveCondition): ObjectiveProgress =>
          evaluateCondition(condition, playerObjective.player(), game, {
            playerObjective,
          })
      )
    : [];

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
export const playerObjectivesOf = (
  player: Player,
  game: Game
): PlayerObjectiveData[] => {
  const { definitions } = bookOf(game);

  return game
    .extension(playerObjectives)
    .getByPlayer(player)
    .flatMap((playerObjective: PlayerObjective): PlayerObjectiveData[] => {
      const definition = definitions.get(playerObjective.objective());

      if (definition === undefined) {
        return [];
      }

      return [
        {
          id: definition.id,
          group: definition.group ?? null,
          status: playerObjective.status(),
          condition: described(definition.condition, game),
          progress: playerObjective.progress(),
          parts: partsOf(definition.condition, playerObjective, game),
          requires: [...(definition.requires ?? [])],
          reward:
            definition.reward === undefined ? null : { ...definition.reward },
          endsGame: definition.endsGame?.reason ?? null,
          completedTurn: playerObjective.completedTurn(),
          failedTurn: playerObjective.failedTurn(),
        },
      ];
    });
};

// The game `player` is in, of those that share `rules`: the last to register that has them, so a game made to load
//  into takes its own players and leaves the first game its own. It holds no game: see `registered`.
const playingIn =
  (rules: object): ((player: Player) => Game | null) =>
  (player: Player): Game | null =>
    sharing(rules)
      .reverse()
      .find((game: Game): boolean => game.players.includes(player)) ?? null;

const additionalDataFor = (
  current: (player: Player) => Game | null
): AdditionalData[] => [
  new AdditionalData(
    Player,
    'objectives',
    (player: Player): PlayerObjectiveData[] => {
      const game = current(player);

      return game === null ? [] : playerObjectivesOf(player, game);
    }
  ),
];

/**
 * Each player's objectives as `objectives`, a key of that player's own data: `playerObjectivesOf`. A player's data
 *  holds their own and nobody else's. Who is sent a player's data in full is the host's to say.
 */
export const getAdditionalData = (game: Game): AdditionalData[] =>
  additionalDataFor((): Game => game);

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
export const registerObjectives = (
  game: Game,
  { gold, prefix, turnStart = new Low() }: ObjectiveOptions = {}
): void => {
  const book = bookOf(game);

  if (book.registered) {
    return;
  }

  const others = sharing(game.rules),
    from = others.length === 0 ? null : bookOf(others[others.length - 1]);

  book.registered = true;
  book.gold = gold ?? from?.gold ?? null;
  book.prefix = prefix ?? from?.prefix;

  // Its own copy of them, so replacing a type in one game leaves the other's.
  from?.conditionTypes.forEach((type, name): void => {
    if (
      !book.conditionTypes.has(name) ||
      CONDITION_TYPES.includes(book.conditionTypes.get(name)!)
    ) {
      book.conditionTypes.set(name, type);
    }
  });
  from?.definitions.forEach((definition, id): void => {
    if (!book.definitions.has(id)) {
      book.definitions.set(id, definition);
      book.inherited.add(id);
    }
  });

  // Those still in use, and this one.
  registered = [...registeredGames(), game].map(
    (held: Game): WeakRef<Game> => new WeakRef(held)
  );

  // Of the registry alone: a rule or a key that held the game would keep it for as long as the registry is.
  const current = playingIn(game.rules),
    ruleId = objectiveRuleIds(book.prefix).turnStart;

  if (game.classes.get('PlayerObjective') !== PlayerObjective) {
    game.classes.register(PlayerObjective);
  }

  if (
    !game.additionalData
      .getByType(Player)
      .some((additionalData): boolean => additionalData.key() === 'objectives')
  ) {
    game.additionalData.register(...additionalDataFor(current));
  }

  if (game.rules.getById(ruleId) === null) {
    game.rules.register(
      new TurnStart(
        ruleId,
        turnStart,
        new Criterion((player: Player): boolean => {
          const playing = current(player);

          return (
            playing !== null &&
            playing.extension(playerObjectives).getByPlayer(player).length > 0
          );
        }),
        new Effect((player: Player): void => {
          const playing = current(player);

          if (playing !== null) {
            evaluateObjectives(player, playing);
          }
        })
      )
    );
  }
};

export default registerObjectives;
