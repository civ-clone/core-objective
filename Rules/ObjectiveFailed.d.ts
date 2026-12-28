import { ObjectiveDefinition } from '../ObjectiveDefinition';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerObjective from '../PlayerObjective';
import Rule from '@civ-clone/core-rule/Rule';
/**
 * A player has failed an objective (its `failsWhen` was met while it was active): processed once for each, after its
 *  record says `failed`. For notices, and for a storyline to act on.
 *
 * `game` is the game it happened in: use it, and not a game the rule was made with, as a game made to load into
 *  shares its rules with the game it was made from.
 */
export declare class ObjectiveFailed extends Rule<
  [
    playerObjective: PlayerObjective,
    definition: ObjectiveDefinition,
    player: Player,
    game: Game
  ],
  void
> {}
export default ObjectiveFailed;
