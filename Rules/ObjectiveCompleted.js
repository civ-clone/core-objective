"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ObjectiveCompleted = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
/**
 * A player has completed an objective: processed once for each, after its record says `complete` and its reward is
 *  given, and before anything it unlocks becomes active or the game ends for it. For notices, and for a storyline to
 *  act on (assigning what comes next, say).
 */
class ObjectiveCompleted extends Rule_1.default {
}
exports.ObjectiveCompleted = ObjectiveCompleted;
exports.default = ObjectiveCompleted;
//# sourceMappingURL=ObjectiveCompleted.js.map