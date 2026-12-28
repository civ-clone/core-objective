import {
  CONDITION_TYPE_NAME,
  ObjectiveError,
  assertDefinitions,
} from './checks';
import CONDITION_TYPES, {
  ConditionContext,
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
  gold: typeof Yield | null;
  prefix: string | undefined;
  registered: boolean;
  // The players being checked, and those of them asked for again meanwhile.
  checking: Set<Player>;
  again: Set<Player>;
  warned: Set<string>;
};

const books = new WeakMap<Game, Book>(),
  // The game whose objectives a rule registry's rule checks: the last one registered with it. A game made to load
  //  into (core-save-game's `gameForLoad`) shares the rules of the game it was made from, and takes them over.
  owners = new WeakMap<object, Game[]>();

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
      gold: null,
      prefix: undefined,
      registered: false,
      checking: new Set(),
      again: new Set(),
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
 * Adds a kind of condition to `game`, for definitions to name as their `type`. A name is taken once: a second type of
 *  a name is refused, the built-in names included.
 */
export const registerConditionType = (
  game: Game,
  ...types: ObjectiveConditionType[]
): void => {
  const book = bookOf(game);

  types.forEach((type: ObjectiveConditionType): void => {
    if (
      typeof type?.name !== 'string' ||
      !CONDITION_TYPE_NAME.test(type.name) ||
      typeof type.evaluate !== 'function'
    ) {
      throw new TypeError(
        'A condition type has a `name` of lower-case words and digits joined by hyphens, and an `evaluate` function.'
      );
    }

    if (book.conditionTypes.has(type.name)) {
      throw new TypeError(
        `The condition type '${type.name}' is already registered in this game.`
      );
    }

    book.conditionTypes.set(type.name, type);
  });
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
 */
export const defineObjectives = (
  game: Game,
  ...definitions: ObjectiveDefinition[]
): void => {
  const book = bookOf(game);

  const types = [...book.conditionTypes.values()],
    known = [...book.definitions.keys()];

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

  copies.forEach((definition: ObjectiveDefinition): void => {
    book.definitions.set(definition.id, definition);
  });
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
 * How far along `condition` is for `player`, read from `game` as it stands. Never throws: a condition of a type the
 *  game doesn't have, or one whose type throws or answers with something that isn't a number, is not met, and is
 *  warned of once.
 */
export const evaluateCondition = (
  condition: ObjectiveCondition,
  player: Player,
  game: Game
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
    evaluate: (nested: ObjectiveCondition): ObjectiveProgress =>
      evaluateCondition(nested, player, game),
    treasury: (): PlayerTreasury | null => goldTreasuryOf(player, game),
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

/**
 * Checks `player`'s objectives against `game` as it stands. The start of each of their turns does this, and so does
 *  assigning one; call it yourself where waiting for the next turn would be too late.
 *
 * Each `locked` one whose requirements are all complete becomes `active`. Each `active` one is read: its progress is
 *  noted, and if its condition is met it is completed, or else if its `failsWhen` is met it is failed. Completing one,
 *  in this order and once ever: its record says `complete`, with the turn; its reward is given; the
 *  `ObjectiveCompleted` rules are processed; the game is ended if it `endsGame`. Then the pass goes round again, so
 *  what that unlocked is active, and checked, at once.
 *
 * A record whose objective nothing loaded here defines is left exactly as it is, and warned of once.
 */
export const evaluateObjectives = (player: Player, game: Game): void => {
  const book = bookOf(game);

  // Asked for while it is under way (a rule for one objective assigning another): the pass under way goes round
  //  again once that rule and the rest are done, so nothing is completed, and no game ended, part way through a rule.
  if (book.checking.has(player)) {
    book.again.add(player);

    return;
  }

  book.checking.add(player);

  try {
    checkAll(player, game, book);
  } finally {
    book.checking.delete(player);
    book.again.delete(player);
  }
};

const checkAll = (player: Player, game: Game, book: Book): void => {
  const registry = game.extension(playerObjectives);

  let changed: boolean;

  do {
    changed = book.again.delete(player);

    registry
      .getByPlayer(player)
      .forEach((playerObjective: PlayerObjective): void => {
        const status = playerObjective.status(),
          definition = book.definitions.get(playerObjective.objective());

        if (status === 'failed') {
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

        const progress = evaluateCondition(definition.condition, player, game);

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
            game.rules.process(ObjectiveCompleted, playerObjective, definition);
          } finally {
            // Whatever a rule threw, the game it should have ended is ended.
            playerObjective.setEndingOwed(false);
            endFor(definition, player, game);
          }

          return;
        }

        if (
          definition.failsWhen !== undefined &&
          isMet(evaluateCondition(definition.failsWhen, player, game)) &&
          playerObjective.fail(game.turn.value())
        ) {
          changed = true;

          game.rules.process(ObjectiveFailed, playerObjective, definition);
        }
      });
  } while (changed || book.again.has(player));
};

/**
 * Sets `player` the objectives `ids` (every one defined in `game`, without), with everything each requires, however
 *  indirectly, and checks them: at once, or from inside a rule for one of the player's objectives, as soon as those
 *  rules are done. One with nothing to wait for starts `active`, and the rest `locked`. Returns
 *  the records it made, those required first.
 *
 * One the player already has is left as it is, so this is safe to call again: on a load, say, where the save's records
 *  are already in the game. An id nothing defines is refused, with an `ObjectiveError`, before anything is assigned.
 *  A computer player can be given objectives, and they are checked as anyone's are, but it does nothing about them.
 */
export const assignObjectives = (
  player: Player,
  game: Game,
  ids?: string[]
): PlayerObjective[] => {
  const book = bookOf(game),
    registry = game.extension(playerObjectives),
    asked = ids ?? [...book.definitions.keys()],
    unknown = asked.filter((id: string): boolean => !book.definitions.has(id));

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
};

/** One of a player's objectives, as their client is sent it: plain data, enough to draw a list with no rules. */
export type PlayerObjectiveData = {
  /** The definition's id, which a UI package words it by. */
  id: string;
  status: ObjectiveStatus;
  /** How far along it was when last checked: nought of nought for one that is `locked`. */
  progress: ObjectiveProgress;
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
 *  definitions, and never from the game, so it is quick however often it is asked: the progress is the last check's.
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
          status: playerObjective.status(),
          progress: playerObjective.progress(),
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

// The game to read for a rule or a key registered with `game`, for `player`: the last game to register with those
//  rules that the player is in, so a game made to load into takes its own players and leaves the first game its own.
const ownerOf =
  (game: Game): ((player: Player) => Game) =>
  (player: Player): Game =>
    [...(owners.get(game.rules) ?? [])]
      .reverse()
      .find((owner: Game): boolean => owner.players.includes(player)) ?? game;

const additionalDataFor = (
  current: (player: Player) => Game
): AdditionalData[] => [
  new AdditionalData(
    Player,
    'objectives',
    (player: Player): PlayerObjectiveData[] =>
      playerObjectivesOf(player, current(player))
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

  const sharing = owners.get(game.rules) ?? [],
    from = sharing.length === 0 ? null : bookOf(sharing[sharing.length - 1]);

  book.registered = true;
  book.gold = gold ?? from?.gold ?? null;
  book.prefix = prefix ?? from?.prefix;

  from?.conditionTypes.forEach((type, name): void => {
    if (!book.conditionTypes.has(name)) {
      book.conditionTypes.set(name, type);
    }
  });
  from?.definitions.forEach((definition, id): void => {
    if (!book.definitions.has(id)) {
      book.definitions.set(id, definition);
    }
  });

  owners.set(game.rules, [...sharing, game]);

  const current = ownerOf(game),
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
        new Criterion(
          (player: Player): boolean =>
            current(player).extension(playerObjectives).getByPlayer(player)
              .length > 0
        ),
        new Effect((player: Player): void =>
          evaluateObjectives(player, current(player))
        )
      )
    );
  }
};

export default registerObjectives;
