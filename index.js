"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isA = exports.cityIdAt = exports.cityById = exports.CONDITION_TYPES = exports.checkDefinitions = exports.checkCondition = exports.assertDefinitions = exports.ObjectiveError = void 0;
__exportStar(require("./ObjectiveDefinition"), exports);
__exportStar(require("./PlayerObjective"), exports);
__exportStar(require("./Rules"), exports);
var checks_1 = require("./checks");
Object.defineProperty(exports, "ObjectiveError", { enumerable: true, get: function () { return checks_1.ObjectiveError; } });
Object.defineProperty(exports, "assertDefinitions", { enumerable: true, get: function () { return checks_1.assertDefinitions; } });
Object.defineProperty(exports, "checkCondition", { enumerable: true, get: function () { return checks_1.checkCondition; } });
Object.defineProperty(exports, "checkDefinitions", { enumerable: true, get: function () { return checks_1.checkDefinitions; } });
var conditions_1 = require("./conditions");
Object.defineProperty(exports, "CONDITION_TYPES", { enumerable: true, get: function () { return conditions_1.CONDITION_TYPES; } });
Object.defineProperty(exports, "cityById", { enumerable: true, get: function () { return conditions_1.cityById; } });
Object.defineProperty(exports, "cityIdAt", { enumerable: true, get: function () { return conditions_1.cityIdAt; } });
Object.defineProperty(exports, "isA", { enumerable: true, get: function () { return conditions_1.isA; } });
__exportStar(require("./objectives"), exports);
//# sourceMappingURL=index.js.map