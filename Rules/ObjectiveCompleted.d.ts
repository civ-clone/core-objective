import { ObjectiveDefinition } from '../ObjectiveDefinition';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerObjective from '../PlayerObjective';
import Rule from '@civ-clone/core-rule/Rule';
/**
 * A player has completed an objective: processed once for each, after its record says `complete` and its reward is
 *  given, and before anything it unlocks becomes active or the game ends for it. For notices, and for a storyline to
 *  act on (assigning what comes next, say).
 *
 * `game` is the game it happened in: use it, and not a game the rule was made with, as a game made to load into
 *  shares its rules with the game it was made from.
 */
export declare class ObjectiveCompleted extends Rule<
  [
    playerObjective: PlayerObjective,
    definition: ObjectiveDefinition,
    player: Player,
    game: Game
  ],
  void
> {}
export default ObjectiveCompleted;
