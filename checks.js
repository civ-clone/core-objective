"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertDefinitions = exports.checkDefinitions = exports.checkCondition = exports.CONDITION_TYPE_NAME = exports.ObjectiveError = void 0;
const conditions_1 = require("./conditions");
/** What is wrong with some objectives, every problem found and not only the first: `problems` has one line for each. */
class ObjectiveError extends Error {
    constructor(problems) {
        super(`The objectives can't be used:\n${problems
            .map((problem) => `- ${problem}`)
            .join('\n')}`);
        this.name = 'ObjectiveError';
        this.problems = problems;
    }
}
exports.ObjectiveError = ObjectiveError;
/** What an objective's id must be: lower-case words and digits, joined by single `-`, `.`, `:` or `/`. */
const ID = /^[a-z0-9]+([-.:/][a-z0-9]+)*$/;
/** What a reason for the game ending must be, as core-turn-based-game's are: lower-case words joined by hyphens. */
const REASON = /^[a-z]+(-[a-z]+)*$/;
/** What a condition type's name must be. */
exports.CONDITION_TYPE_NAME = /^([a-z0-9]+(-[a-z0-9]+)*:)?[a-z0-9]+(-[a-z0-9]+)*$/;
const KEYS = [
    'id',
    'group',
    'condition',
    'requires',
    'reward',
    'endsGame',
    'failsWhen',
    'failureEndsGame',
];
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** `value` as words for a problem: never throws, as `String` does for an object with no way to be a string. */
const said = (value) => {
    try {
        return typeof value === 'string' ? `'${value}'` : String(value);
    }
    catch (_a) {
        return `a value that can't be read (${typeof value})`;
    }
};
const listed = (names) => names.map((name) => `\`${name}\``).join(', ');
// Where in `value` there is a function, as a path (`conditions.0.when`), or `null`: a condition is plain data.
const functionIn = (value, path = [], seen = new Set()) => {
    if (typeof value === 'function') {
        return path.join('.');
    }
    if (typeof value !== 'object' || value === null || seen.has(value)) {
        return null;
    }
    seen.add(value);
    for (const [key, held] of Object.entries(value)) {
        const found = functionIn(held, [...path, key], seen);
        if (found !== null) {
            return found;
        }
    }
    return null;
};
/**
 * What is wrong with `condition`, said of `what` ("its condition"): none for one that can be read. `types` are the
 *  condition types it may be of.
 */
const checkCondition = (condition, what, types = conditions_1.default) => {
    const byName = new Map(Array.from(types).map((type) => [type.name, type])), held = functionIn(condition);
    if (held !== null) {
        return [
            `${what} holds a function${held === '' ? '' : ` (\`${held}\`)`}: a condition is plain data, read by its type`,
        ];
    }
    const check = (nested, nestedWhat) => {
        var _a, _b, _c;
        if (!isObject(nested) || typeof nested.type !== 'string') {
            return [
                `${nestedWhat} is not a condition: an object with a \`type\`, the name of a condition type`,
            ];
        }
        const type = byName.get(nested.type);
        if (type === undefined) {
            return [
                `${nestedWhat} is of the type '${nested.type}', which nothing loaded here has registered (there are: ${[
                    ...byName.keys(),
                ]
                    .sort()
                    .join(', ')})`,
            ];
        }
        const { parameters } = type, others = parameters === undefined
            ? []
            : Object.keys(nested).filter((key) => key !== 'type' && !parameters.includes(key)), mistaken = others.length === 0
            ? []
            : [
                `${nestedWhat} (${type.name}) has ${listed(others)}, which it doesn't take${parameters === undefined || parameters.length === 0
                    ? ''
                    : ` (it takes: ${listed([...parameters])})`}`,
            ];
        // What the conditions it holds were found to have wrong: each already says where it is, so is passed on whole.
        const whole = new Set();
        try {
            return [
                ...mistaken,
                ...((_b = (_a = type.check) === null || _a === void 0 ? void 0 : _a.call(type, nested, {
                    nested: (inner, innerWhat) => {
                        const found = check(inner, `${nestedWhat}: ${innerWhat}`);
                        found.forEach((problem) => whole.add(problem));
                        return found;
                    },
                })) !== null && _b !== void 0 ? _b : []).map((problem) => whole.has(problem)
                    ? problem
                    : `${nestedWhat} (${type.name}) ${problem}`),
            ];
        }
        catch (error) {
            return [
                `${nestedWhat} (${type.name}) couldn't be checked: ${said((_c = error === null || error === void 0 ? void 0 : error.message) !== null && _c !== void 0 ? _c : error)}`,
            ];
        }
    };
    return check(condition, what);
};
exports.checkCondition = checkCondition;
// The first circle of requirements found from `id`, as the ids round it (the first again at the end), or `null`.
//  `clear` are the ids already known to lead to no circle, so each is walked once however many require it.
const circleFrom = (id, requires, clear, path = []) => {
    var _a;
    if (clear.has(id)) {
        return null;
    }
    const at = path.indexOf(id);
    if (at !== -1) {
        return [...path.slice(at), id];
    }
    for (const required of (_a = requires.get(id)) !== null && _a !== void 0 ? _a : []) {
        const circle = circleFrom(required, requires, clear, [...path, id]);
        if (circle !== null) {
            return circle;
        }
    }
    clear.add(id);
    return null;
};
/**
 * What is wrong with `definitions`, in plain language, with no game needed: none for objectives that can be used.
 *  For a plugin's own tests, and what `defineObjectives` refuses them for.
 *
 * `types` are the condition types a condition may be of: the built-in ones, without. `known` are the ids of objectives
 *  already defined, which these may require and may not repeat.
 *
 * It doesn't ask whether what a condition names (an advance, a unit, a city) is in the game: a name nothing has is
 *  simply never met.
 */
const checkDefinitions = (definitions, types = conditions_1.default, known = []) => {
    if (!Array.isArray(definitions)) {
        return ['the objectives are not a list'];
    }
    const problems = [], typeList = Array.from(types), knownIds = new Set(known), counts = new Map(), requires = new Map(), list = Array.from(definitions);
    list.forEach((definition) => {
        var _a;
        if (isObject(definition) && typeof definition.id === 'string') {
            counts.set(definition.id, ((_a = counts.get(definition.id)) !== null && _a !== void 0 ? _a : 0) + 1);
        }
    });
    counts.forEach((count, id) => {
        if (count > 1) {
            problems.push(`the id '${id}' is used by ${count} objectives`);
        }
        if (knownIds.has(id)) {
            problems.push(`the objective '${id}' is already defined in this game`);
        }
    });
    list.forEach((definition, index) => {
        if (!isObject(definition)) {
            problems.push(`objective ${index + 1} is not a description`);
            return;
        }
        const { id } = definition;
        if (typeof id !== 'string' || !ID.test(id)) {
            problems.push(`objective ${index + 1} needs an \`id\` of lower-case words and digits, joined by \`-\`, \`.\`, \`:\` or \`/\`${id === undefined ? '' : `, and has ${said(id)}`}`);
            return;
        }
        const the = `the objective '${id}'`, unknown = Object.keys(definition).filter((key) => !KEYS.includes(key));
        if (unknown.length > 0) {
            problems.push(`${the} has ${listed(unknown)}, which an objective doesn't have (it has: ${listed(KEYS)})`);
        }
        if (definition.group !== undefined &&
            (typeof definition.group !== 'string' || definition.group.trim() === '')) {
            problems.push(`${the}: its \`group\` is not a name`);
        }
        problems.push(...(0, exports.checkCondition)(definition.condition, `${the}: its condition`, typeList));
        if (definition.failsWhen !== undefined) {
            problems.push(...(0, exports.checkCondition)(definition.failsWhen, `${the}: its \`failsWhen\``, typeList));
        }
        if (definition.requires !== undefined) {
            if (!Array.isArray(definition.requires)) {
                problems.push(`${the}: its \`requires\` is not a list of ids`);
            }
            else {
                const required = [];
                Array.from(definition.requires).forEach((other) => {
                    if (typeof other !== 'string') {
                        problems.push(`${the} requires ${said(other)}, which is not an id`);
                    }
                    else if (other === id) {
                        problems.push(`${the} requires itself, so it could never be active`);
                    }
                    else if (!counts.has(other) && !knownIds.has(other)) {
                        problems.push(`${the} requires '${other}', which is no objective's id`);
                    }
                    else {
                        required.push(other);
                    }
                });
                requires.set(id, required);
            }
        }
        if (definition.reward !== undefined) {
            const { reward } = definition;
            if (!isObject(reward)) {
                problems.push(`${the}: its reward is not a description`);
            }
            else {
                const others = Object.keys(reward).filter((key) => key !== 'gold');
                if (others.length > 0) {
                    problems.push(`${the}: its reward has ${listed(others)}, and the only reward there is so far is \`gold\``);
                }
                if ('gold' in reward
                    ? !Number.isInteger(reward.gold) || reward.gold <= 0
                    : others.length === 0) {
                    problems.push(`${the}: its reward needs \`gold\`, a whole number above nought`);
                }
            }
        }
        if (definition.failureEndsGame !== undefined) {
            const { failureEndsGame } = definition;
            if (!isObject(failureEndsGame) ||
                typeof failureEndsGame.reason !== 'string' ||
                !REASON.test(failureEndsGame.reason)) {
                problems.push(`${the}: its \`failureEndsGame\` needs a \`reason\` of lower-case words joined by hyphens`);
            }
            else if (Object.keys(failureEndsGame).length > 1) {
                problems.push(`${the}: its \`failureEndsGame\` has only a \`reason\`: nobody wins by failing`);
            }
            if (definition.failsWhen === undefined) {
                problems.push(`${the} has a \`failureEndsGame\` and no \`failsWhen\`, so it could never fail`);
            }
        }
        if (definition.endsGame !== undefined) {
            const { endsGame } = definition;
            if (!isObject(endsGame) ||
                typeof endsGame.reason !== 'string' ||
                !REASON.test(endsGame.reason)) {
                problems.push(`${the}: its \`endsGame\` needs a \`reason\` of lower-case words joined by hyphens`);
            }
            else {
                const others = Object.keys(endsGame).filter((key) => !['reason', 'winner'].includes(key));
                if (others.length > 0) {
                    problems.push(`${the}: its \`endsGame\` has ${listed(others)}, and an ending has only \`reason\` and \`winner\``);
                }
                if (endsGame.winner !== undefined &&
                    typeof endsGame.winner !== 'boolean') {
                    problems.push(`${the}: its \`endsGame\` has a \`winner\` that is neither \`true\` nor \`false\``);
                }
            }
        }
    });
    // Each circle once, whichever of its objectives it is found from.
    const told = new Set(), clear = new Set();
    [...requires.keys()].forEach((id) => {
        const circle = circleFrom(id, requires, clear);
        if (circle === null) {
            return;
        }
        const key = [...new Set(circle)].sort().join('\n');
        if (told.has(key)) {
            return;
        }
        told.add(key);
        const [first, ...rest] = circle;
        problems.push(`the objective '${first}' requires ${rest
            .map((other) => `'${other}'`)
            .join(', which requires ')}: a circle, so none of them could ever be active`);
    });
    return problems;
};
exports.checkDefinitions = checkDefinitions;
/** Throws an `ObjectiveError` with everything `checkDefinitions` finds wrong, if anything is. */
function assertDefinitions(definitions, types = conditions_1.default, known = []) {
    const problems = (0, exports.checkDefinitions)(definitions, types, known);
    if (problems.length > 0) {
        throw new ObjectiveError(problems);
    }
}
exports.assertDefinitions = assertDefinitions;
exports.default = exports.checkDefinitions;
//# sourceMappingURL=checks.js.map