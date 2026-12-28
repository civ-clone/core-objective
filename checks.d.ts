import { ObjectiveConditionType } from './conditions';
import { ObjectiveDefinition } from './ObjectiveDefinition';
/** What is wrong with some objectives, every problem found and not only the first: `problems` has one line for each. */
export declare class ObjectiveError extends Error {
  readonly problems: string[];
  constructor(problems: string[]);
}
/** What a condition type's name must be. */
export declare const CONDITION_TYPE_NAME: RegExp;
/**
 * What is wrong with `condition`, said of `what` ("its condition"): none for one that can be read. `types` are the
 *  condition types it may be of.
 */
export declare const checkCondition: (
  condition: unknown,
  what: string,
  types?: Iterable<ObjectiveConditionType>
) => string[];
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
export declare const checkDefinitions: (
  definitions: unknown,
  types?: Iterable<ObjectiveConditionType>,
  known?: Iterable<string>
) => string[];
/** Throws an `ObjectiveError` with everything `checkDefinitions` finds wrong, if anything is. */
export declare function assertDefinitions(
  definitions: unknown,
  types?: Iterable<ObjectiveConditionType>,
  known?: Iterable<string>
): asserts definitions is ObjectiveDefinition[];
export default checkDefinitions;
