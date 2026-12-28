import {
  PlayerObjectiveData,
  assignObjectives,
  defineObjectives,
  getAdditionalData,
  objectiveDefinition,
  playerObjectivesOf,
} from '../objectives';
import setUp, { assignAll, STORY } from './lib/setUp';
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
        condition: { type: 'city-held', at: { x: 1, y: 1 } },
        progress: { current: 1, target: 1 },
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

  it('should be one key on `Player`, for a host to register where it reads its own', (): void => {
    const [additionalData, ...others] = getAdditionalData(new Game());

    expect(others).eql([]);
    expect(additionalData.type()).equal(Player);
    expect(additionalData.key()).equal('objectives');
  });
});
