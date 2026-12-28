import {
  assignObjectives,
  defineObjectives,
  evaluateObjectives,
  playerObjectivesOf,
} from '../objectives';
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
      _failedTurn: null,
      _objective: 'story/take-ye',
      _player: { $ref: wei.id() },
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
    const { default: ObjectiveCompleted } = await import(
        '../Rules/ObjectiveCompleted'
      ),
      { default: Effect } = await import('@civ-clone/core-rule/Effect');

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

  it('should keep, and not check, a record whose objective nothing loaded defines, warning once and never throwing', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp((game: Game): void => {
      story(game);
      defineObjectives(game, {
        id: 'dropped/hold-ye',
        condition: { type: 'city-held', name: 'Ye' },
        reward: { gold: 500 },
      });
    });

    assignObjectives(wei, game);

    // The plugin's next version no longer has `dropped/hold-ye`.
    const loaded = reload(game, story);

    city(wei, 1, 1, 'Ye');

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
    expect(loaded.told).eql([]);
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
