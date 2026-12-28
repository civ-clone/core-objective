import {
  assignObjectives,
  conditionTypes,
  defineObjectives,
  evaluateCondition,
  objectiveDefinitions,
  playerObjectivesOf,
  registerConditionType,
} from '../objectives';
import setUp, { CITY_AT, assignAll, STORY, warnings } from './lib/setUp';
import CONDITION_TYPES from '../conditions';
import Game from '@civ-clone/core-game/Game';
import { playerObjectives } from '../PlayerObjective';
import { expect } from 'chai';

describe('two games in one process', (): void => {
  it('should share no definitions, condition types, records, rules or data', async (): Promise<void> => {
    const first = await setUp((game: Game): void => {
      registerConditionType(game, {
        name: 'always',
        evaluate: () => ({ current: 1, target: 1 }),
      });
      defineObjectives(game, ...STORY, {
        id: 'free',
        condition: { type: 'always' },
        reward: { gold: 7 },
      });
    });

    assignAll(first.wei, first.game);
    first.city(first.wei, 1, 1, 'Ye');
    first.turn();

    // A second game, made after the first has been played: it knows none of it.
    const second = await setUp();

    expect(objectiveDefinitions(second.game)).eql([]);
    // The built-in ones, and the one every game of these tests is given.
    expect(conditionTypes(second.game)).eql([...CONDITION_TYPES, CITY_AT]);
    expect(second.game.extension(playerObjectives).entries()).eql([]);
    expect(second.game.extension(playerObjectives)).not.equal(
      first.game.extension(playerObjectives)
    );
    expect(playerObjectivesOf(second.wei, second.game)).eql([]);
    expect(
      second.wei.toPlainObject(undefined, second.game.additionalData).objects[
        second.wei.id()
      ].objectives
    ).eql([]);
    expect(
      warnings((): void => {
        expect(
          evaluateCondition({ type: 'always' }, second.wei, second.game)
        ).eql({ current: 0, target: 1 });
      })
    ).length(1);

    // The same ids, asking for something else: each game goes by its own.
    defineObjectives(second.game, {
      id: 'story/take-ye',
      condition: { type: 'test:city-at', at: { x: 7, y: 7 } },
    });
    assignAll(second.wei, second.game);
    second.city(second.wei, 1, 1, 'Ye');
    second.turn();
    first.turn();

    expect(
      playerObjectivesOf(second.wei, second.game).map(({ id, status }) => [
        id,
        status,
      ])
    ).eql([['story/take-ye', 'active']]);
    expect(second.told).eql([]);
    expect(second.gold(second.wei).value()).equal(0);

    // And the first is as it was.
    expect(first.told.map(({ what }) => what)).eql([
      'completed:free',
      'completed:story/take-ye',
    ]);
    expect(first.gold(first.wei).value()).equal(107);
    expect(objectiveDefinitions(first.game)).length(4);
    expect(first.game.extension(playerObjectives).entries()).length(4);
  });

  it('should tell each game’s rules of its own objectives alone', async (): Promise<void> => {
    const install = (game: Game): void => defineObjectives(game, ...STORY),
      first = await setUp(install),
      second = await setUp(install);

    assignObjectives(first.wei, first.game, { group: 'story' });
    assignObjectives(second.wei, second.game, { group: 'story' });
    second.city(second.wei, 1, 1, 'Ye');
    first.turn();
    second.turn();

    expect(first.told).eql([]);
    expect(first.gold(first.wei).value()).equal(0);
    expect(playerObjectivesOf(first.wei, first.game)[0].status).equal('active');
    expect(second.told).eql([
      { what: 'completed:story/take-ye', player: second.wei },
    ]);
    expect(second.gold(second.wei).value()).equal(100);
  });
});
