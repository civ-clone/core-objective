import { ObjectiveDefinition } from '../ObjectiveDefinition';
import PlayerObjective from '../PlayerObjective';
import Rule from '@civ-clone/core-rule/Rule';
/**
 * A player has failed an objective (its `failsWhen` was met while it was active): processed once for each, after its
 *  record says `failed`. For notices, and for a storyline to act on.
 */
export declare class ObjectiveFailed extends Rule<
  [playerObjective: PlayerObjective, definition: ObjectiveDefinition],
  void
> {}
export default ObjectiveFailed;
