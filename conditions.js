"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONDITION_TYPES = exports.cityIdAt = exports.cityById = exports.isA = void 0;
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
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value) => Number.isInteger(value) && value > 0;
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const needsCount = (condition) => isCount(condition.count)
    ? []
    : ['needs `count`, a whole number above nought'];
const met = (is) => ({
    current: is ? 1 : 0,
    target: 1,
});
const isMet = ({ current, target }) => current >= target;
/**
 * The city in `game` with the id `id`, standing or destroyed, or `null`. Looked for in `game`'s own cities: a game
 *  made to load into holds its own cities, under the ids the game it was saved from had.
 */
const cityById = (game, id) => {
    var _a;
    return typeof id !== 'string'
        ? null
        : (_a = game.cities.entries().find((city) => city.id() === id)) !== null && _a !== void 0 ? _a : null;
};
exports.cityById = cityById;
/**
 * The id of the city on the tile at `x`, `y`, for a `city-held` condition, or `null` when none was ever founded there:
 *  for a scenario, which places its cities by position, to name them once they are placed.
 *
 * It is the first city founded on the tile, standing or destroyed, and so the same answer after that city has been
 *  destroyed and another founded where it stood, and the same again in a game loaded from a save: definitions aren't
 *  saved, so a plugin asks again as it defines its objectives in the loaded game.
 */
const cityIdAt = (game, { x, y }) => {
    var _a, _b;
    return (_b = (_a = game.cities
        .entries()
        .find((city) => city.tile().x() === x && city.tile().y() === y)) === null || _a === void 0 ? void 0 : _a.id()) !== null && _b !== void 0 ? _b : null;
};
exports.cityIdAt = cityIdAt;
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
// Whether `player` is of the civilization called `name`: not, while they have none (asking throws).
const isOfCivilization = (player, name) => {
    try {
        return (0, exports.isA)(player.civilization(), name);
    }
    catch (_a) {
        return false;
    }
};
const optionalCount = (count) => count === undefined || isCount(count)
    ? []
    : ['needs `count` to be a whole number above nought, or left out'];
const optionalName = (name, value, what) => value === undefined || isText(value)
    ? []
    : [`needs \`${name}\` to be ${what}'s class name, or left out`];
const isArea = (value) => isObject(value) &&
    [value.x, value.y].every((at) => Number.isInteger(at) && at >= 0) &&
    isCount(value.width) &&
    isCount(value.height) &&
    Object.keys(value).length === 4;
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
        // The city itself, by its id, and neither its name nor its tile: a city can be renamed to anything by whoever
        //  holds it, and once it is destroyed another can be founded where it stood, under its name even.
        parameters: ['city', 'orDestroyed'],
        check: ({ city, orDestroyed }) => [
            ...(isText(city) ? [] : ["needs `city`, the city's id (`cityIdAt`)"]),
            ...(orDestroyed === undefined || typeof orDestroyed === 'boolean'
                ? []
                : ['has an `orDestroyed` that is neither true nor false']),
        ],
        evaluate: ({ city: id, orDestroyed }, context) => {
            const city = (0, exports.cityById)(context.game, id);
            if (city === null) {
                context.warn(`city:${String(id)}`, `no city in this game has the id '${String(id)}', so a \`city-held\` condition that names it is never met.`);
                return met(false);
            }
            // Asked of the city, and before whose it is: a destroyed city still says who held it last.
            if (city.destroyed()) {
                return met(orDestroyed === true);
            }
            return met(city.player() === context.player);
        },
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
        name: 'units-left',
        // For a battle: an army beaten when few enough of it are left, or a leader lost when none is.
        parameters: ['count', 'unit', 'civilization'],
        check: ({ count, unit, civilization }) => [
            ...(count === undefined || count === 0 || isCount(count)
                ? []
                : ['needs `count` to be a whole number, nought or more, or left out']),
            ...optionalName('unit', unit, 'a unit'),
            ...optionalName('civilization', civilization, 'a civilization'),
        ],
        evaluate: ({ count, unit, civilization }, { game, player, warn }) => {
            var _a;
            // Read as nobody left, it would be met at once: a slip, or a civilization already defeated.
            if (civilization !== undefined &&
                !game.players
                    .entries()
                    .some((other) => isOfCivilization(other, String(civilization)))) {
                warn(`civilization:${String(civilization)}`, `nobody in this game is '${String(civilization)}', so a \`units-left\` condition that names it is met.`);
            }
            return met(game.units
                .entries()
                .filter((left) => !left.destroyed() &&
                (civilization === undefined
                    ? left.player() === player
                    : isOfCivilization(left.player(), String(civilization))) &&
                (unit === undefined || (0, exports.isA)(left, String(unit)))).length <= ((_a = count) !== null && _a !== void 0 ? _a : 0));
        },
    },
    {
        name: 'units-in-area',
        parameters: ['area', 'count', 'unit'],
        check: ({ area, count, unit }) => [
            ...(isArea(area)
                ? []
                : [
                    'needs `area`, with `x` and `y` from nought and `width` and `height` above it, all whole numbers',
                ]),
            ...optionalCount(count),
            ...optionalName('unit', unit, 'a unit'),
        ],
        evaluate: ({ area, count, unit }, { game, player }) => {
            const { x, y, width, height } = area;
            return {
                current: game.units.getByPlayer(player).filter((owned) => {
                    const tile = owned.tile();
                    return (!owned.destroyed() &&
                        tile.x() >= x &&
                        tile.x() < x + width &&
                        tile.y() >= y &&
                        tile.y() < y + height &&
                        (unit === undefined || (0, exports.isA)(owned, String(unit))));
                }).length,
                target: isCount(count) ? count : 1,
            };
        },
    },
    {
        name: 'turn-reached',
        // For a calendar whose turns are shorter than a year, which `year-reached` can't tell apart.
        parameters: ['turn'],
        check: ({ turn }) => isCount(turn) ? [] : ['needs `turn`, a whole number above nought'],
        evaluate: ({ turn }, { game }) => ({
            current: game.turn.value(),
            target: turn,
        }),
    },
    {
        name: 'improvement-built',
        parameters: ['improvement', 'count'],
        check: ({ improvement, count }) => [
            ...(isText(improvement)
                ? []
                : ["needs `improvement`, a city improvement's class name"]),
            ...optionalCount(count),
        ],
        evaluate: ({ improvement, count }, context) => ({
            current: citiesOf(context).filter((city) => context.game.cityImprovements
                .getByCity(city)
                .some((built) => (0, exports.isA)(built, String(improvement)))).length,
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
    {
        name: 'counted',
        parameters: ['count'],
        check: needsCount,
        evaluate: ({ count }, context) => ({
            current: context.count(),
            target: count,
        }),
    },
];
exports.default = exports.CONDITION_TYPES;
//# sourceMappingURL=conditions.js.map