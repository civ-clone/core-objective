import {
  advanceObjective,
  assignObjectives,
  defineObjectives,
  evaluateObjectives,
  gameOf,
  objectiveDefinitions,
  playerObjectivesOf,
  registerObjectives,
} from '../objectives';
import Effect from '@civ-clone/core-rule/Effect';
import ObjectiveCompleted from '../Rules/ObjectiveCompleted';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import { gameForLoad } from '@civ-clone/core-save-game/gameForLoad';
import { hydrate } from '@civ-clone/core-save-game/hydrate';
import { save } from '@civ-clone/core-save-game/save';
import setUp, {
  assignAll,
  handles,
  newGame,
  STORY,
  Writing,
  reload,
  warnings,
} from './lib/setUp';
import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/core-game/Game';
import { cityById, cityIdAt } from '../conditions';
import { ObjectiveDefinition } from '../ObjectiveDefinition';
import Player from '@civ-clone/core-player/Player';
import { runInNewContext } from 'vm';
import { setFlagsFromString } from 'v8';
import PlayerObjective, { playerObjectives } from '../PlayerObjective';
import { expect } from 'chai';

// The collector, asked for by name, or `null` where this Node won't hand it over.
const collector = (): (() => void) | null => {
  try {
    setFlagsFromString('--expose-gc');

    const collect = runInNewContext('gc');

    return typeof collect === 'function' ? collect : null;
  } catch {
    return null;
  }
};

const story = (game: Game): void => defineObjectives(game, ...STORY),
  statusesOf = (player: Player, game: Game): string[] =>
    playerObjectivesOf(player, game).map(({ status }) => status),
  // A record as a save has it.
  saved = (file: any, objective: string): any =>
    Object.values(file.entities as { [id: string]: any }).find(
      (entity) =>
        entity.type === 'PlayerObjective' &&
        entity.state._objective === objective
    );

describe('saving', (): void => {
  it('should hold only each record’s objective id, player, status, turns and last progress', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp(story);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    const { file } = reload(game, story);

    expect(file.registries['core-objective:player-objectives']).eql(
      game
        .extension(playerObjectives)
        .entries()
        .map((record) => record.id())
    );
    expect(file.registries['core-objective:player-objectives']).length(3);
    expect(saved(file, 'story/take-ye').state).eql({
      _completedTurn: 1,
      _count: 0,
      _current: 1,
      _endingOwed: false,
      _failedTurn: null,
      _objective: 'story/take-ye',
      _player: { $ref: wei.id() },
      _rewardOwed: false,
      _status: 'complete',
      _target: 1,
    });
    // Nothing of a definition: no condition, reward or ending.
    expect(JSON.stringify(file)).not.match(
      /city-held|cities-owned|story-told|"gold"|"group"|"story"/
    );
  });

  it('should load a save made part way through a chain exactly as it was', async (): Promise<void> => {
    const { city, game, shu, turn, wei } = await setUp(story);

    assignAll(wei, game);
    assignObjectives(shu, game, ['story/take-ye']);
    city(wei, 1, 1, 'Ye');
    city(wei, 3, 3, 'Luoyang');
    turn();

    const loaded = reload(game, story);

    expect(loaded.wei).not.equal(wei);
    expect(playerObjectivesOf(loaded.wei, loaded.game)).eql(
      playerObjectivesOf(wei, game)
    );
    expect(playerObjectivesOf(loaded.shu, loaded.game)).eql(
      playerObjectivesOf(shu, game)
    );
    expect(
      playerObjectivesOf(loaded.wei, loaded.game).map(({ id, status }) => [
        id,
        status,
      ])
    ).eql([
      ['story/take-ye', 'complete'],
      ['story/three-cities', 'active'],
      ['story/writing', 'locked'],
    ]);

    const records = loaded.game.extension(playerObjectives).entries();

    expect(records).length(4);
    expect(records.every((record) => record instanceof PlayerObjective)).true;
    expect(records.map((record) => record.player())).eql([
      loaded.wei,
      loaded.wei,
      loaded.wei,
      loaded.shu,
    ]);

    // A save of the loaded game is the same save.
    expect(JSON.stringify(reload(loaded.game, story).file.entities)).equal(
      JSON.stringify(loaded.file.entities)
    );
  });

  it('should go on with the chain once loaded, as the game it was saved from would', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp(story);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    city(wei, 3, 3, 'Luoyang');
    city(wei, 5, 5, 'Xuchang');
    turn();

    const loaded = reload(game, story);

    loaded.learn(loaded.wei, Writing);
    loaded.turn();

    expect(loaded.told).eql([
      { what: 'completed:story/writing', player: loaded.wei },
    ]);
    expect(loaded.game.gameResult.get()!.reason()).equal('story-told');
    expect(loaded.game.gameResult.get()!.winner()).equal(loaded.wei);
    // What the first two steps gave was given before the save, and not again.
    expect(loaded.gold(loaded.wei).value()).equal(150);
  });

  it('should complete an objective once across a save made in the turn it was completed in', async (): Promise<void> => {
    const { city, game, gold, told, turn, wei } = await setUp(story);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    expect(told.map(({ what }) => what)).eql(['completed:story/take-ye']);
    expect(gold(wei).value()).equal(100);

    const loaded = reload(game, story);

    // The same turn, checked again as a host might on a load, and then the turns after.
    evaluateObjectives(loaded.wei, loaded.game);
    assignAll(loaded.wei, loaded.game);
    loaded.turn();
    loaded.turn();

    expect(loaded.told).eql([]);
    expect(loaded.gold(loaded.wei).value()).equal(100);
    expect(
      loaded.game
        .extension(playerObjectives)
        .getByPlayerAndObjective(loaded.wei, 'story/take-ye')!
        .completedTurn()
    ).equal(1);
  });

  it('should complete an objective once when the save is made from inside its own rule', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp(story);
    let loaded: ReturnType<typeof reload> | undefined;

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();
    city(wei, 3, 3, 'Luoyang');
    city(wei, 5, 5, 'Xuchang');

    // The earliest a save can see a completion: as its rule is processed, part way through the check.
    game.rules.register(
      new ObjectiveCompleted(
        new Effect((): void => {
          loaded = reload(game, story);
        })
      )
    );
    turn();

    expect(loaded).not.undefined;

    loaded!.turn();

    expect(loaded!.told).eql([]);
    expect(loaded!.gold(loaded!.wei).value()).equal(150);
    expect(
      playerObjectivesOf(loaded!.wei, loaded!.game).map(({ status }) => status)
    ).eql(['complete', 'complete', 'active']);
  });

  it('should end the game in a save made from inside the rule of the objective that ends it', async (): Promise<void> => {
    const ending = (game: Game): void =>
        defineObjectives(game, {
          id: 'the-end',
          condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
          endsGame: { reason: 'ye-taken' },
        }),
      { city, game, turn, wei } = await setUp(ending);
    let loaded: ReturnType<typeof reload> | undefined;

    game.rules.register(
      new ObjectiveCompleted(
        new Effect((): void => {
          loaded = reload(game, ending);
        })
      )
    );
    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    // The save has the record complete and no result yet: the game it came from ended a moment later.
    expect(game.gameResult.get()!.reason()).equal('ye-taken');
    expect(loaded!.game.gameResult.get()).null;

    loaded!.turn();
    loaded!.turn();

    expect(loaded!.game.gameResult.get()!.reason()).equal('ye-taken');
    expect(loaded!.game.gameResult.get()!.winner()).equal(loaded!.wei);
    expect(loaded!.told).eql([]);
  });

  it('should take over a game made with `gameForLoad`, which shares the first game’s rules', async (): Promise<void> => {
    const { city, game, shu, wei } = await setUp(story);

    assignAll(wei, game);
    assignObjectives(shu, game, ['story/take-ye']);

    const ye = city(shu, 1, 1, 'Ye'),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game);

    // Its rule, class and key are the first game's already: this takes them over, with its definitions.
    registerObjectives(loaded);
    hydrate(file, loaded);

    const [loadedWei, loadedShu] = loaded.players.entries();

    expect(loaded.rules.entries()).length(game.rules.entries().length);
    expect(loaded.additionalData.entries()).length(1);
    expect(objectiveDefinitions(loaded).map(({ id }) => id)).eql(
      STORY.map(({ id }) => id)
    );
    expect(playerObjectivesOf(loadedWei, loaded)).eql(
      playerObjectivesOf(wei, game)
    );
    expect(
      loadedWei.toPlainObject(undefined, loaded.additionalData).objects[
        loadedWei.id()
      ].objectives
    ).eql(playerObjectivesOf(loadedWei, loaded));

    loaded.cities
      .entries()
      .find((loadedCity) => loadedCity.id() === ye.id())!
      .capture(loadedWei);
    loaded.turn.increment();
    loaded.rules.process(TurnStart, loadedWei);
    loaded.rules.process(TurnStart, loadedShu);

    expect(
      playerObjectivesOf(loadedWei, loaded).map(({ status }) => status)
    ).eql(['complete', 'active', 'locked']);
    expect(playerObjectivesOf(loadedShu, loaded)[0].status).equal('active');
    // The game it was made from is as it was, and still checked for its own players by the rule they share.
    expect(playerObjectivesOf(wei, game)[0].status).equal('active');

    ye.capture(wei);
    game.turn.increment();
    game.rules.process(TurnStart, wei);

    expect(playerObjectivesOf(wei, game)[0].status).equal('complete');
    expect(
      wei.toPlainObject(undefined, game.additionalData).objects[wei.id()]
        .objectives[0].status
    ).equal('complete');
  });

  it('should not end a game for an objective completed before its definition was given an ending', async (): Promise<void> => {
    const before = (game: Game): void =>
        defineObjectives(game, {
          id: 'take-ye',
          condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
        }),
      after = (game: Game): void =>
        defineObjectives(game, {
          id: 'take-ye',
          condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
          endsGame: { reason: 'ye-taken' },
          reward: { gold: 100 },
        }),
      { city, game, turn, wei } = await setUp(before);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    const loaded = reload(game, after);

    loaded.turn();
    loaded.turn();

    expect(loaded.game.gameResult.get()).null;
    expect(loaded.gold(loaded.wei).value()).equal(0);
  });

  it('should save what was counted towards an objective, and go on counting once loaded', async (): Promise<void> => {
    const battles = (game: Game): void =>
        defineObjectives(game, {
          id: 'win-three-battles',
          condition: { type: 'counted', count: 3 },
        }),
      { game, wei } = await setUp(battles);

    assignAll(wei, game);
    advanceObjective(wei, game, 'win-three-battles', 2);

    const loaded = reload(game, battles);

    expect(saved(loaded.file, 'win-three-battles').state._count).equal(2);
    expect(playerObjectivesOf(loaded.wei, loaded.game)[0].progress).eql({
      current: 2,
      target: 3,
    });

    advanceObjective(loaded.wei, loaded.game, 'win-three-battles');

    expect(loaded.told.map(({ what }) => what)).eql([
      'completed:win-three-battles',
    ]);
  });

  it('should count towards the record of the game a player is in, from a rule two games share', async (): Promise<void> => {
    const install = (game: Game): void => {
        defineObjectives(game, {
          id: 'play-three-turns',
          condition: { type: 'counted', count: 3 },
        });
        // A plugin's rule, made once, with the first game: it names no game, so the player's own is found.
        game.rules.register(
          new TurnStart(
            new Effect((player: Player): void => {
              advanceObjective(player, 'play-three-turns');
            })
          )
        );
      },
      { game, wei } = await setUp(install),
      counted = (player: Player, of: Game): number =>
        of
          .extension(playerObjectives)
          .getByPlayerAndObjective(player, 'play-three-turns')!
          .count();

    assignAll(wei, game);

    const loaded = gameForLoad(game);

    registerObjectives(loaded);
    hydrate(save(game, { name: 'test', createdAt: 0 }), loaded);

    const [loadedWei] = loaded.players.entries();

    expect(gameOf(loadedWei) === loaded).true;
    expect(gameOf(wei) === game).true;

    loaded.rules.process(TurnStart, loadedWei);
    loaded.rules.process(TurnStart, loadedWei);

    expect(counted(loadedWei, loaded)).equal(2);
    expect(counted(wei, game)).equal(0);

    game.rules.process(TurnStart, wei);

    expect(counted(loadedWei, loaded)).equal(2);
    expect(counted(wei, game)).equal(1);
  });

  it('should hand a rule the game an objective was completed in, of two that share their rules', async (): Promise<void> => {
    const install = (game: Game): void => {
        defineObjectives(game, ...STORY, {
          id: 'bonus',
          condition: { type: 'cities-owned', count: 1 },
        });
        // A plugin's rule, made once: it goes by the game it is handed, and not the one it was made with.
        game.rules.register(
          new ObjectiveCompleted(
            new Effect(
              (
                playerObjective: PlayerObjective,
                definition: ObjectiveDefinition,
                happenedIn: Game
              ): void => {
                const player = playerObjective.player();

                seen.push([definition.id, player, happenedIn]);

                if (definition.id === 'story/take-ye') {
                  // With no game given: the player's own is found.
                  assignObjectives(player, ['bonus']);
                }
              }
            )
          )
        );
      },
      seen: [string, Player, Game][] = [],
      { city, game, shu, wei } = await setUp(install);

    assignObjectives(wei, game, { group: 'story' });

    const ye = city(shu, 1, 1, 'Ye'),
      file = save(game, { name: 'test', createdAt: 0 }),
      loaded = gameForLoad(game);

    registerObjectives(loaded);
    // The plugin's own registration again, on the game made to load into: what it already has is passed over.
    defineObjectives(loaded, ...STORY);
    hydrate(file, loaded);

    const [loadedWei] = loaded.players.entries();

    loaded.cities
      .entries()
      .find((loadedCity) => loadedCity.id() === ye.id())!
      .capture(loadedWei);
    loaded.turn.increment();
    loaded.rules.process(TurnStart, loadedWei);

    expect(
      seen.map(([id, player, happenedIn]) => [id, player, happenedIn])
    ).eql([
      ['story/take-ye', loadedWei, loaded],
      ['bonus', loadedWei, loaded],
    ]);
    expect(
      playerObjectivesOf(loadedWei, loaded).map(({ id, status }) => [
        id,
        status,
      ])
    ).eql([
      ['story/take-ye', 'complete'],
      ['story/three-cities', 'active'],
      ['story/writing', 'locked'],
      ['bonus', 'complete'],
    ]);
    // Nothing of it went into the game it was made from.
    expect(playerObjectivesOf(wei, game).map(({ id }) => id)).eql(
      STORY.map(({ id }) => id)
    );
    expect(playerObjectivesOf(wei, game)[0].status).equal('active');
  });

  it('should let go of a game made to load into once nothing else uses it', async function (): Promise<void> {
    const collect = collector();

    if (collect === null) {
      this.skip();
    }

    const { game, wei } = await setUp(story);

    assignAll(wei, game);

    // Made, registered and loaded into where nothing outside can keep hold of it.
    const made = (): WeakRef<Game> => {
        const loaded = gameForLoad(game);

        registerObjectives(loaded);
        hydrate(save(game, { name: 'test', createdAt: 0 }), loaded);

        expect(playerObjectivesOf(loaded.players.entries()[0], loaded)).length(
          3
        );

        return new WeakRef(loaded);
      },
      held = made(),
      // One never registered for objectives: if this isn't let go either, something else holds such a game.
      plain = ((): WeakRef<Game> => new WeakRef(gameForLoad(game)))();

    // Looking at a `WeakRef` keeps what it holds until the job is over, so each look is in a job of its own, with a
    //  collection before it. Both are waited for: one may be let go a collection after the other.
    const gone = async (...refs: WeakRef<Game>[]): Promise<boolean> => {
      for (let tries = 0; tries < 50; tries++) {
        await new Promise((resolve) => setImmediate(resolve));
        collect!();
        await new Promise((resolve) => setImmediate(resolve));

        if (refs.every((ref) => ref.deref() === undefined)) {
          return true;
        }
      }

      return false;
    };

    // Where even a game with no objectives isn't collected, collection can't be forced here, and nothing can be said.
    if (!(await gone(plain))) {
      this.skip();
    }

    expect(await gone(held), 'a game registered for objectives is let go').true;

    // The game it was made from is still checked by the rule they shared.
    game.cities;
    game.turn.increment();
    game.rules.process(TurnStart, wei);

    expect(playerObjectivesOf(wei, game)[0].progress).eql({
      current: 0,
      target: 1,
    });
  });

  it('should keep, and not check, a record whose objective nothing loaded defines, warning once and never throwing', async (): Promise<void> => {
    const { city, game, shu, wei } = await setUp((game: Game): void => {
      story(game);
      defineObjectives(game, {
        id: 'dropped/hold-ye',
        condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
        reward: { gold: 500 },
      });
    });

    assignAll(wei, game);

    const ye = city(shu, 1, 1, 'Ye');

    // The plugin's next version no longer has `dropped/hold-ye`.
    const loaded = reload(game, story);

    // Met in the loaded game, where nothing defines it any more.
    loaded.game.cities
      .entries()
      .find((loadedCity) => loadedCity.id() === ye.id())!
      .capture(loaded.wei);

    const warned = warnings((): void => {
      loaded.turn();
      loaded.turn();
      assignAll(loaded.wei, loaded.game);
    });

    expect(warned).length(1);
    expect(warned[0]).match(
      /the objective 'dropped\/hold-ye' is a player's, and nothing loaded here defines it/
    );

    const record = loaded.game
      .extension(playerObjectives)
      .getByPlayerAndObjective(loaded.wei, 'dropped/hold-ye')!;

    expect(record.status()).equal('active');
    expect(record.progress()).eql({ current: 0, target: 1 });
    // The story's own first step, which asks the same, is completed: the dropped one is passed over.
    expect(loaded.told.map(({ what }) => what)).eql([
      'completed:story/take-ye',
    ]);
    expect(loaded.gold(loaded.wei).value()).equal(100);
    // Not sent, as there is nothing to say of it, and kept by the next save.
    expect(playerObjectivesOf(loaded.wei, loaded.game).map(({ id }) => id)).eql(
      ['story/take-ye', 'story/three-cities', 'story/writing']
    );
    expect(
      saved(reload(loaded.game, story).file, 'dropped/hold-ye').state._status
    ).equal('active');
  });

  it('should load a save made before the game had objectives, with none', async (): Promise<void> => {
    // A game whose plugins never registered objectives: its save has nothing of them.
    const { city, game, turn, wei } = await setUp(undefined, null);

    city(wei, 1, 1, 'Ye');
    turn();

    const loaded = reload(game, story);

    expect(Object.keys(loaded.file.registries)).not.include(
      'core-objective:player-objectives'
    );
    expect(loaded.game.extension(playerObjectives).entries()).eql([]);
    expect(playerObjectivesOf(loaded.wei, loaded.game)).eql([]);

    // And it can be given them from then on.
    loaded.turn();
    assignAll(loaded.wei, loaded.game);

    expect(loaded.told.map(({ what }) => what)).eql([
      'completed:story/take-ye',
    ]);
  });

  it('should give a city the same id once loaded, destroyed ones too, so `city-held` names the same city whatever is founded where it stood', async (): Promise<void> => {
    // As a scenario does, in a new game and again in a loaded one: by where it placed its cities, once they are there.
    const story = (game: Game): void =>
        defineObjectives(
          game,
          {
            id: 'hold-ye',
            condition: {
              type: 'city-held',
              city: cityIdAt(game, { x: 1, y: 1 })!,
            },
          },
          {
            id: 'xu-falls',
            condition: {
              type: 'city-held',
              city: cityIdAt(game, { x: 3, y: 3 })!,
              orDestroyed: true,
            },
            requires: ['hold-ye'],
          },
          {
            id: 'wan-held',
            condition: {
              type: 'city-held',
              city: cityIdAt(game, { x: 5, y: 5 })!,
            },
            requires: ['xu-falls'],
          }
        ),
      { city, game, shu, turn, wei, wu } = await setUp(),
      ye = city(shu, 1, 1, 'Ye'),
      xu = city(shu, 3, 3, 'Xu'),
      wan = city(wu, 5, 5, 'Wan');

    // Destroyed before the save, and another founded where it stood.
    wan.destroy(null);

    const newWan = city(wu, 5, 5, 'Wan');

    story(game);
    assignAll(wei, game);
    turn();

    const file = JSON.parse(
        JSON.stringify(save(game, { name: 'test', createdAt: 0 }))
      ),
      loadedGame = newGame();

    hydrate(file, loadedGame);

    const loaded = handles(loadedGame),
      byId = (id: string): City => cityById(loadedGame, id)!,
      found = (player: Player, where: City, name: string): City =>
        new City(
          player,
          where.tile(),
          name,
          loadedGame.rules,
          loadedGame.workedTiles
        );

    // The facts this leans on: every city has the id it had, in the order it was founded in, the destroyed one is
    //  still among them and still destroyed, and the cities are the loaded game's own.
    expect(
      loadedGame.cities.entries().map((loadedCity) => loadedCity.id())
    ).eql([ye, xu, wan, newWan].map((saved) => saved.id()));
    expect(byId(wan.id()).destroyed()).true;
    expect(byId(newWan.id()).destroyed()).false;
    expect(byId(ye.id()) === ye).false;
    expect(byId(ye.id()).name()).equal('Ye');
    expect(byId(ye.id()).player() === loaded.shu).true;
    // So a tile's first city is the same one, asked of the loaded game.
    expect(cityIdAt(loadedGame, { x: 1, y: 1 })).equal(ye.id());
    expect(cityIdAt(loadedGame, { x: 5, y: 5 })).equal(wan.id());

    story(loadedGame);

    expect(objectiveDefinitions(loadedGame)).eql(objectiveDefinitions(game));
    expect(statusesOf(loaded.wei, loadedGame)).eql([
      'active',
      'locked',
      'locked',
    ]);

    // Ye taken by a third player isn't Wei's.
    byId(ye.id()).capture(loaded.wu);
    loaded.turn();

    expect(statusesOf(loaded.wei, loadedGame)[0]).equal('active');

    byId(ye.id()).capture(loaded.wei);
    loaded.turn();

    expect(statusesOf(loaded.wei, loadedGame)).eql([
      'complete',
      'active',
      'locked',
    ]);

    // Xu destroyed, and founded again by Shu under its name: a city made after the load takes an id no other has.
    byId(xu.id()).destroy(null);

    const newXu = found(loaded.shu, byId(xu.id()), 'Xu');

    expect([ye, xu, wan, newWan].map((saved) => saved.id())).not.include(
      newXu.id()
    );
    expect(cityIdAt(loadedGame, { x: 3, y: 3 })).equal(xu.id());

    loaded.turn();

    // Met by its destruction. The Wan that was destroyed is not the Wan that stands, though Wei takes that one.
    byId(newWan.id()).capture(loaded.wei);
    loaded.turn();

    expect(statusesOf(loaded.wei, loadedGame)).eql([
      'complete',
      'complete',
      'active',
    ]);
    expect(playerObjectivesOf(loaded.wei, loadedGame)[2].progress).eql({
      current: 0,
      target: 1,
    });
  });

  it('should let a game made to load into define again an objective it started with, whose city has another id in the save', async (): Promise<void> => {
    const story = (game: Game): void =>
        defineObjectives(
          game,
          {
            id: 'hold-ye',
            condition: {
              type: 'city-held',
              city: cityIdAt(game, { x: 1, y: 1 })!,
            },
            // On one that is the same in both games, and so passed over when defined again.
            requires: ['start'],
          },
          { id: 'start', condition: { type: 'year-reached', year: 1 } },
          { id: 'two-cities', condition: { type: 'cities-owned', count: 2 } }
        ),
      // A game saved earlier, where Ye has one id...
      saved = await setUp(),
      savedYe = saved.city(saved.shu, 1, 1, 'Ye');

    story(saved.game);
    assignAll(saved.wei, saved.game);

    const file = JSON.parse(
        JSON.stringify(save(saved.game, { name: 'test', createdAt: 0 }))
      ),
      // ...and the game running when it is loaded, where Ye has another.
      running = await setUp();

    running.city(running.wu, 6, 6, 'Wan');

    const runningYe = running.city(running.shu, 1, 1, 'Ye');

    story(running.game);

    expect(runningYe.id()).not.equal(savedYe.id());

    const loaded = gameForLoad(running.game);

    registerObjectives(loaded);

    // It starts with the running game's definition, Ye's id there and all.
    expect(objectiveDefinitions(loaded)).eql(
      objectiveDefinitions(running.game)
    );

    hydrate(file, loaded);

    // A call that is refused changes nothing: not what is defined, nor what may still be defined again.
    const before = objectiveDefinitions(loaded);

    expect(() =>
      defineObjectives(
        loaded,
        objectiveDefinitions(loaded)[0],
        { id: 'two-cities', condition: { type: 'cities-owned', count: 2 } },
        { id: 'bad', condition: { type: 'no-such' } }
      )
    ).throw(/'bad'/);
    // And one that would send what the game has round in a circle is refused: `hold-ye` requires `start`.
    expect(() =>
      defineObjectives(loaded, {
        id: 'start',
        condition: { type: 'year-reached', year: 2 },
        requires: ['hold-ye'],
      })
    ).throw(/circle/);
    expect(objectiveDefinitions(loaded)).eql(before);

    // The plugin again, once the save is in: the same objective, of the save's own Ye.
    story(loaded);

    expect(objectiveDefinitions(loaded).map(({ condition }) => condition)).eql([
      { type: 'city-held', city: savedYe.id() },
      { type: 'year-reached', year: 1 },
      { type: 'cities-owned', count: 2 },
    ]);
    // The running game's is as it was.
    expect(objectiveDefinitions(running.game)[0].condition).eql({
      type: 'city-held',
      city: runningYe.id(),
    });

    const [loadedWei] = loaded.players.entries();

    cityById(loaded, savedYe.id())!.capture(loadedWei);
    loaded.turn.increment();
    loaded.rules.process(TurnStart, loadedWei);

    expect(statusesOf(loadedWei, loaded)).eql([
      'complete',
      'complete',
      'active',
    ]);

    // Defined there now, it is the game's own: another under its id is refused, as anywhere.
    expect(() =>
      defineObjectives(loaded, {
        id: 'hold-ye',
        condition: { type: 'city-held', city: runningYe.id() },
      })
    ).throw(/'hold-ye'.*already/s);
    expect(() =>
      defineObjectives(loaded, {
        id: 'two-cities',
        condition: { type: 'cities-owned', count: 3 },
      })
    ).throw(/'two-cities'.*already/s);
  });
});
