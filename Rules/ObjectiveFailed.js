"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ObjectiveFailed = void 0;
const Rule_1 = require("@civ-clone/core-rule/Rule");
/**
 * A player has failed an objective (its `failsWhen` was met while it was active): processed once for each, after its
 *  record says `failed`. For notices, and for a storyline to act on.
 */
class ObjectiveFailed extends Rule_1.default {
}
exports.ObjectiveFailed = ObjectiveFailed;
exports.default = ObjectiveFailed;
//# sourceMappingURL=ObjectiveFailed.js.map