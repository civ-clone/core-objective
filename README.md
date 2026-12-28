# core-objective

Objectives for [civ-clone](https://github.com/civ-clone): tasks a player is set ("found a city", "uncover 30 tiles",
"discover Writing", "hold the city of Ye", "reach the year 208"), described as data and checked by the engine. A
scenario's storyline is a chain of them, and so is a tutorial.

This package is the part every such plugin shares. It holds no game's own objectives, knows no rule set, and has no
titles or story text: a UI package words each objective by its id. It doesn't depend on
[core-scenario](https://github.com/civ-clone/core-scenario), nor core-scenario on it, so a tutorial on a random map
uses it as a scenario does.

## How it works

- A plugin **defines** objectives as it loads: plain data, each with an id and a condition.
- It **assigns** some of them to a player, which makes a record for each (`PlayerObjective`): `locked` while something
  it requires isn't complete, `active` once it can be worked on, then `complete` or `failed`.
- The engine **checks** a player's active objectives at the start of each of their turns, and once as they are
  assigned. A condition is read from the game as it stands (how many cities the player has now), so nothing is counted
  as it happens.
- When one is **complete**, once ever and in this order: its record says so, with the turn; its reward is given; the
  `ObjectiveCompleted` rules are processed; the game is ended, if the objective ends it. Then whatever it unlocked
  becomes active and is checked in the same pass.
- The **save** holds the records and nothing of the definitions.
- Each player's **client** is sent their own objectives as plain data, enough to draw a list.

Computer players can be assigned objectives, and theirs are checked as anyone's are, but they do nothing about them.

## What a plugin writes

### A storyline

Wei's opening in a Three Kingdoms scenario: defeat Yuan Shao, which here is holding his capital, and only then does
the next step open.

```ts
import {
  ObjectiveDefinition,
  assignObjectives,
  defineObjectives,
  registerObjectives,
} from '@civ-clone/core-objective';
import Effect from '@civ-clone/core-rule/Effect';
import Game from '@civ-clone/core-game/Game';
import { Gold } from '@civ-clone/civ1-treasury/Yields';
import Seated from '@civ-clone/civ1-player/Rules/Seated';
import { Wei } from './Civilizations';

export const WEI: ObjectiveDefinition[] = [
  {
    id: 'three-kingdoms:wei/take-ye',
    condition: { type: 'city-held', name: 'Ye' },
    reward: { gold: 150 },
  },
  {
    id: 'three-kingdoms:wei/cross-the-river',
    condition: { type: 'city-held', name: 'Jianye' },
    // Locked until Ye is held.
    requires: ['three-kingdoms:wei/take-ye'],
    // The fleet burns at the Red Cliffs.
    failsWhen: { type: 'year-reached', year: 208 },
  },
  {
    id: 'three-kingdoms:wei/unite-the-realm',
    condition: {
      type: 'all-of',
      conditions: [
        { type: 'city-held', name: 'Chengdu' },
        { type: 'cities-owned', count: 12 },
      ],
    },
    requires: ['three-kingdoms:wei/cross-the-river'],
    endsGame: { reason: 'wei-unites-the-realm' },
  },
];

export const registerStory = (game: Game): void => {
  // Once a game, whichever plugin gets there first: which treasury is gold is the rule set's to say.
  registerObjectives(game, { gold: Gold });
  // As the plugin loads, on a new game and on a load alike. A bad definition throws here.
  defineObjectives(game, ...WEI);

  // Once everyone is seated, in a new game. A loaded game has its records already, from the save.
  game.rules.register(
    new Seated(
      'three-kingdoms:players/seated/objectives',
      new Effect((world, players) =>
        players
          .filter((player) => player.civilization() instanceof Wei)
          .forEach((player) => assignObjectives(player, game))
      )
    )
  );
};
```

`assignObjectives(player, game)` sets the player every objective defined in the game. Give it ids to set only some:
`assignObjectives(player, game, ['three-kingdoms:wei/unite-the-realm'])` sets that one and everything it requires,
however indirectly. An objective the player already has is left as it is, so it is safe to call again.

A step is `locked` until every objective in its `requires` is complete. If one of them fails, it stays locked: give
the story another way on with an `ObjectiveFailed` rule that assigns something else.

### A tutorial

The same thing on any map, with nothing at the end of it:

```ts
export const TUTORIAL: ObjectiveDefinition[] = [
  { id: 'tutorial/found-a-city', condition: { type: 'cities-owned', count: 1 } },
  {
    id: 'tutorial/explore',
    condition: { type: 'tiles-seen', count: 30 },
    requires: ['tutorial/found-a-city'],
  },
  {
    id: 'tutorial/build-a-defender',
    condition: { type: 'units-owned', unit: 'Warriors' },
    requires: ['tutorial/found-a-city'],
  },
  {
    id: 'tutorial/discover-writing',
    condition: { type: 'advance-known', advance: 'Writing' },
    requires: ['tutorial/explore', 'tutorial/build-a-defender'],
    reward: { gold: 50 },
  },
  {
    id: 'tutorial/meet-someone',
    condition: { type: 'players-met', count: 1 },
    requires: ['tutorial/discover-writing'],
  },
];
```

### A definition

| Key | What it is |
| - | - |
| `id` | Unique in the game, and what a save names the objective by, so it can't change once a save has it. Lower-case words and digits joined by `-`, `.`, `:` or `/` |
| `condition` | What completes it: `{ type, …parameters }`, plain data |
| `requires` | Ids of the objectives that must be complete first |
| `reward` | What completing it gives, once: `{ gold }`, a whole number above nought. Gold is the only reward so far |
| `endsGame` | `{ reason }`: completing it ends the game for everyone, as core-turn-based-game's `endGame` does, for that reason (`GameResult#reason`, lower-case words joined by hyphens), which a host words as it does any other reason. The player who completed it is the winner, unless `winner: false`, when nobody is. A game that has already ended stays as it ended |
| `failsWhen` | A condition that fails it while it is active. If this and `condition` are met at the same check, it is complete |

Anything else on a definition is refused, so a slip (`require`) isn't passed over. `defineObjectives` keeps a copy,
so changing a definition afterwards changes nothing.

### Conditions

| `type` | Parameters | Met when the player… |
| - | - | - |
| `cities-owned` | `count` | has that many cities |
| `city-held` | `name`, or `at: { x, y }` | has the city of that name (whatever its case), or the city on that tile |
| `tiles-seen` | `count` | has seen that many tiles |
| `advance-known` | `advance` | has discovered it |
| `players-met` | `count`, or `civilization` | has met that many other players, or the player of that civilization |
| `year-reached` | `year` | is in that year, or a later one |
| `gold-held` | `count` | has that much gold |
| `units-owned` | `unit`, `count` (1 without) | has that many units of that class, or of a class that extends it |
| `all-of` | `conditions` | meets every one of them. Its progress is how many are met |
| `any-of` | `conditions` | meets one of them |

An advance, a unit and a civilization are named by class name: the class's own (`Writing`), or the name a save has for
it where that differs. Nothing checks that the name is in the game, as that depends on what else is loaded: a name
nothing has is never met.

A player has met another once there is anything between them in the game's `interactions`: a contact, a treaty, a talk.

Gold is the player's treasury of the yield `registerObjectives` was given as `gold`. Without that it is their only
treasury, and a player with several has none that this package can find, which it warns of. A reward of gold for a
player with no treasury yet is owed (`PlayerObjective#rewardOwed`), and given at a later check once they have one.

Every condition answers with how far along it is, `{ current, target }`, and is met when `current` reaches `target`.
That is what a client shows as progress.

### A condition type of your own

```ts
import { registerConditionType } from '@civ-clone/core-objective';

registerConditionType(game, {
  name: 'turns-played',
  parameters: ['count'],
  check: ({ count }) =>
    Number.isInteger(count) ? [] : ['needs `count`, a whole number'],
  evaluate: ({ count }, { game }) => ({
    current: game.turn.value(),
    target: count as number,
  }),
});
```

Register it before the definitions that use it. With `parameters`, a condition with any other key is refused, as the
built-in types' are. `evaluate` reads the game and changes nothing. It may be called before
the player has a world, research or a treasury, so read anything missing as nought. One that throws is read as not met,
and warned of once. `context.evaluate(condition)` reads another condition, for a type made of others, and
`context.treasury()` is the player's gold.

### Reacting to one

```ts
import { ObjectiveCompleted, ObjectiveFailed } from '@civ-clone/core-objective';

game.rules.register(
  new ObjectiveCompleted(
    new Effect((playerObjective, definition) => {
      // playerObjective.player(), definition.id
    })
  )
);
```

Each is processed once for each objective a player completes or fails. A rule may assign more objectives: they are
checked as soon as every rule for this one is done.

### Checking definitions in a plugin's tests

`checkDefinitions(definitions)` gives what is wrong with them in plain language, every problem and not only the first,
with no game needed:

```
the objective 'wei/take-ye': its condition is of the type 'city-taken', which nothing loaded here has registered (there are: advance-known, all-of, …)
the objective 'wei/unite' requires 'wei/cross-the-rivr', which is no objective's id
the objective 'a' requires 'b', which requires 'a': a circle, so none of them could ever be active
the id 'wei/take-ye' is used by 2 objectives
```

`defineObjectives` refuses a list with any problem, with an `ObjectiveError` whose `problems` are those lines, and
defines none of it.

## The save

Records are kept in a registry of the game's own, the extension `core-objective:player-objectives`, which
[core-save-game](https://github.com/civ-clone/core-save-game) saves and loads with the rest. One record:

```json
{
  "id": "PlayerObjective-2",
  "type": "PlayerObjective",
  "state": {
    "_objective": "three-kingdoms:wei/cross-the-river",
    "_player": { "$ref": "Player-1" },
    "_status": "active",
    "_current": 0,
    "_target": 1,
    "_completedTurn": null,
    "_failedTurn": null,
    "_rewardOwed": false,
    "_endingOwed": false
  }
}
```

Nothing of a definition is saved, so a plugin can change what an objective asks for, or gives, between versions, and
a save made before follows the new definition from its next check. What is already complete or failed stays so, and
gains nothing from a reward or an ending its definition was given since.

- A save made part way through a chain loads exactly as it was.
- A save made in the turn an objective was completed in doesn't complete it again: its record says `complete` before
  the reward or any rule.
- A save made between an objective's completion and the end of the game it brings (from inside an
  `ObjectiveCompleted` rule, say) ends the game at its next check. So does a game where such a rule threw: the game is
  ended all the same.
- A record whose id nothing loaded defines any more is kept, not checked and not sent, with one warning. The next save
  still has it.
- A save made before the game had objectives loads with none.
- A save with records needs this package loaded to load at all, as any save with an extension's state does.

A host loads a save into a game its plugins have just loaded into, as web-renderer does. A game made with
core-save-game's `gameForLoad(game)` shares the first game's rules: call `registerObjectives(loaded)` before
hydrating, and the rule and the `objectives` key they share read it for its own players, with the first game's
definitions and condition types.

Definitions, condition types and records are each game's own (`game.extension`, `game.classes`, `game.additionalData`
and `game.rules`). Importing the package registers nothing, and a second game in the same process starts with none of
the first's.

## What a UI package receives

Each player's data has an `objectives` key (an `AdditionalData` on `Player`, registered with `game.additionalData`):
their objectives in the order they were assigned.

```ts
type PlayerObjectiveData = {
  id: string; // what to word it by
  status: 'locked' | 'active' | 'complete' | 'failed';
  progress: { current: number; target: number }; // as last checked; 0 of 0 while locked
  requires: string[];
  reward: { gold?: number } | null;
  endsGame: string | null; // the reason the game ends for
  completedTurn: number | null;
  failedTurn: number | null;
};
```

It is read from the records and never works anything out, so it is cheap however often a host asks. A player's data
holds their own objectives and nobody else's. Who is sent a player's data in full is the host's to say: web-renderer
sends other players as stand-ins with none of it, and sends a player a key of their own again when it changes if a UI
package names it (`playerKeys: ['objectives']`).

Locked objectives are sent too, so a page can show what is to come or hide it.

## What's in it

| Export | What it is |
| - | - |
| `ObjectiveDefinition`, `ObjectiveCondition`, `ObjectiveReward`, `ObjectiveEnding`, `ObjectiveProgress`, `ObjectiveStatus`, `OBJECTIVE_STATUSES` | The description, as plain data, and the four statuses |
| `registerObjectives(game, options?)`, `ObjectiveOptions` | Objectives in a game, once: the record's class, the players' `objectives` data, and the rule that checks at the start of a player's turn. `options`: `gold` (the treasury's yield), `prefix` (of the rule's id), `turnStart` (its priority: `Low` without, after a rule set's own) |
| `objectiveRuleIds(prefix?)` | That rule's id, to switch it off or replace it: `core-objective:player/turn-start/objectives` |
| `defineObjectives(game, ...definitions)` | Defines objectives in a game, checked first |
| `objectiveDefinitions(game)`, `objectiveDefinition(game, id)` | What is defined |
| `assignObjectives(player, game, ids?)` | Sets a player objectives, with what they require, and checks them |
| `evaluateObjectives(player, game)` | Checks a player's objectives now |
| `evaluateCondition(condition, player, game)` | How far along a condition is for a player. Never throws |
| `registerConditionType(game, ...types)`, `conditionTypes(game)`, `CONDITION_TYPES` | A game's condition types, and the built-in ones |
| `ObjectiveConditionType`, `ConditionContext`, `ConditionCheck` | What a condition type is, and what it is given |
| `PlayerObjective`, `PlayerObjectiveRegistry`, `playerObjectives` | A player's record of an objective, the registry of them, and the extension a game keeps it as: `game.extension(playerObjectives)` |
| `ObjectiveCompleted`, `ObjectiveFailed` | The rules processed as an objective is completed or failed |
| `playerObjectivesOf(player, game)`, `PlayerObjectiveData`, `getAdditionalData(game)` | What a client is sent, and the `AdditionalData` that sends it |
| `checkDefinitions(definitions, types?, known?)`, `assertDefinitions(…)`, `checkCondition(condition, what, types?)`, `ObjectiveError` | What is wrong with some definitions, with no game needed |
| `goldTreasuryOf(player, game)`, `isA(value, name)` | The treasury gold is read from and paid into, and whether something's class goes by a name: for condition types |

## Development

```sh
pnpm install --ignore-scripts
npm run build
npm test
```

The compiled `.js`, `.d.ts` and `.js.map` are committed, and CI fails when they are stale.
