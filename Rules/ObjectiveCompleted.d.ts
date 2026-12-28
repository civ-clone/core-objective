import { ObjectiveDefinition } from '../ObjectiveDefinition';
import PlayerObjective from '../PlayerObjective';
import Rule from '@civ-clone/core-rule/Rule';
/**
 * A player has completed an objective: processed once for each, after its record says `complete` and its reward is
 *  given, and before anything it unlocks becomes active or the game ends for it. For notices, and for a storyline to
 *  act on (assigning what comes next, say).
 */
export declare class ObjectiveCompleted extends Rule<
  [playerObjective: PlayerObjective, definition: ObjectiveDefinition],
  void
> {}
export default ObjectiveCompleted;
