"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerObjectives = exports.getAdditionalData = exports.playerObjectivesOf = exports.advanceObjective = exports.assignObjectives = exports.evaluateObjectives = exports.evaluateCondition = exports.goldTreasuryOf = exports.defineObjectives = exports.objectiveDefinition = exports.objectiveDefinitions = exports.registerConditionType = exports.conditionTypes = exports.objectiveRuleIds = exports.gameOf = void 0;
const checks_1 = require("./checks");
const conditions_1 = require("./conditions");
const PlayerObjective_1 = require("./PlayerObjective");
const AdditionalData_1 = require("@civ-clone/core-data-object/AdditionalData");
const Criterion_1 = require("@civ-clone/core-rule/Criterion");
const Effect_1 = require("@civ-clone/core-rule/Effect");
const Low_1 = require("@civ-clone/core-rule/Priorities/Low");
const ObjectiveCompleted_1 = require("./Rules/ObjectiveCompleted");
const ObjectiveFailed_1 = require("./Rules/ObjectiveFailed");
const Player_1 = require("@civ-clone/core-player/Player");
const TurnStart_1 = require("@civ-clone/core-player/Rules/TurnStart");
const endGame_1 = require("@civ-clone/core-turn-based-game/lib/endGame");
const books = new WeakMap();
// The games objectives are registered in, oldest first, to find the game a player is in. Each is held weakly, and no
//  rule or key holds one, so a game nothing else uses any more is let go.
let registered = [];
const registeredGames = () => registered
    .map((held) => held.deref())
    .filter((game) => game !== undefined);
// Those that share a rule registry: a game made to load into (core-save-game's `gameForLoad`) shares the rules of the
//  game it was made from.
const sharing = (rules) => registeredGames().filter((game) => game.rules === rules);
/**
 * The game `player` is in, of those objectives are registered in, or `null` when they are in none: the last
 *  registered that has them. For a plugin's own rules, which are made once and may be processed for more than one
 *  game: a game made to load into (core-save-game's `gameForLoad`) shares the rules of the game it was made from, so
 *  a rule that kept the game it was made with would be reading the wrong one.
 */
const gameOf = (player) => {
    var _a;
    return (_a = registeredGames()
        .reverse()
        .find((game) => game.players.includes(player))) !== null && _a !== void 0 ? _a : null;
};
exports.gameOf = gameOf;
// For a call that left its game out.
const gameFor = (player) => {
    const game = (0, exports.gameOf)(player);
    if (game === null) {
        throw new TypeError('This player is in no game that objectives are registered in, so can be assigned none: register the game (`registerObjectives`) and add the player to it first, or pass the game.');
    }
    return game;
};
// By game, and never shared: a second game in the same process starts with the built-in condition types and nothing
//  else.
const bookOf = (game) => {
    let book = books.get(game);
    if (book === undefined) {
        book = {
            conditionTypes: new Map(conditions_1.default.map((type) => [
                type.name,
                type,
            ])),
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
const warnOnce = (game, key, message) => {
    const { warned } = bookOf(game);
    if (warned.has(key)) {
        return;
    }
    warned.add(key);
    console.warn(`core-objective: ${message}`);
};
/** The id of the rule `registerObjectives` makes, so that anything can switch it off or replace it. */
const objectiveRuleIds = (prefix = 'core-objective') => ({
    turnStart: `${prefix}:player/turn-start/objectives`,
});
exports.objectiveRuleIds = objectiveRuleIds;
/** The condition types `game` has: the built-in ones, and any registered since. */
const conditionTypes = (game) => [
    ...bookOf(game).conditionTypes.values(),
];
exports.conditionTypes = conditionTypes;
/**
 * Adds a kind of condition, or several, to `game`, for definitions to name as their `type`. The first type of a name
 *  is kept: registering a name the game already has does nothing, the built-in names included, so a plugin's own
 *  registration can run again in a game made to load into, which starts with the types of the game it was made from.
 *  With `replace`, the type given takes the name instead, in this game alone.
 */
const registerConditionType = (game, types, { replace = false } = {}) => {
    const book = bookOf(game);
    (Array.isArray(types) ? types : [types]).forEach((type) => {
        if (typeof (type === null || type === void 0 ? void 0 : type.name) !== 'string' ||
            !checks_1.CONDITION_TYPE_NAME.test(type.name) ||
            typeof type.evaluate !== 'function') {
            throw new TypeError('A condition type has a `name` of lower-case words and digits joined by hyphens, which may follow an owner and a `:`, and an `evaluate` function.');
        }
        if (book.conditionTypes.has(type.name) && !replace) {
            return;
        }
        book.conditionTypes.set(type.name, type);
    });
};
exports.registerConditionType = registerConditionType;
// `value` as text that is the same for the same plain data, whatever order its keys were written in.
const canonical = (value) => JSON.stringify(value, (key, held) => typeof held === 'object' && held !== null && !Array.isArray(held)
    ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
    : held);
const sameData = (a, b) => {
    try {
        return canonical(a) === canonical(b);
    }
    catch (_a) {
        return false;
    }
};
/** The objectives defined in `game`, in the order they were defined. */
const objectiveDefinitions = (game) => [
    ...bookOf(game).definitions.values(),
];
exports.objectiveDefinitions = objectiveDefinitions;
/** The objective defined in `game` as `id`, or `null`. */
const objectiveDefinition = (game, id) => { var _a; return (_a = bookOf(game).definitions.get(id)) !== null && _a !== void 0 ? _a : null; };
exports.objectiveDefinition = objectiveDefinition;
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
const defineObjectives = (game, ...definitions) => {
    const book = bookOf(game), types = [...book.conditionTypes.values()], 
    // Those the game has as they are, which are passed over.
    same = new Set();
    if (Array.isArray(definitions)) {
        definitions = definitions.filter((definition) => {
            const existing = book.definitions.get(definition === null || definition === void 0 ? void 0 : definition.id);
            if (existing !== undefined && sameData(existing, definition)) {
                same.add(definition.id);
                return false;
            }
            return true;
        });
    }
    // One the game only started with gives way to a different one defined here: the rest it has are taken.
    const replaced = new Set((Array.isArray(definitions) ? definitions : [])
        .map((definition) => definition === null || definition === void 0 ? void 0 : definition.id)
        .filter((id) => book.inherited.has(id))), known = [...book.definitions.keys()].filter((id) => !replaced.has(id));
    (0, checks_1.assertDefinitions)(definitions, types, known);
    // Copies, which are all plain data: changing what was handed in afterwards changes nothing. What can't be copied
    //  as plain data (something that holds itself, say) is refused, and the copies are what is checked and kept.
    const copies = definitions.map((definition) => {
        var _a;
        try {
            return JSON.parse(JSON.stringify(definition));
        }
        catch (error) {
            throw new checks_1.ObjectiveError([
                `the objective '${definition.id}' is not plain data: ${String((_a = error === null || error === void 0 ? void 0 : error.message) !== null && _a !== void 0 ? _a : error)}`,
            ]);
        }
    });
    (0, checks_1.assertDefinitions)(copies, types, known);
    // Where one took another's place, what the game has may require it: everything together, as it would be, so that
    //  no circle is made through the one replaced.
    if (replaced.size > 0) {
        const byId = new Map(copies.map((copy) => [
            copy.id,
            copy,
        ]));
        (0, checks_1.assertDefinitions)([
            ...[...book.definitions.values()].map((existing) => { var _a; return (_a = byId.get(existing.id)) !== null && _a !== void 0 ? _a : existing; }),
            ...copies.filter(({ id }) => !book.definitions.has(id)),
        ], types);
    }
    // Nothing is changed before here: a call that throws leaves the game as it was.
    copies.forEach((definition) => {
        book.definitions.set(definition.id, definition);
        book.inherited.delete(definition.id);
    });
    // Offered here as they are, they are the game's own from here on.
    same.forEach((id) => book.inherited.delete(id));
};
exports.defineObjectives = defineObjectives;
/** The treasury `player`'s gold is in, or `null`: see `ObjectiveOptions.gold`. */
const goldTreasuryOf = (player, game) => {
    var _a, _b;
    const { gold } = bookOf(game), treasuries = game.playerTreasuries.getByPlayer(player);
    if (gold !== null) {
        return ((_a = treasuries.find((treasury) => treasury.yield() === gold)) !== null && _a !== void 0 ? _a : null);
    }
    if (treasuries.length > 1) {
        warnOnce(game, 'treasuries', 'a player has more than one treasury, so say which holds gold (`registerObjectives(game, { gold })`): until then nobody has any gold that an objective can see or add to.');
        return null;
    }
    return (_b = treasuries[0]) !== null && _b !== void 0 ? _b : null;
};
exports.goldTreasuryOf = goldTreasuryOf;
const NOT_MET = { current: 0, target: 1 };
/**
 * How far along `condition` is for `player`, read from `game` as it stands. `playerObjective` is the record it is
 *  being read for, whose count a `counted` condition reads: without one, nothing has been counted. Never throws: a condition of a type the
 *  game doesn't have, or one whose type throws or answers with something that isn't a number, is not met, and is
 *  warned of once.
 */
const evaluateCondition = (condition, player, game, { playerObjective = null } = {}) => {
    var _a;
    const type = bookOf(game).conditionTypes.get(condition === null || condition === void 0 ? void 0 : condition.type);
    if (type === undefined) {
        warnOnce(game, `type:${String(condition === null || condition === void 0 ? void 0 : condition.type)}`, `no condition type '${String(condition === null || condition === void 0 ? void 0 : condition.type)}' is registered in this game, so a condition of that type is never met.`);
        return { ...NOT_MET };
    }
    const context = {
        game,
        player,
        count: () => { var _a; return (_a = playerObjective === null || playerObjective === void 0 ? void 0 : playerObjective.count()) !== null && _a !== void 0 ? _a : 0; },
        evaluate: (nested) => (0, exports.evaluateCondition)(nested, player, game, { playerObjective }),
        treasury: () => (0, exports.goldTreasuryOf)(player, game),
        warn: (key, message) => warnOnce(game, `condition:${type.name}:${key}`, message),
    };
    try {
        const { current, target } = type.evaluate(condition, context);
        if (!Number.isFinite(current) || !Number.isFinite(target)) {
            throw new TypeError(`it answered ${String(current)} of ${String(target)}`);
        }
        return { current, target };
    }
    catch (error) {
        warnOnce(game, `evaluate:${type.name}`, `a condition of the type '${type.name}' couldn't be read, so it is not met: ${String((_a = error === null || error === void 0 ? void 0 : error.message) !== null && _a !== void 0 ? _a : error)}`);
        return { ...NOT_MET };
    }
};
exports.evaluateCondition = evaluateCondition;
const isMet = ({ current, target }) => current >= target;
// Gives a reward, or notes it as owed where its player has nowhere to put it yet: it is given at a later check.
const giveReward = ({ gold }, playerObjective, game) => {
    if (gold === undefined) {
        playerObjective.setRewardOwed(false);
        return;
    }
    const treasury = (0, exports.goldTreasuryOf)(playerObjective.player(), game);
    if (treasury === null) {
        warnOnce(game, `reward:${playerObjective.id()}`, `the ${gold} gold for completing '${playerObjective.objective()}' can't be given yet: its player has no treasury for it. It is given once they have.`);
        return;
    }
    // Before it is paid: nothing can come between the two, and a reward is never given twice.
    playerObjective.setRewardOwed(false);
    treasury.add(gold);
};
const endFor = ({ endsGame }, player, game) => {
    if (endsGame === undefined) {
        return;
    }
    (0, endGame_1.default)(endsGame.reason, endsGame.winner === false ? null : player, game.gameResult, game.rules, game.turn);
};
// Nobody wins by failing.
const endForFailure = ({ failureEndsGame }, game) => {
    if (failureEndsGame === undefined) {
        return;
    }
    (0, endGame_1.default)(failureEndsGame.reason, null, game.gameResult, game.rules, game.turn);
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
const evaluateObjectives = (player, given) => {
    const game = given !== null && given !== void 0 ? given : (0, exports.gameOf)(player);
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
    const thrown = [];
    try {
        while (book.waiting.size > 0) {
            const [next] = book.waiting;
            book.waiting.delete(next);
            try {
                checkAll(next, game, book);
            }
            catch (error) {
                thrown.push(error);
            }
        }
    }
    finally {
        book.checking = false;
    }
    if (thrown.length > 0) {
        throw thrown[0];
    }
};
exports.evaluateObjectives = evaluateObjectives;
const checkAll = (player, game, book) => {
    const registry = game.extension(PlayerObjective_1.playerObjectives);
    let changed;
    do {
        changed = false;
        registry
            .getByPlayer(player)
            .forEach((playerObjective) => {
            var _a;
            const status = playerObjective.status(), definition = book.definitions.get(playerObjective.objective());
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
                    if (playerObjective.rewardOwed() &&
                        definition.reward !== undefined) {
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
                warnOnce(game, `unknown:${playerObjective.objective()}`, `the objective '${playerObjective.objective()}' is a player's, and nothing loaded here defines it: it is kept as it is, and not checked.`);
                return;
            }
            if (status === 'locked') {
                if (!((_a = definition.requires) !== null && _a !== void 0 ? _a : []).every((required) => {
                    var _a;
                    return ((_a = registry.getByPlayerAndObjective(player, required)) === null || _a === void 0 ? void 0 : _a.status()) ===
                        'complete';
                })) {
                    return;
                }
                playerObjective.activate();
                changed = true;
            }
            const progress = (0, exports.evaluateCondition)(definition.condition, player, game, {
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
                    game.rules.process(ObjectiveCompleted_1.default, playerObjective, definition, game);
                }
                finally {
                    // Whatever a rule threw, the game it should have ended is ended.
                    playerObjective.setEndingOwed(false);
                    endFor(definition, player, game);
                }
                return;
            }
            if (definition.failsWhen !== undefined &&
                isMet((0, exports.evaluateCondition)(definition.failsWhen, player, game, {
                    playerObjective,
                })) &&
                playerObjective.fail(game.turn.value())) {
                changed = true;
                playerObjective.setEndingOwed(definition.failureEndsGame !== undefined);
                try {
                    game.rules.process(ObjectiveFailed_1.default, playerObjective, definition, game);
                }
                finally {
                    playerObjective.setEndingOwed(false);
                    endForFailure(definition, game);
                }
            }
        });
    } while (changed);
};
function assignObjectives(player, gameOrWhich, selection) {
    // The game is given when something follows it, or when what follows the player is a game and no selection.
    const withGame = selection !== undefined ||
        typeof (gameOrWhich === null || gameOrWhich === void 0 ? void 0 : gameOrWhich.extension) === 'function', which = (withGame ? selection : gameOrWhich);
    // Before the game is looked for, so a slip in the selection is said as that.
    if (!Array.isArray(which) &&
        (typeof which !== 'object' ||
            which === null ||
            typeof which.group !== 'string')) {
        throw new checks_1.ObjectiveError([
            'say which objectives to assign: a list of ids, or `{ group }`',
        ]);
    }
    const game = withGame ? gameOrWhich : gameFor(player), book = bookOf(game), registry = game.extension(PlayerObjective_1.playerObjectives);
    const asked = Array.isArray(which)
        ? which
        : [...book.definitions.values()]
            .filter(({ group }) => group === which.group)
            .map(({ id }) => id), unknown = asked.filter((id) => !book.definitions.has(id));
    if (!Array.isArray(which) && asked.length === 0) {
        throw new checks_1.ObjectiveError([
            `no objective defined in this game is in the group '${which.group}'`,
        ]);
    }
    if (unknown.length > 0) {
        throw new checks_1.ObjectiveError(unknown.map((id) => `'${String(id)}' can't be assigned: it is no objective defined in this game`));
    }
    const made = [], visited = new Set(), assign = (id) => {
        var _a, _b;
        if (visited.has(id)) {
            return;
        }
        visited.add(id);
        // Defined ones only require defined ones, in no circle: `defineObjectives` saw to it.
        ((_b = (_a = book.definitions.get(id)) === null || _a === void 0 ? void 0 : _a.requires) !== null && _b !== void 0 ? _b : []).forEach(assign);
        if (registry.getByPlayerAndObjective(player, id) !== null) {
            return;
        }
        const playerObjective = new PlayerObjective_1.default(player, id);
        registry.register(playerObjective);
        made.push(playerObjective);
    };
    asked.forEach(assign);
    (0, exports.evaluateObjectives)(player, game);
    return made;
}
exports.assignObjectives = assignObjectives;
function advanceObjective(player, gameOrId, idOrBy, amount) {
    const without = typeof gameOrId === 'string', game = without ? (0, exports.gameOf)(player) : gameOrId, id = (without ? gameOrId : idOrBy), given = without ? idOrBy : amount, by = given === undefined ? 1 : given;
    if (typeof by !== 'number' || !Number.isInteger(by) || by <= 0) {
        throw new TypeError(`What is counted towards an objective is a whole number above nought, and not ${String(by)}.`);
    }
    // In no game any more (defeated, say): nothing of theirs to count towards.
    if (game === null) {
        return false;
    }
    const playerObjective = game
        .extension(PlayerObjective_1.playerObjectives)
        .getByPlayerAndObjective(player, id);
    if (playerObjective === null || playerObjective.status() !== 'active') {
        return false;
    }
    playerObjective.addCount(by);
    (0, exports.evaluateObjectives)(player, game);
    return true;
}
exports.advanceObjective = advanceObjective;
// A copy of `condition` for a client, saying what a page can't find for itself: the name of the city a `city-held`
//  condition is about, as it is called now (its last name, once destroyed), or `null` where no such city is in the
//  game. Its name and nothing else of it: the player may never have seen the city. Conditions held by it likewise.
const described = (condition, game) => {
    var _a, _b;
    const copy = JSON.parse(JSON.stringify(condition));
    // Something a type of a plugin's own let through that is no condition: sent as it is.
    if (typeof copy !== 'object' || copy === null) {
        return copy;
    }
    if (copy.type === 'city-held') {
        copy.name = (_b = (_a = (0, conditions_1.cityById)(game, copy.city)) === null || _a === void 0 ? void 0 : _a.name()) !== null && _b !== void 0 ? _b : null;
    }
    if (Array.isArray(copy.conditions)) {
        copy.conditions = copy.conditions.map((nested) => described(nested, game));
    }
    return copy;
};
// How far along each condition an `all-of` holds is, for the player whose record this is, while there is still
//  something to do.
const partsOf = ({ type, conditions }, playerObjective, game) => playerObjective.status() === 'active' &&
    type === 'all-of' &&
    Array.isArray(conditions)
    ? conditions.map((condition) => (0, exports.evaluateCondition)(condition, playerObjective.player(), game, {
        playerObjective,
    }))
    : [];
/**
 * `player`'s objectives as their client is sent them, in the order they were assigned. Read from the records and the
 *  definitions, and nothing is checked again: the progress is the last check's. Two things are read from the game: the
 *  name of a `city-held` condition's city, and how far along each part of an `all-of` is.
 *  A record whose objective nothing loaded here defines is left out, as there is nothing to say of it.
 */
const playerObjectivesOf = (player, game) => {
    const { definitions } = bookOf(game);
    return game
        .extension(PlayerObjective_1.playerObjectives)
        .getByPlayer(player)
        .flatMap((playerObjective) => {
        var _a, _b, _c, _d;
        const definition = definitions.get(playerObjective.objective());
        if (definition === undefined) {
            return [];
        }
        return [
            {
                id: definition.id,
                group: (_a = definition.group) !== null && _a !== void 0 ? _a : null,
                status: playerObjective.status(),
                condition: described(definition.condition, game),
                progress: playerObjective.progress(),
                parts: partsOf(definition.condition, playerObjective, game),
                requires: [...((_b = definition.requires) !== null && _b !== void 0 ? _b : [])],
                reward: definition.reward === undefined ? null : { ...definition.reward },
                endsGame: (_d = (_c = definition.endsGame) === null || _c === void 0 ? void 0 : _c.reason) !== null && _d !== void 0 ? _d : null,
                completedTurn: playerObjective.completedTurn(),
                failedTurn: playerObjective.failedTurn(),
            },
        ];
    });
};
exports.playerObjectivesOf = playerObjectivesOf;
// The game `player` is in, of those that share `rules`: the last to register that has them, so a game made to load
//  into takes its own players and leaves the first game its own. It holds no game: see `registered`.
const playingIn = (rules) => (player) => {
    var _a;
    return (_a = sharing(rules)
        .reverse()
        .find((game) => game.players.includes(player))) !== null && _a !== void 0 ? _a : null;
};
const additionalDataFor = (current) => [
    new AdditionalData_1.default(Player_1.default, 'objectives', (player) => {
        const game = current(player);
        return game === null ? [] : (0, exports.playerObjectivesOf)(player, game);
    }),
];
/**
 * Each player's objectives as `objectives`, a key of that player's own data: `playerObjectivesOf`. A player's data
 *  holds their own and nobody else's. Who is sent a player's data in full is the host's to say.
 */
const getAdditionalData = (game) => additionalDataFor(() => game);
exports.getAdditionalData = getAdditionalData;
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
const registerObjectives = (game, { gold, prefix, turnStart = new Low_1.default() } = {}) => {
    var _a;
    const book = bookOf(game);
    if (book.registered) {
        return;
    }
    const others = sharing(game.rules), from = others.length === 0 ? null : bookOf(others[others.length - 1]);
    book.registered = true;
    book.gold = (_a = gold !== null && gold !== void 0 ? gold : from === null || from === void 0 ? void 0 : from.gold) !== null && _a !== void 0 ? _a : null;
    book.prefix = prefix !== null && prefix !== void 0 ? prefix : from === null || from === void 0 ? void 0 : from.prefix;
    // Its own copy of them, so replacing a type in one game leaves the other's.
    from === null || from === void 0 ? void 0 : from.conditionTypes.forEach((type, name) => {
        if (!book.conditionTypes.has(name) ||
            conditions_1.default.includes(book.conditionTypes.get(name))) {
            book.conditionTypes.set(name, type);
        }
    });
    from === null || from === void 0 ? void 0 : from.definitions.forEach((definition, id) => {
        if (!book.definitions.has(id)) {
            book.definitions.set(id, definition);
            book.inherited.add(id);
        }
    });
    // Those still in use, and this one.
    registered = [...registeredGames(), game].map((held) => new WeakRef(held));
    // Of the registry alone: a rule or a key that held the game would keep it for as long as the registry is.
    const current = playingIn(game.rules), ruleId = (0, exports.objectiveRuleIds)(book.prefix).turnStart;
    if (game.classes.get('PlayerObjective') !== PlayerObjective_1.default) {
        game.classes.register(PlayerObjective_1.default);
    }
    if (!game.additionalData
        .getByType(Player_1.default)
        .some((additionalData) => additionalData.key() === 'objectives')) {
        game.additionalData.register(...additionalDataFor(current));
    }
    if (game.rules.getById(ruleId) === null) {
        game.rules.register(new TurnStart_1.default(ruleId, turnStart, new Criterion_1.default((player) => {
            const playing = current(player);
            return (playing !== null &&
                playing.extension(PlayerObjective_1.playerObjectives).getByPlayer(player).length > 0);
        }), new Effect_1.default((player) => {
            const playing = current(player);
            if (playing !== null) {
                (0, exports.evaluateObjectives)(player, playing);
            }
        })));
    }
};
exports.registerObjectives = registerObjectives;
exports.default = exports.registerObjectives;
//# sourceMappingURL=objectives.js.map