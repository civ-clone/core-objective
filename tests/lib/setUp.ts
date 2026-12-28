import { ObjectiveDefinition } from '../../ObjectiveDefinition';
import {
  ObjectiveOptions,
  assignObjectives,
  objectiveDefinitions,
  registerConditionType,
  registerObjectives,
} from '../../objectives';
import { ObjectiveConditionType } from '../../conditions';
import Advance from '@civ-clone/core-science/Advance';
import City from '@civ-clone/core-city/City';
import CityCreated from '@civ-clone/core-city/Rules/Created';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Effect from '@civ-clone/core-rule/Effect';
import Game from '@civ-clone/core-game/Game';
import Generator from '@civ-clone/core-world-generator/Generator';
import Interaction from '@civ-clone/core-diplomacy/Interaction';
import { Land } from '@civ-clone/core-terrain/Types';
import ObjectiveCompleted from '../../Rules/ObjectiveCompleted';
import ObjectiveFailed from '../../Rules/ObjectiveFailed';
import Player from '@civ-clone/core-player/Player';
import PlayerObjective from '../../PlayerObjective';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Terrain from '@civ-clone/core-terrain/Terrain';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import Unit from '@civ-clone/core-unit/Unit';
import UnitCreated from '@civ-clone/core-unit/Rules/Created';
import World from '@civ-clone/core-world/World';
import Year from '@civ-clone/core-game-year/Rules/Year';
import Yield from '@civ-clone/core-yield/Yield';
import { hydrate } from '@civ-clone/core-save-game/hydrate';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { save } from '@civ-clone/core-save-game/save';

export class Meadow extends Land {}

export class Wei extends Civilization {}
export class Shu extends Civilization {}
export class Wu extends Civilization {}

export class Spearman extends Unit {}
export class Guard extends Spearman {}
export class Junk extends Unit {}

export class Writing extends Advance {}
export class Bronze extends Advance {}

// Saved under another name than its class's, as a rule set's gold is.
export class Coin extends Yield {
  static readonly type: string = 'CoinYield';
}
export class Grain extends Yield {}

class Meadows extends Generator {
  async generate(): Promise<Terrain[]> {
    return Array.from(
      { length: this.height() * this.width() },
      (): Terrain => new Meadow()
    );
  }
}

const TEST_CLASSES = [
  Meadow,
  Wei,
  Shu,
  Wu,
  Spearman,
  Guard,
  Junk,
  Writing,
  Bronze,
  Coin,
  Grain,
];

/** The first year, and how many pass each turn: turn 1 is 200. */
export const FIRST_YEAR = 200;
export const YEARS_PER_TURN = 2;

/** What a plugin does to a game as it loads, on a new game and on a load alike. */
export type Install = (game: Game) => void;

/**
 * A game as it is before anything is in it: the least a rule set does (a city and a unit are put in the game's
 *  registries as they are made, and a calendar), objectives registered with `options`, and what `install` adds. A
 *  save can be made of it and loaded into it.
 */
export const newGame = (
  install: Install = (): void => {},
  options: ObjectiveOptions | null = {}
): Game => {
  const game = new Game();

  game.rules.register(
    new UnitCreated(
      new Effect((unit: Unit): void => game.units.register(unit))
    ),
    new CityCreated(
      new Effect((city: City): void => game.cities.register(city))
    ),
    new Year(
      new Effect(
        (turn: number): number =>
          FIRST_YEAR + Math.max(0, turn - 1) * YEARS_PER_TURN
      )
    )
  );

  if (options !== null) {
    registerObjectives(game, options);
  }

  registerConditionType(game, CITY_AT);

  install(game);

  game.engine.registerPlugins({ '@civ-clone/core-objective': 'test' });
  registerClasses(game);
  game.classes.register(...(TEST_CLASSES as any[]));

  return game;
};

/** A player of `CivilizationType`, with a world of their own, research and a treasury of `Coin`. */
export const seat = (
  game: Game,
  world: World,
  CivilizationType: typeof Civilization
): Player => {
  const player = new Player(game.rules);

  player.setCivilization(new CivilizationType(game.attributes, game.cityNames));

  game.players.register(player);
  game.playerWorlds.register(new PlayerWorld(player, world, game.rules));
  game.playerResearch.register(
    new PlayerResearch(player, game.advances, game.rules)
  );
  game.playerTreasuries.register(
    new PlayerTreasury(player, Coin, game.cityBuilds, game.rules)
  );

  return player;
};

/** What happened to objectives in a game, in order: `completed:<id>` and `failed:<id>`, each with its player. */
export type Told = { what: string; player: Player }[];

/** Notes every objective completed or failed in `game` from now on. */
export const listen = (game: Game): Told => {
  const told: Told = [];

  game.rules.register(
    new ObjectiveCompleted(
      new Effect((playerObjective: PlayerObjective): void => {
        told.push({
          what: `completed:${playerObjective.objective()}`,
          player: playerObjective.player(),
        });
      })
    ),
    new ObjectiveFailed(
      new Effect((playerObjective: PlayerObjective): void => {
        told.push({
          what: `failed:${playerObjective.objective()}`,
          player: playerObjective.player(),
        });
      })
    )
  );

  return told;
};

/** What a game in play gives its tests to change it with. */
export const handles = (game: Game) => {
  const [wei, shu, wu] = game.players.entries();

  return {
    game,
    wei,
    shu,
    wu,
    told: listen(game),
    /** The next turn, with the start of `player`'s (everyone's, without). */
    turn: (...players: Player[]): void => {
      game.turn.increment();
      (players.length > 0 ? players : game.players.entries()).forEach(
        (player: Player) => game.rules.process(TurnStart, player)
      );
    },
    gold: (player: Player): PlayerTreasury =>
      game.playerTreasuries.getByPlayerAndType(player, Coin),
    learn: (player: Player, AdvanceType: typeof Advance): void =>
      game.playerResearch.getByPlayer(player).addAdvance(AdvanceType),
    meet: (player: Player, other: Player): void =>
      game.interactions.register(
        new Interaction(player, other, game.rules, game.turn)
      ),
  };
};

/**
 * A condition type of the tests' own, met while the player has a city on the tile `at`, whichever city it is: for
 *  the many tests that only want something in the game's state to change.
 */
export const CITY_AT: ObjectiveConditionType = {
  name: 'test:city-at',
  parameters: ['at'],
  evaluate: ({ at }, { game, player }) => {
    const { x, y } = at as { x: number; y: number },
      held = game.cities
        .getByPlayer(player)
        .some(
          (city: City): boolean =>
            city.tile().x() === x && city.tile().y() === y
        );

    return { current: held ? 1 : 0, target: 1 };
  },
};

/**
 * A game of three players (Wei, Shu and Wu) on an 8 by 8 world of meadows, with objectives registered and `install`
 *  applied, as `newGame`.
 */
export const setUp = async (
  install: Install = (): void => {},
  options: ObjectiveOptions | null = {}
) => {
  const game = newGame(install, options),
    world = await new World(
      new Meadows(8, 8),
      game.rules,
      game.landMasses
    ).build();

  [Wei, Shu, Wu].forEach((CivilizationType) =>
    seat(game, world, CivilizationType)
  );

  return {
    ...handles(game),
    world,
    city: (player: Player, x: number, y: number, name: string): City =>
      new City(player, world.get(x, y), name, game.rules, game.workedTiles),
    unit: (player: Player, UnitType: typeof Unit, x = 0, y = 0): Unit =>
      new UnitType(null, player, world.get(x, y), game.rules),
    see: (player: Player, count: number): void =>
      game.playerWorlds
        .getByPlayer(player)
        .register(...world.entries().slice(0, count)),
  };
};

/**
 * `game` saved, and the save loaded into a new game that `install` was applied to, as a host loads one into an engine
 *  whose plugins have just loaded. Returns the loaded game's handles, and the file.
 */
export const reload = (
  game: Game,
  install: Install = (): void => {},
  options: ObjectiveOptions | null = {}
) => {
  const file = save(game, { name: 'test', createdAt: 0 }),
    loaded = newGame(install, options);

  hydrate(JSON.parse(JSON.stringify(file)), loaded);

  return { ...handles(loaded), file };
};

/** Sets `player` every objective defined in `game`: what a test with one story wants, and no plugin should. */
export const assignAll = (player: Player, game: Game): PlayerObjective[] =>
  assignObjectives(
    player,
    game,
    objectiveDefinitions(game).map(({ id }) => id)
  );

/** What `console.warn` was given while `during` ran. */
export const warnings = (during: () => void): string[] => {
  const original = console.warn,
    warned: string[] = [];

  console.warn = (...args: unknown[]): void => {
    warned.push(args.map(String).join(' '));
  };

  try {
    during();
  } finally {
    console.warn = original;
  }

  return warned;
};

/** A storyline, of the group `story`: take Ye (the city at 1, 1), then hold three cities, then discover Writing, which ends the game. */
export const STORY: ObjectiveDefinition[] = [
  {
    id: 'story/take-ye',
    group: 'story',
    condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
    reward: { gold: 100 },
  },
  {
    id: 'story/three-cities',
    group: 'story',
    condition: { type: 'cities-owned', count: 3 },
    requires: ['story/take-ye'],
    reward: { gold: 50 },
  },
  {
    id: 'story/writing',
    group: 'story',
    condition: { type: 'advance-known', advance: 'Writing' },
    requires: ['story/three-cities'],
    endsGame: { reason: 'story-told' },
  },
];

export default setUp;
