"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.playerObjectives = exports.PlayerObjectiveRegistry = exports.PlayerObjective = void 0;
const DataObject_1 = require("@civ-clone/core-data-object/DataObject");
const EntityRegistry_1 = require("@civ-clone/core-registry/EntityRegistry");
const Extension_1 = require("@civ-clone/core-game/Extension");
/**
 * How one player stands with one objective: all a save holds of it. The objective is named by its definition's id
 *  (`objective()`: `id()` is the record's own, as every entity's is), never held, so a plugin can change what it asks
 *  for between versions and a save made before still loads.
 *
 * It only records. `assignObjectives` makes one and `evaluateObjectives` moves it on.
 */
class PlayerObjective extends DataObject_1.DataObject {
    constructor(player, objective) {
        super();
        this._completedTurn = null;
        this._count = 0;
        this._current = 0;
        this._endingOwed = false;
        this._failedTurn = null;
        this._rewardOwed = false;
        this._status = 'locked';
        this._target = 0;
        this._player = player;
        this._objective = objective;
        this.addKey('completedTurn', 'failedTurn', 'objective', 'player', 'progress', 'status');
    }
    /** Adds `by` to its count (`count()`). */
    addCount(by) {
        this._count = this.count() + by;
    }
    /**
     * What a plugin has counted towards it with `advanceObjective`: battles won, say. A `counted` condition reads it.
     *  Nought until something is counted.
     */
    count() {
        var _a;
        return (_a = this._count) !== null && _a !== void 0 ? _a : 0;
    }
    /** Becomes `active`, from `locked`: what it requires is complete. */
    activate() {
        if (this._status === 'locked') {
            this._status = 'active';
        }
    }
    /** Becomes `complete`, in `turn`, from `active`. Returns whether it did: `false` for one already over. */
    complete(turn) {
        if (this._status !== 'active') {
            return false;
        }
        this._status = 'complete';
        this._completedTurn = turn;
        return true;
    }
    /** The turn it was completed in, or `null`. */
    completedTurn() {
        var _a;
        return (_a = this._completedTurn) !== null && _a !== void 0 ? _a : null;
    }
    /**
     * Whether the game it ends is still to be ended: so from its completion, or its failure, until its rules are done, which matters
     *  only to a save made in between. The game is ended at that save's next check.
     */
    endingOwed() {
        var _a;
        return (_a = this._endingOwed) !== null && _a !== void 0 ? _a : false;
    }
    /** Becomes `failed`, in `turn`, from `active`. Returns whether it did: `false` for one already over. */
    fail(turn) {
        if (this._status !== 'active') {
            return false;
        }
        this._status = 'failed';
        this._failedTurn = turn;
        return true;
    }
    /** The turn it failed in, or `null`. */
    failedTurn() {
        var _a;
        return (_a = this._failedTurn) !== null && _a !== void 0 ? _a : null;
    }
    /** The id of the definition it is the player's record of. */
    objective() {
        return this._objective;
    }
    player() {
        return this._player;
    }
    /** How far along it was when last checked: nought of nought before its first check. */
    progress() {
        var _a, _b;
        return { current: (_a = this._current) !== null && _a !== void 0 ? _a : 0, target: (_b = this._target) !== null && _b !== void 0 ? _b : 0 };
    }
    /** Notes whether the game it ends is still to be ended. */
    setEndingOwed(owed) {
        this._endingOwed = owed;
    }
    /** Notes how far along it is, as it is checked. */
    setProgress({ current, target }) {
        this._current = current;
        this._target = target;
    }
    /**
     * Whether its reward is still to be given: its player had nowhere to put it when it was completed. It is given at a
     *  later check, once they have.
     */
    rewardOwed() {
        var _a;
        return (_a = this._rewardOwed) !== null && _a !== void 0 ? _a : false;
    }
    /** Notes whether its reward is still to be given. */
    setRewardOwed(owed) {
        this._rewardOwed = owed;
    }
    status() {
        var _a;
        return (_a = this._status) !== null && _a !== void 0 ? _a : 'locked';
    }
}
exports.PlayerObjective = PlayerObjective;
class PlayerObjectiveRegistry extends EntityRegistry_1.EntityRegistry {
    constructor() {
        super(PlayerObjective);
        this._byPlayer = this.index((playerObjective) => playerObjective.player());
    }
    /** The player's records, in the order they were assigned. */
    getByPlayer(player) {
        return this._byPlayer.get(player);
    }
    /** The player's record of the objective `objective`, or `null`. */
    getByPlayerAndObjective(player, objective) {
        var _a;
        return ((_a = this.getByPlayer(player).find((playerObjective) => playerObjective.objective() === objective)) !== null && _a !== void 0 ? _a : null);
    }
}
exports.PlayerObjectiveRegistry = PlayerObjectiveRegistry;
/** Every player's records, one game's own, saved with the game. */
exports.playerObjectives = (0, Extension_1.defineExtension)('core-objective:player-objectives', {
    create: () => new PlayerObjectiveRegistry(),
    disposition: 'state',
});
exports.default = PlayerObjective;
//# sourceMappingURL=PlayerObjective.js.map