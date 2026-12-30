import { ObjectiveProgress, ObjectiveStatus } from './ObjectiveDefinition';
import { DataObject } from '@civ-clone/core-data-object/DataObject';
import { EntityRegistry } from '@civ-clone/core-registry/EntityRegistry';
import Player from '@civ-clone/core-player/Player';
import { defineExtension } from '@civ-clone/core-game/Extension';

/**
 * How one player stands with one objective: all a save holds of it. The objective is named by its definition's id
 *  (`objective()`: `id()` is the record's own, as every entity's is), never held, so a plugin can change what it asks
 *  for between versions and a save made before still loads.
 *
 * It only records. `assignObjectives` makes one and `evaluateObjectives` moves it on.
 */
export class PlayerObjective extends DataObject {
  private _completedTurn: number | null = null;
  private _count: number = 0;
  private _current: number = 0;
  private _endingOwed: boolean = false;
  private _failedTurn: number | null = null;
  private _objective: string;
  private _player: Player;
  private _rewardOwed: boolean = false;
  private _status: ObjectiveStatus = 'locked';
  private _target: number = 0;

  constructor(player: Player, objective: string) {
    super();

    this._player = player;
    this._objective = objective;

    this.addKey(
      'completedTurn',
      'failedTurn',
      'objective',
      'player',
      'progress',
      'status'
    );
  }

  /** Adds `by` to its count (`count()`). */
  addCount(by: number): void {
    this._count = this.count() + by;
  }

  /**
   * What a plugin has counted towards it with `advanceObjective`: battles won, say. A `counted` condition reads it.
   *  Nought until something is counted.
   */
  count(): number {
    return this._count ?? 0;
  }

  /** Becomes `active`, from `locked`: what it requires is complete. */
  activate(): void {
    if (this._status === 'locked') {
      this._status = 'active';
    }
  }

  /** Becomes `complete`, in `turn`, from `active`. Returns whether it did: `false` for one already over. */
  complete(turn: number): boolean {
    if (this._status !== 'active') {
      return false;
    }

    this._status = 'complete';
    this._completedTurn = turn;

    return true;
  }

  /** The turn it was completed in, or `null`. */
  completedTurn(): number | null {
    return this._completedTurn ?? null;
  }

  /**
   * Whether the game it ends is still to be ended: so from its completion, or its failure, until its rules are done, which matters
   *  only to a save made in between. The game is ended at that save's next check.
   */
  endingOwed(): boolean {
    return this._endingOwed ?? false;
  }

  /** Becomes `failed`, in `turn`, from `active`. Returns whether it did: `false` for one already over. */
  fail(turn: number): boolean {
    if (this._status !== 'active') {
      return false;
    }

    this._status = 'failed';
    this._failedTurn = turn;

    return true;
  }

  /** The turn it failed in, or `null`. */
  failedTurn(): number | null {
    return this._failedTurn ?? null;
  }

  /** The id of the definition it is the player's record of. */
  objective(): string {
    return this._objective;
  }

  player(): Player {
    return this._player;
  }

  /** How far along it was when last checked: nought of nought before its first check. */
  progress(): ObjectiveProgress {
    return { current: this._current ?? 0, target: this._target ?? 0 };
  }

  /** Notes whether the game it ends is still to be ended. */
  setEndingOwed(owed: boolean): void {
    this._endingOwed = owed;
  }

  /** Notes how far along it is, as it is checked. */
  setProgress({ current, target }: ObjectiveProgress): void {
    this._current = current;
    this._target = target;
  }

  /**
   * Whether its reward is still to be given: its player had nowhere to put it when it was completed. It is given at a
   *  later check, once they have.
   */
  rewardOwed(): boolean {
    return this._rewardOwed ?? false;
  }

  /** Notes whether its reward is still to be given. */
  setRewardOwed(owed: boolean): void {
    this._rewardOwed = owed;
  }

  status(): ObjectiveStatus {
    return this._status ?? 'locked';
  }
}

export class PlayerObjectiveRegistry extends EntityRegistry<PlayerObjective> {
  private _byPlayer = this.index(
    (playerObjective: PlayerObjective): Player => playerObjective.player()
  );

  constructor() {
    super(PlayerObjective);
  }

  /** The player's records, in the order they were assigned. */
  getByPlayer(player: Player): PlayerObjective[] {
    return this._byPlayer.get(player);
  }

  /** The player's record of the objective `objective`, or `null`. */
  getByPlayerAndObjective(
    player: Player,
    objective: string
  ): PlayerObjective | null {
    return (
      this.getByPlayer(player).find(
        (playerObjective: PlayerObjective): boolean =>
          playerObjective.objective() === objective
      ) ?? null
    );
  }
}

/** Every player's records, one game's own, saved with the game. */
export const playerObjectives = defineExtension(
  'core-objective:player-objectives',
  {
    create: () => new PlayerObjectiveRegistry(),
    disposition: 'state',
  }
);

export default PlayerObjective;
