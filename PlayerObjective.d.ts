import { ObjectiveProgress, ObjectiveStatus } from './ObjectiveDefinition';
import { DataObject } from '@civ-clone/core-data-object/DataObject';
import { EntityRegistry } from '@civ-clone/core-registry/EntityRegistry';
import Player from '@civ-clone/core-player/Player';
/**
 * How one player stands with one objective: all a save holds of it. The objective is named by its definition's id
 *  (`objective()`: `id()` is the record's own, as every entity's is), never held, so a plugin can change what it asks
 *  for between versions and a save made before still loads.
 *
 * It only records. `assignObjectives` makes one and `evaluateObjectives` moves it on.
 */
export declare class PlayerObjective extends DataObject {
  private _completedTurn;
  private _count;
  private _current;
  private _endingOwed;
  private _failedTurn;
  private _objective;
  private _player;
  private _rewardOwed;
  private _status;
  private _target;
  constructor(player: Player, objective: string);
  /** Adds `by` to its count (`count()`). */
  addCount(by: number): void;
  /**
   * What a plugin has counted towards it with `advanceObjective`: battles won, say. A `counted` condition reads it.
   *  Nought until something is counted.
   */
  count(): number;
  /** Becomes `active`, from `locked`: what it requires is complete. */
  activate(): void;
  /** Becomes `complete`, in `turn`, from `active`. Returns whether it did: `false` for one already over. */
  complete(turn: number): boolean;
  /** The turn it was completed in, or `null`. */
  completedTurn(): number | null;
  /**
   * Whether the game it ends is still to be ended: so from its completion, or its failure, until its rules are done, which matters
   *  only to a save made in between. The game is ended at that save's next check.
   */
  endingOwed(): boolean;
  /** Becomes `failed`, in `turn`, from `active`. Returns whether it did: `false` for one already over. */
  fail(turn: number): boolean;
  /** The turn it failed in, or `null`. */
  failedTurn(): number | null;
  /** The id of the definition it is the player's record of. */
  objective(): string;
  player(): Player;
  /** How far along it was when last checked: nought of nought before its first check. */
  progress(): ObjectiveProgress;
  /** Notes whether the game it ends is still to be ended. */
  setEndingOwed(owed: boolean): void;
  /** Notes how far along it is, as it is checked. */
  setProgress({ current, target }: ObjectiveProgress): void;
  /**
   * Whether its reward is still to be given: its player had nowhere to put it when it was completed. It is given at a
   *  later check, once they have.
   */
  rewardOwed(): boolean;
  /** Notes whether its reward is still to be given. */
  setRewardOwed(owed: boolean): void;
  status(): ObjectiveStatus;
}
export declare class PlayerObjectiveRegistry extends EntityRegistry<PlayerObjective> {
  private _byPlayer;
  constructor();
  /** The player's records, in the order they were assigned. */
  getByPlayer(player: Player): PlayerObjective[];
  /** The player's record of the objective `objective`, or `null`. */
  getByPlayerAndObjective(
    player: Player,
    objective: string
  ): PlayerObjective | null;
}
/** Every player's records, one game's own, saved with the game. */
export declare const playerObjectives: import('@civ-clone/core-game/Extension').Extension<PlayerObjectiveRegistry>;
export default PlayerObjective;
