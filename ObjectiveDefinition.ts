/**
 * What has to be true of the game for an objective to be complete: the name of a registered condition type, and that
 *  type's own parameters as plain data (`{ type: 'cities-owned', count: 3 }`). No functions: a condition is read from
 *  the game's state each time it is checked, so nothing has to be counted as it happens, or saved.
 */
export type ObjectiveCondition = {
  type: string;
  [parameter: string]: unknown;
};

/** How far along a condition is: it is met when `current` reaches `target`. */
export type ObjectiveProgress = {
  current: number;
  target: number;
};

/** What completing an objective gives its player. Gold only, so far. */
export type ObjectiveReward = {
  /** A whole number above nought, added to the player's treasury. */
  gold?: number;
};

/** That completing an objective ends the game, for everyone. */
export type ObjectiveEnding = {
  /**
   * Why the game ended (`GameResult#reason`): lower-case words joined by hyphens, which a host words for its players
   *  as it does any other reason.
   */
  reason: string;
  /** Whether the player who completed it is the winner. They are, unless this is `false`: then nobody is. */
  winner?: boolean;
};

/**
 * An objective, as a plugin describes it when it loads. Plain data: a save holds only its `id` and how each player
 *  stands with it, so everything else can change between versions of the plugin. It has no title or story text, as a
 *  UI package words it by its `id`.
 */
export type ObjectiveDefinition = {
  /** Unique among everything a game loads, and what a save names it by, so it can't change once a save has it. */
  id: string;
  /**
   * A name for the objectives that go together, one storyline's or a tutorial's, for `assignObjectives` to set a
   *  player all of them by (`{ group }`).
   */
  group?: string;
  /** What completes it. */
  condition: ObjectiveCondition;
  /**
   * The ids of the objectives that must be complete before this one is `active`: until then it is `locked`, and
   *  isn't checked. This is how a storyline is chained.
   */
  requires?: string[];
  /** What completing it gives, once. */
  reward?: ObjectiveReward;
  /** Completing it ends the game. */
  endsGame?: ObjectiveEnding;
  /**
   * What fails it, checked while it is `active`: once failed it is never checked again. If both this and `condition`
   *  are met at the same check, it is complete.
   */
  failsWhen?: ObjectiveCondition;
  /**
   * Failing it ends the game, for everyone, and its player hasn't won it: nobody is the winner, so there is only a
   *  `reason` to give. It needs a `failsWhen`.
   */
  failureEndsGame?: { reason: string };
};

/**
 * How a player stands with an objective:
 *  - `locked`: something it requires isn't complete yet;
 *  - `active`: being checked;
 *  - `complete` and `failed`: over, and never checked again.
 */
export type ObjectiveStatus = 'locked' | 'active' | 'complete' | 'failed';

export const OBJECTIVE_STATUSES: readonly ObjectiveStatus[] = [
  'locked',
  'active',
  'complete',
  'failed',
];
