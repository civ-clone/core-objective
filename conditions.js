"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONDITION_TYPES = exports.isA = void 0;
const DataObject_1 = require("@civ-clone/core-data-object/DataObject");
/**
 * Whether `value`'s class, or one it extends, is called `name`: by the name a save has for it (`GoldYield`) or the
 *  class's own (`Gold`).
 */
const isA = (value, name) => {
    let Class = typeof value === 'function'
        ? value
        : value === null || value === void 0 ? void 0 : value.constructor;
    while (typeof Class === 'function' && Class !== Function.prototype) {
        if (Class.name === name || (0, DataObject_1.typeNameOf)(Class) === name) {
            return true;
        }
        Class = Object.getPrototypeOf(Class);
    }
    return false;
};
exports.isA = isA;
// As core-civilization's `CityNameRegistry` compares names: two that differ only in case are one name to a player.
const collator = new Intl.Collator('en', { sensitivity: 'accent' });
const sameName = (a, b) => collator.compare(a.trim(), b.trim()) === 0;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value) => Number.isInteger(value) && value > 0;
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isPosition = (value) => isObject(value) && Number.isInteger(value.x) && Number.isInteger(value.y);
const needsCount = (condition) => isCount(condition.count)
    ? []
    : ['needs `count`, a whole number above nought'];
const met = (is) => ({
    current: is ? 1 : 0,
    target: 1,
});
const isMet = ({ current, target }) => current >= target;
const citiesOf = ({ game, player }) => game.cities
    .getByPlayer(player)
    .filter((city) => !city.destroyed());
// Everyone the player has had anything to do with: each interaction (a contact, a treaty, a talk) is between players
//  who have met.
const metBy = ({ game, player }) => [
    ...new Set(game.interactions
        .getByPlayer(player)
        .flatMap((interaction) => interaction.players())
        .filter((other) => other !== player)),
];
const nestedConditions = (condition, check) => {
    const { conditions } = condition;
    if (!Array.isArray(conditions) || conditions.length === 0) {
        return ['needs `conditions`, a list of one or more conditions'];
    }
    return Array.from(conditions).flatMap((nested, index) => check.nested(nested, `condition ${index + 1} of its \`conditions\``));
};
const progressOfEach = (condition, context) => (Array.isArray(condition.conditions) ? condition.conditions : []).map((nested) => context.evaluate(nested));
/**
 * The condition types every game has.
 *
 * | `type` | Parameters | Met when the player… |
 * | - | - | - |
 * | `cities-owned` | `count` | has that many cities |
 * | `city-held` | `name`, or `at: { x, y }` | has the city of that name, or the city on that tile |
 * | `tiles-seen` | `count` | has seen that many tiles |
 * | `advance-known` | `advance` (a class name) | has discovered it |
 * | `players-met` | `count`, or `civilization` (a class name) | has met that many other players, or that one |
 * | `year-reached` | `year` | is in that year or a later one |
 * | `gold-held` | `count` | has that much gold |
 * | `units-owned` | `unit` (a class name), `count` (1 without) | has that many units of that class, or of one that extends it |
 * | `all-of` | `conditions` | meets every one of them |
 * | `any-of` | `conditions` | meets one of them |
 */
exports.CONDITION_TYPES = [
    {
        name: 'cities-owned',
        parameters: ['count'],
        check: needsCount,
        evaluate: (condition, context) => ({
            current: citiesOf(context).length,
            target: condition.count,
        }),
    },
    {
        name: 'city-held',
        parameters: ['name', 'at'],
        check: ({ name, at }) => (name === undefined) === (at === undefined)
            ? [
                "needs one of `name`, the city's name, and `at`, its tile's `x` and `y`",
            ]
            : name !== undefined && !isText(name)
                ? ["needs `name` to be the city's name"]
                : at !== undefined && !isPosition(at)
                    ? ['needs `at` to be a tile: `x` and `y`, each a whole number']
                    : [],
        evaluate: ({ name, at }, context) => met(citiesOf(context).some((city) => isPosition(at)
            ? city.tile().x() === at.x && city.tile().y() === at.y
            : sameName(city.name(), String(name)))),
    },
    {
        name: 'tiles-seen',
        parameters: ['count'],
        check: needsCount,
        evaluate: (condition, { game, player }) => ({
            current: game.playerWorlds
                .getBy('player', player)
                .reduce((total, playerWorld) => total + playerWorld.entries().length, 0),
            target: condition.count,
        }),
    },
    {
        name: 'advance-known',
        parameters: ['advance'],
        check: ({ advance }) => isText(advance) ? [] : ["needs `advance`, an advance's class name"],
        evaluate: ({ advance }, { game, player }) => met(game.playerResearch
            .getBy('player', player)
            .some((playerResearch) => playerResearch
            .complete()
            .some((known) => (0, exports.isA)(known, String(advance))))),
    },
    {
        name: 'players-met',
        parameters: ['count', 'civilization'],
        check: ({ count, civilization }) => (count === undefined) === (civilization === undefined)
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
                ? { current: others.length, target: count }
                : met(others.some((other) => (0, exports.isA)(other.civilization(), String(civilization))));
        },
    },
    {
        name: 'year-reached',
        parameters: ['year'],
        check: ({ year }) => Number.isInteger(year) ? [] : ['needs `year`, a whole number'],
        evaluate: ({ year }, { game }) => ({
            current: game.year.value(game.turn.value()),
            target: year,
        }),
    },
    {
        name: 'gold-held',
        parameters: ['count'],
        check: needsCount,
        evaluate: (condition, context) => {
            var _a, _b;
            return ({
                current: (_b = (_a = context.treasury()) === null || _a === void 0 ? void 0 : _a.value()) !== null && _b !== void 0 ? _b : 0,
                target: condition.count,
            });
        },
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
                .filter((owned) => (0, exports.isA)(owned, String(unit))).length,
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
        evaluate: (condition, context) => met(progressOfEach(condition, context).some(isMet)),
    },
];
exports.default = exports.CONDITION_TYPES;
//# sourceMappingURL=conditions.js.map