import {
  PlayerObjectiveData,
  advanceObjective,
  assignObjectives,
  defineObjectives,
  getAdditionalData,
  objectiveDefinition,
  objectiveDefinitions,
  playerObjectivesOf,
  registerConditionType,
} from '../objectives';
import setUp, { assignAll, STORY, warnings } from './lib/setUp';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import { expect } from 'chai';

const story = (game: Game): void => defineObjectives(game, ...STORY),
  // A player's data, as a host makes it to send.
  sent = (game: Game, player: Player) =>
    player.toPlainObject(undefined, game.additionalData),
  objectivesIn = (game: Game, player: Player): PlayerObjectiveData[] =>
    sent(game, player).objects[player.id()].objectives;

describe('what a client is sent', (): void => {
  it('should be each objective’s id, status, progress, requirements, reward, ending and turns, as plain data', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp(story);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    expect(objectivesIn(game, wei)).eql([
      {
        id: 'story/take-ye',
        group: 'story',
        status: 'complete',
        condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
        progress: { current: 1, target: 1 },
        parts: [],
        requires: [],
        reward: { gold: 100 },
        endsGame: null,
        completedTurn: 1,
        failedTurn: null,
      },
      {
        id: 'story/three-cities',
        group: 'story',
        status: 'active',
        condition: { type: 'cities-owned', count: 3 },
        progress: { current: 1, target: 3 },
        parts: [],
        requires: ['story/take-ye'],
        reward: { gold: 50 },
        endsGame: null,
        completedTurn: null,
        failedTurn: null,
      },
      {
        id: 'story/writing',
        group: 'story',
        status: 'locked',
        condition: { type: 'advance-known', advance: 'Writing' },
        progress: { current: 0, target: 0 },
        parts: [],
        requires: ['story/three-cities'],
        reward: null,
        endsGame: 'story-told',
        completedTurn: null,
        failedTurn: null,
      },
    ]);
    // Plain data all the way down: it survives being sent.
    expect(JSON.parse(JSON.stringify(objectivesIn(game, wei)))).eql(
      objectivesIn(game, wei)
    );
  });

  it('should be the player’s own objectives and nobody else’s', async (): Promise<void> => {
    const { city, game, shu, turn, wei, wu } = await setUp((game: Game) => {
      story(game);
      defineObjectives(game, {
        id: 'shu/secret',
        condition: { type: 'gold-held', count: 5000 },
      });
    });

    assignObjectives(wei, game, ['story/take-ye']);
    assignObjectives(shu, game, ['shu/secret', 'story/three-cities']);
    city(wei, 1, 1, 'Ye');
    turn();

    expect(objectivesIn(game, wei).map(({ id, status }) => [id, status])).eql([
      ['story/take-ye', 'complete'],
    ]);
    expect(objectivesIn(game, shu).map(({ id, status }) => [id, status])).eql([
      ['shu/secret', 'active'],
      ['story/take-ye', 'active'],
      ['story/three-cities', 'locked'],
    ]);
    expect(objectivesIn(game, wu)).eql([]);

    // Nothing in what Wei is sent says anything of Shu's: no id of theirs, no record, no other player.
    const weiData = sent(game, wei),
      text = JSON.stringify(weiData);

    expect(text).not.match(/shu\/secret|three-cities|PlayerObjective/);
    expect(text).not.include(shu.id());
    expect(Object.keys(weiData.objects)).not.include(shu.id());
  });

  it('should be read from the records, without checking anything again', async (): Promise<void> => {
    const { city, game, wei } = await setUp(story);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');

    // Met since the last check, which is the next turn's to notice.
    expect(playerObjectivesOf(wei, game)[0]).include({
      id: 'story/take-ye',
      status: 'active',
    });
    expect(playerObjectivesOf(wei, game)[0].progress).eql({
      current: 0,
      target: 1,
    });
  });

  it('should say how far along each part of an `all-of` is, as the game stands, while there is something to do', async (): Promise<void> => {
    const { city, game, shu, turn, wei } = await setUp(),
      ye = city(shu, 1, 1, 'Ye'),
      parts = () => objectivesIn(game, wei).map(({ parts }) => parts);

    city(wei, 3, 3, 'Xu');

    defineObjectives(
      game,
      {
        id: 'both',
        condition: {
          type: 'all-of',
          conditions: [
            { type: 'cities-owned', count: 3 },
            { type: 'city-held', city: ye.id(), orDestroyed: true },
            { type: 'counted', count: 2 },
          ],
        },
      },
      {
        id: 'either',
        condition: {
          type: 'any-of',
          conditions: [{ type: 'city-held', city: ye.id() }],
        },
      },
      {
        id: 'after',
        requires: ['both'],
        condition: {
          type: 'all-of',
          conditions: [{ type: 'cities-owned', count: 9 }],
        },
      }
    );
    assignAll(wei, game);

    // One for each condition, in order; none for an `any-of`, or one still locked.
    expect(parts()).eql([
      [
        { current: 1, target: 3 },
        { current: 0, target: 1 },
        { current: 0, target: 2 },
      ],
      [],
      [],
    ]);

    // Read as the game stands, with no check between, and with what was counted towards this one.
    advanceObjective(wei, game, 'both');
    ye.destroy(null);
    city(wei, 5, 5, 'Runan');
    expect(parts()[0]).eql([
      { current: 2, target: 3 },
      { current: 1, target: 1 },
      { current: 1, target: 2 },
    ]);
    expect(objectivesIn(game, wei)[0].status).equal('active');

    // Nothing left to do: none.
    city(wei, 7, 7, 'Wancheng');
    advanceObjective(wei, game, 'both');
    turn();
    expect(objectivesIn(game, wei)[0].status).equal('complete');
    expect(parts()).eql([[], [], [{ current: 3, target: 9 }]]);
  });

  it('should say a part that can’t be read is not met, and none once the objective has failed', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp();

    registerConditionType(game, {
      name: 'broken',
      evaluate: () => {
        throw new Error('broken');
      },
    });
    defineObjectives(game, {
      id: 'odd',
      condition: {
        type: 'all-of',
        conditions: [
          { type: 'broken' },
          {
            type: 'all-of',
            conditions: [
              { type: 'cities-owned', count: 1 },
              { type: 'cities-owned', count: 2 },
            ],
          },
        ],
      },
      failsWhen: { type: 'cities-owned', count: 2 },
    });
    city(wei, 1, 1, 'Ye');

    const said = warnings((): void => {
      assignAll(wei, game);
      // One held by another is one part, with its own count.
      expect(objectivesIn(game, wei)[0].parts).eql([
        { current: 0, target: 1 },
        { current: 1, target: 2 },
      ]);
      objectivesIn(game, wei);
    });

    expect(said).lengthOf(1);

    city(wei, 3, 3, 'Xu');
    turn();
    expect(objectivesIn(game, wei)[0]).include({ status: 'failed' });
    expect(objectivesIn(game, wei)[0].parts).eql([]);
  });

  it('should hand out copies: changing what was sent changes no definition', async (): Promise<void> => {
    const { game, wei } = await setUp(story);

    assignAll(wei, game);

    const [, second] = playerObjectivesOf(wei, game);

    second.requires.push('made-up');
    second.reward!.gold = 1;
    second.condition.count = 1;

    // What the game goes by, and not what was handed to it, which is a copy apart already.
    expect(objectiveDefinition(game, 'story/three-cities')).eql(STORY[1]);
    expect(playerObjectivesOf(wei, game)[1]).include({
      id: 'story/three-cities',
    });
    expect(playerObjectivesOf(wei, game)[1].condition).eql({
      type: 'cities-owned',
      count: 3,
    });
  });

  it('should say what the city of a `city-held` condition is called now, and nothing else of it, wherever the condition is held', async (): Promise<void> => {
    const { city, game, shu, turn, wei } = await setUp(),
      ye = city(shu, 1, 1, 'Ye'),
      xu = city(shu, 3, 3, 'Xu'),
      conditions = [
        { type: 'city-held', city: xu.id(), orDestroyed: true },
        {
          type: 'any-of',
          conditions: [
            { type: 'city-held', city: 'City-nowhere' },
            { type: 'gold-held', count: 5 },
          ],
        },
      ],
      sentConditions = () =>
        objectivesIn(game, wei).map(({ condition }) => condition);

    defineObjectives(
      game,
      { id: 'hold-ye', condition: { type: 'city-held', city: ye.id() } },
      { id: 'the-rest', condition: { type: 'all-of', conditions } }
    );

    warnings((): void => {
      assignAll(wei, game);
    });

    expect(sentConditions()).eql([
      { type: 'city-held', city: ye.id(), name: 'Ye' },
      {
        type: 'all-of',
        conditions: [
          { type: 'city-held', city: xu.id(), orDestroyed: true, name: 'Xu' },
          {
            type: 'any-of',
            conditions: [
              // No such city: no name to give.
              { type: 'city-held', city: 'City-nowhere', name: null },
              { type: 'gold-held', count: 5 },
            ],
          },
        ],
      },
    ]);

    // Renamed by whoever holds it, the name follows, with no check between; destroyed, it keeps its last.
    ye.setName('Yecheng');
    xu.setName('Xuchang');
    xu.destroy(null);
    city(shu, 3, 3, 'Xu');

    expect(sentConditions()[0].name).equal('Yecheng');
    expect((sentConditions()[1].conditions as any[])[0].name).equal('Xuchang');

    turn();

    // And no definition has gained a name.
    expect(objectiveDefinitions(game)[0].condition).eql({
      type: 'city-held',
      city: ye.id(),
    });
    expect(objectiveDefinitions(game)[1].condition).eql({
      type: 'all-of',
      conditions,
    });
    expect(JSON.stringify(objectiveDefinitions(game))).not.include('"name"');
  });

  it('should be one key on `Player`, for a host to register where it reads its own', (): void => {
    const [additionalData, ...others] = getAdditionalData(new Game());

    expect(others).eql([]);
    expect(additionalData.type()).equal(Player);
    expect(additionalData.key()).equal('objectives');
  });
});
