import {
  assignObjectives,
  defineObjectives,
  evaluateObjectives,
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
import setUp, { STORY, Writing, reload, warnings } from './lib/setUp';
import Game from '@civ-clone/core-game/Game';
import PlayerObjective, { playerObjectives } from '../PlayerObjective';
import { expect } from 'chai';

const story = (game: Game): void => defineObjectives(game, ...STORY),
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

    assignObjectives(wei, game);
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
      /city-held|cities-owned|story-told|"gold"/
    );
  });

  it('should load a save made part way through a chain exactly as it was', async (): Promise<void> => {
    const { city, game, shu, turn, wei } = await setUp(story);

    assignObjectives(wei, game);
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

    assignObjectives(wei, game);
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

    assignObjectives(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    expect(told.map(({ what }) => what)).eql(['completed:story/take-ye']);
    expect(gold(wei).value()).equal(100);

    const loaded = reload(game, story);

    // The same turn, checked again as a host might on a load, and then the turns after.
    evaluateObjectives(loaded.wei, loaded.game);
    assignObjectives(loaded.wei, loaded.game);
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

    assignObjectives(wei, game);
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
          condition: { type: 'city-held', name: 'Ye' },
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
    assignObjectives(wei, game);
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

    assignObjectives(wei, game);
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
          condition: { type: 'city-held', name: 'Ye' },
        }),
      after = (game: Game): void =>
        defineObjectives(game, {
          id: 'take-ye',
          condition: { type: 'city-held', name: 'Ye' },
          endsGame: { reason: 'ye-taken' },
          reward: { gold: 100 },
        }),
      { city, game, turn, wei } = await setUp(before);

    assignObjectives(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    const loaded = reload(game, after);

    loaded.turn();
    loaded.turn();

    expect(loaded.game.gameResult.get()).null;
    expect(loaded.gold(loaded.wei).value()).equal(0);
  });

  it('should keep, and not check, a record whose objective nothing loaded defines, warning once and never throwing', async (): Promise<void> => {
    const { city, game, shu, wei } = await setUp((game: Game): void => {
      story(game);
      defineObjectives(game, {
        id: 'dropped/hold-ye',
        condition: { type: 'city-held', name: 'Ye' },
        reward: { gold: 500 },
      });
    });

    assignObjectives(wei, game);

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
      assignObjectives(loaded.wei, loaded.game);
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
    assignObjectives(loaded.wei, loaded.game);

    expect(loaded.told.map(({ what }) => what)).eql([
      'completed:story/take-ye',
    ]);
  });
});
