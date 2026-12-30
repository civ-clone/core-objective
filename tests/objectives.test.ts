import {
  advanceObjective,
  assignObjectives,
  defineObjectives,
  evaluateCondition,
  evaluateObjectives,
  gameOf,
  objectiveDefinition,
  objectiveDefinitions,
  objectiveRuleIds,
  registerConditionType,
  registerObjectives,
} from '../objectives';
import setUp, {
  CITY_AT,
  assignAll,
  FIRST_YEAR,
  Guard,
  STORY,
  Writing,
  warnings,
} from './lib/setUp';
import City from '@civ-clone/core-city/City';
import CityCreated from '@civ-clone/core-city/Rules/Created';
import Effect from '@civ-clone/core-rule/Effect';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import Game from '@civ-clone/core-game/Game';
import GameOver from '@civ-clone/core-turn-based-game/Rules/GameOver';
import GameResult from '@civ-clone/core-turn-based-game/GameResult';
import ObjectiveCompleted from '../Rules/ObjectiveCompleted';
import { ObjectiveDefinition } from '../ObjectiveDefinition';
import { ObjectiveError } from '../checks';
import ObjectiveFailed from '../Rules/ObjectiveFailed';
import Player from '@civ-clone/core-player/Player';
import PlayerObjective, { playerObjectives } from '../PlayerObjective';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import { expect } from 'chai';

// On a game of `setUp`'s or a bare one, which hasn't the tests' own condition type yet.
const story = (game: Game): void => {
    registerConditionType(game, CITY_AT);
    defineObjectives(game, ...STORY);
  },
  statuses = (game: Game, player: Player): { [id: string]: string } =>
    Object.fromEntries(
      game
        .extension(playerObjectives)
        .getByPlayer(player)
        .map((playerObjective) => [
          playerObjective.objective(),
          playerObjective.status(),
        ])
    );

describe('registering', (): void => {
  it('should register nothing when the package is imported', (): void => {
    // The game every plugin registers with as it is imported, and the registries it shares with the process.
    expect(defaultGame.rules.getById(objectiveRuleIds().turnStart)).null;
    expect(defaultGame.rules.get(ObjectiveCompleted)).eql([]);
    expect(
      additionalDataRegistryInstance
        .entries()
        .filter((additionalData) => additionalData.key() === 'objectives')
    ).eql([]);
    expect(defaultGame.classes.get('PlayerObjective')).null;
    expect(
      defaultGame
        .madeExtensions()
        .filter(([extension]) => extension === playerObjectives)
    ).eql([]);
  });

  it('should add one rule, by an id that can be switched off, and do nothing a second time', (): void => {
    const game = new Game();

    registerObjectives(game);
    registerObjectives(game, { prefix: 'again' });

    expect(objectiveRuleIds()).eql({
      turnStart: 'core-objective:player/turn-start/objectives',
    });
    expect(game.rules.entries()).length(1);
    expect(game.rules.getById(objectiveRuleIds().turnStart)).not.null;
    expect(game.additionalData.entries()).length(1);
    expect(game.classes.get('PlayerObjective')).equal(PlayerObjective);
  });

  it('should name its rule after the prefix it is given', (): void => {
    const game = new Game();

    registerObjectives(game, { prefix: 'three-kingdoms' });

    expect(game.rules.getById('three-kingdoms:player/turn-start/objectives'))
      .not.null;
  });
});

describe('defining', (): void => {
  it('should keep definitions in the order they were defined, by id', (): void => {
    const game = new Game();

    story(game);
    defineObjectives(game, {
      id: 'tutorial/found-a-city',
      condition: { type: 'cities-owned', count: 1 },
      // One defined earlier, by another call.
      requires: ['story/take-ye'],
    });

    expect(objectiveDefinitions(game).map(({ id }) => id)).eql([
      'story/take-ye',
      'story/three-cities',
      'story/writing',
      'tutorial/found-a-city',
    ]);
    expect(objectiveDefinition(game, 'story/writing')).eql(STORY[2]);
    expect(objectiveDefinition(game, 'story/no-such')).null;
  });

  it('should keep a copy, so changing what was handed in changes nothing that was checked', (): void => {
    const game = new Game(),
      definition: ObjectiveDefinition = {
        id: 'a',
        condition: { type: 'cities-owned', count: 1 },
      };

    defineObjectives(game, definition);
    definition.condition.type = 'no-such-type';
    definition.requires = ['a'];

    expect(objectiveDefinition(game, 'a')).eql({
      id: 'a',
      condition: { type: 'cities-owned', count: 1 },
    });
  });

  it('should refuse a definition that can’t be copied as plain data, defining none of the list', (): void => {
    const game = new Game(),
      at: any = { x: 1, y: 1 },
      holdsItself = { type: 'test:city-at', at };

    at.self = at;
    registerConditionType(game, CITY_AT);

    expect(() =>
      defineObjectives(game, STORY[0], { id: 'round', condition: holdsItself })
    ).throw(ObjectiveError, /the objective 'round' is not plain data/);
    expect(objectiveDefinitions(game)).eql([]);
  });

  it('should pass over a definition the game already has as it is, and refuse another under its id', (): void => {
    const game = new Game();

    story(game);
    // Again, as a plugin's own registration runs again; its keys in another order are the same definition.
    story(game);
    defineObjectives(game, {
      reward: { gold: 100 },
      condition: { at: { y: 1, x: 1 }, type: 'test:city-at' },
      group: 'story',
      id: 'story/take-ye',
    });

    expect(objectiveDefinitions(game)).eql(STORY);
    expect(() =>
      defineObjectives(game, { ...STORY[0], reward: { gold: 999 } })
    ).throw(
      ObjectiveError,
      /the objective 'story\/take-ye' is already defined in this game/
    );
    expect(objectiveDefinition(game, 'story/take-ye')).eql(STORY[0]);
  });

  it('should define none of a list with a problem in it', (): void => {
    const game = new Game();

    expect(() =>
      defineObjectives(game, STORY[0], {
        id: 'bad',
        condition: { type: 'no-such-type' },
      })
    ).throw(ObjectiveError);
    expect(objectiveDefinitions(game)).eql([]);
  });
});

describe('assigning', (): void => {
  it('should make a record for each objective, active where nothing is required and locked where something is', async (): Promise<void> => {
    const { game, shu, wei } = await setUp(story),
      made = assignAll(wei, game);

    expect(made.map((playerObjective) => playerObjective.objective())).eql([
      'story/take-ye',
      'story/three-cities',
      'story/writing',
    ]);
    expect(made.every((playerObjective) => playerObjective.player() === wei))
      .true;
    expect(statuses(game, wei)).eql({
      'story/take-ye': 'active',
      'story/three-cities': 'locked',
      'story/writing': 'locked',
    });
    // Checked as it was assigned.
    expect(made[0].progress()).eql({ current: 0, target: 1 });
    expect(made[1].progress()).eql({ current: 0, target: 0 });
    // Nobody else has any.
    expect(statuses(game, shu)).eql({});
  });

  it('should assign what an objective requires with it, those required first', async (): Promise<void> => {
    const { game, wei } = await setUp(story),
      made = assignObjectives(wei, game, ['story/writing']);

    expect(made.map((playerObjective) => playerObjective.objective())).eql([
      'story/take-ye',
      'story/three-cities',
      'story/writing',
    ]);
  });

  it('should leave what a player already has as it is', async (): Promise<void> => {
    const { city, game, wei } = await setUp(story);

    city(wei, 1, 1, 'Ye');

    const [first] = assignObjectives(wei, game, ['story/take-ye']);

    expect(first.status()).equal('complete');
    expect(assignObjectives(wei, game, ['story/take-ye'])).eql([]);
    expect(
      assignAll(wei, game).map((playerObjective) => playerObjective.objective())
    ).eql(['story/three-cities', 'story/writing']);
    expect(game.extension(playerObjectives).getByPlayer(wei)).length(3);
    expect(game.extension(playerObjectives).getByPlayer(wei)[0]).equal(first);
  });

  it('should refuse an id nothing defines, assigning nothing', async (): Promise<void> => {
    const { game, wei } = await setUp(story);

    expect(() =>
      assignObjectives(wei, game, ['story/take-ye', 'story/take-xu'])
    ).throw(
      ObjectiveError,
      /'story\/take-xu' can't be assigned: it is no objective defined in this game/
    );
    expect(statuses(game, wei)).eql({});
  });

  it('should complete at once one that is already met, and unlock what it held back', async (): Promise<void> => {
    const { city, game, gold, told, wei } = await setUp(story);

    city(wei, 1, 1, 'Ye');
    assignAll(wei, game);

    expect(statuses(game, wei)).eql({
      'story/take-ye': 'complete',
      'story/three-cities': 'active',
      'story/writing': 'locked',
    });
    expect(told.map(({ what }) => what)).eql(['completed:story/take-ye']);
    expect(gold(wei).value()).equal(100);
  });
});

describe('assigning a group', (): void => {
  const two = (game: Game): void =>
    defineObjectives(
      game,
      ...STORY,
      {
        id: 'tutorial/found-a-city',
        group: 'tutorial',
        condition: { type: 'cities-owned', count: 1 },
      },
      {
        id: 'tutorial/explore',
        group: 'tutorial',
        condition: { type: 'tiles-seen', count: 30 },
        // Of no group, and assigned with what requires it.
        requires: ['loose'],
      },
      { id: 'loose', condition: { type: 'cities-owned', count: 1 } }
    );

  it('should set a player the objectives of that group, and what they require, and no other story’s', async (): Promise<void> => {
    const { game, shu, wei } = await setUp(two);

    assignObjectives(wei, game, { group: 'story' });
    assignObjectives(shu, game, { group: 'tutorial' });

    expect(Object.keys(statuses(game, wei))).eql(STORY.map(({ id }) => id));
    expect(Object.keys(statuses(game, shu))).eql([
      'tutorial/found-a-city',
      'loose',
      'tutorial/explore',
    ]);
  });

  it('should refuse a group nothing is in, and a call that says neither ids nor a group', async (): Promise<void> => {
    const { game, wei } = await setUp(two);

    expect(() => assignObjectives(wei, game, { group: 'stroy' })).throw(
      ObjectiveError,
      /no objective defined in this game is in the group 'stroy'/
    );
    // There is no "everything defined".
    expect(() => (assignObjectives as any)(wei, game)).throw(
      ObjectiveError,
      /say which objectives to assign: a list of ids, or `\{ group \}`/
    );
    expect(statuses(game, wei)).eql({});
  });
});

describe('counting towards an objective', (): void => {
  const battles = (game: Game): void =>
    defineObjectives(
      game,
      {
        id: 'win-three-battles',
        condition: { type: 'counted', count: 3 },
        reward: { gold: 30 },
      },
      {
        id: 'then-two-more',
        condition: { type: 'counted', count: 2 },
        requires: ['win-three-battles'],
      }
    );

  it('should count what a plugin’s rules tell it, checking at once, and complete at the target', async (): Promise<void> => {
    const { game, gold, shu, told, wei } = await setUp(battles);

    assignAll(wei, game);
    assignAll(shu, game);

    const [record] = game.extension(playerObjectives).getByPlayer(wei);

    expect(record.progress()).eql({ current: 0, target: 3 });
    expect(advanceObjective(wei, game, 'win-three-battles')).true;
    expect(record.count()).equal(1);
    // Checked at once, with no turn between.
    expect(record.progress()).eql({ current: 1, target: 3 });
    expect(advanceObjective(wei, game, 'win-three-battles', 2)).true;
    expect(record.status()).equal('complete');
    expect(record.progress()).eql({ current: 3, target: 3 });
    expect(gold(wei).value()).equal(30);
    expect(told).eql([{ what: 'completed:win-three-battles', player: wei }]);

    // Each player's count is their own, and each objective's.
    expect(game.extension(playerObjectives).getByPlayer(shu)[0].count()).equal(
      0
    );
    expect(statuses(game, wei)['then-two-more']).equal('active');
    expect(game.extension(playerObjectives).getByPlayer(wei)[1].progress()).eql(
      { current: 0, target: 2 }
    );
  });

  it('should count only towards an active objective the player has', async (): Promise<void> => {
    const { game, shu, wei } = await setUp(battles);

    assignAll(wei, game);

    // Locked, not theirs, and no such objective.
    expect(advanceObjective(wei, game, 'then-two-more')).false;
    expect(advanceObjective(shu, game, 'win-three-battles')).false;
    expect(advanceObjective(wei, game, 'no-such')).false;

    advanceObjective(wei, game, 'win-three-battles', 3);

    // Complete: nothing more is counted.
    expect(advanceObjective(wei, game, 'win-three-battles')).false;
    expect(game.extension(playerObjectives).getByPlayer(wei)[0].count()).equal(
      3
    );
    expect(game.extension(playerObjectives).getByPlayer(wei)[1].count()).equal(
      0
    );
  });

  it('should read nothing counted for a condition read on its own', async (): Promise<void> => {
    const { game, wei } = await setUp(battles);

    assignAll(wei, game);
    advanceObjective(wei, game, 'win-three-battles');

    const [record] = game.extension(playerObjectives).getByPlayer(wei),
      condition = { type: 'counted', count: 3 };

    expect(evaluateCondition(condition, wei, game)).eql({
      current: 0,
      target: 3,
    });
    expect(
      evaluateCondition(condition, wei, game, { playerObjective: record })
    ).eql({
      current: 1,
      target: 3,
    });
    // Held by another condition, it reads the same record.
    expect(
      evaluateCondition(
        { type: 'all-of', conditions: [condition] },
        wei,
        game,
        {
          playerObjective: record,
        }
      )
    ).eql({ current: 0, target: 1 });

    advanceObjective(wei, game, 'win-three-battles', 2);

    expect(
      evaluateCondition(
        { type: 'all-of', conditions: [condition] },
        wei,
        game,
        {
          playerObjective: record,
        }
      )
    ).eql({ current: 1, target: 1 });
  });

  it('should refuse to count anything but a whole number above nought, whatever the objective', async (): Promise<void> => {
    const { game, wei } = await setUp(battles);

    assignAll(wei, game);

    [NaN, Infinity, 0, -1, 1.5, '2' as any, null as any].forEach((by): void => {
      expect(
        () => advanceObjective(wei, game, 'win-three-battles', by),
        String(by)
      ).throw(TypeError, /a whole number above nought/);
      // One that isn't theirs to count towards, and with the game left out, too.
      expect(() => advanceObjective(wei, 'no-such', by), String(by)).throw(
        TypeError,
        /a whole number above nought/
      );
    });

    expect(game.extension(playerObjectives).getByPlayer(wei)[0].count()).equal(
      0
    );
  });

  it('should find the player’s game itself when none is given', async (): Promise<void> => {
    const { game, wei } = await setUp(battles),
      other = await setUp(battles);

    expect(gameOf(wei) === game).true;
    expect(gameOf(other.wei) === other.game).true;

    expect(assignObjectives(wei, ['win-three-battles'])).length(1);
    expect(advanceObjective(wei, 'win-three-battles', 2)).true;
    expect(advanceObjective(wei, 'win-three-battles')).true;
    expect(statuses(game, wei)).eql({ 'win-three-battles': 'complete' });
    expect(statuses(other.game, other.wei)).eql({});

    evaluateObjectives(other.wei);

    // A player in no game objectives are registered in (one defeated, say, whose rules may still be processed) has
    //  nothing to check or count towards, and can't be assigned anything.
    const stranger = new Player(game.rules);

    expect(gameOf(stranger)).null;
    expect(advanceObjective(stranger, 'win-three-battles')).false;
    evaluateObjectives(stranger);
    expect(() => assignObjectives(stranger, ['win-three-battles'])).throw(
      TypeError,
      /in no game that objectives are registered/
    );
    // A slip in what to assign is said as that, with a game or without.
    ['story', { group: 5 }, { groups: 'story' }, null].forEach(
      (slip: any): void => {
        expect(() => assignObjectives(wei, slip), String(slip)).throw(
          ObjectiveError,
          /say which objectives/
        );
        expect(() => assignObjectives(wei, game, slip), String(slip)).throw(
          ObjectiveError,
          /say which objectives/
        );
      }
    );
    // Saying neither which nor where is still asked which.
    expect(() => (assignObjectives as any)(wei)).throw(
      ObjectiveError,
      /say which objectives/
    );
    expect(() => (assignObjectives as any)(wei, game)).throw(
      ObjectiveError,
      /say which objectives/
    );
  });

  it('should let a plugin check at once after something happens, so founding a city ticks the same turn', async (): Promise<void> => {
    const { city, game, told, wei } = await setUp((game: Game): void => {
      defineObjectives(game, {
        id: 'found-a-city',
        condition: { type: 'cities-owned', count: 1 },
      });
      game.rules.register(
        new CityCreated(
          new Effect((founded: City): void =>
            evaluateObjectives(founded.player(), game)
          )
        )
      );
    });

    assignAll(wei, game);
    city(wei, 1, 1, 'Luoyang');

    expect(told).eql([{ what: 'completed:found-a-city', player: wei }]);
  });
});

describe('checking', (): void => {
  it('should check a player’s objectives at the start of their turn, and nobody else’s', async (): Promise<void> => {
    const { city, game, shu, told, turn, wei } = await setUp(story);

    assignAll(wei, game);
    assignAll(shu, game);
    city(wei, 1, 1, 'Ye');

    // Nothing is checked until a turn starts.
    expect(statuses(game, wei)['story/take-ye']).equal('active');

    turn(shu);

    expect(statuses(game, wei)['story/take-ye']).equal('active');
    expect(told).eql([]);

    turn(wei);

    expect(statuses(game, wei)['story/take-ye']).equal('complete');
    expect(statuses(game, shu)['story/take-ye']).equal('active');
    expect(told).eql([{ what: 'completed:story/take-ye', player: wei }]);
  });

  it('should check after a rule set’s own rules for the turn’s start, so what they give counts that turn', async (): Promise<void> => {
    const { game, gold, turn, wei } = await setUp((game: Game): void => {
      defineObjectives(game, {
        id: 'save-up',
        condition: { type: 'gold-held', count: 10 },
      });
    });

    // Registered after the package's own rule, and at the usual priority.
    game.rules.register(
      new TurnStart(new Effect((player: Player) => gold(player).add(10)))
    );
    assignAll(wei, game);
    turn(wei);

    expect(statuses(game, wei)).eql({ 'save-up': 'complete' });
  });

  it('should follow a chain, each step active only once the one before is complete', async (): Promise<void> => {
    const { city, game, gold, learn, told, turn, wei } = await setUp(story);

    assignAll(wei, game);

    // The last step's condition is met long before its turn comes: it stays locked, and unchecked.
    learn(wei, Writing);
    turn();

    expect(statuses(game, wei)).eql({
      'story/take-ye': 'active',
      'story/three-cities': 'locked',
      'story/writing': 'locked',
    });

    city(wei, 1, 1, 'Ye');
    turn();

    expect(statuses(game, wei)).eql({
      'story/take-ye': 'complete',
      'story/three-cities': 'active',
      'story/writing': 'locked',
    });
    expect(
      game
        .extension(playerObjectives)
        .getByPlayerAndObjective(wei, 'story/three-cities')!
        .progress()
    ).eql({ current: 1, target: 3 });

    city(wei, 3, 3, 'Luoyang');
    turn();

    expect(statuses(game, wei)['story/three-cities']).equal('active');
    expect(
      game
        .extension(playerObjectives)
        .getByPlayerAndObjective(wei, 'story/three-cities')!
        .progress()
    ).eql({ current: 2, target: 3 });

    city(wei, 5, 5, 'Xuchang');
    turn();

    // The third city completes the second step, which unlocks the last, already met: both in the one check.
    expect(statuses(game, wei)).eql({
      'story/take-ye': 'complete',
      'story/three-cities': 'complete',
      'story/writing': 'complete',
    });
    expect(told.map(({ what }) => what)).eql([
      'completed:story/take-ye',
      'completed:story/three-cities',
      'completed:story/writing',
    ]);
    expect(gold(wei).value()).equal(150);
    expect(
      game
        .extension(playerObjectives)
        .getByPlayer(wei)
        .map((playerObjective) => playerObjective.completedTurn())
    ).eql([2, 4, 4]);
  });

  it('should wait for every objective one requires', async (): Promise<void> => {
    const { city, game, learn, turn, wei } = await setUp((game: Game): void =>
      defineObjectives(
        game,
        { id: 'a', condition: { type: 'cities-owned', count: 1 } },
        { id: 'b', condition: { type: 'advance-known', advance: 'Writing' } },
        {
          id: 'both',
          condition: { type: 'year-reached', year: FIRST_YEAR },
          requires: ['a', 'b'],
        }
      )
    );

    assignAll(wei, game);
    city(wei, 1, 1, 'Luoyang');
    turn();

    expect(statuses(game, wei)).eql({
      a: 'complete',
      b: 'active',
      both: 'locked',
    });

    learn(wei, Writing);
    turn();

    expect(statuses(game, wei)).eql({
      a: 'complete',
      b: 'complete',
      both: 'complete',
    });
  });

  it('should complete an objective once: its reward once and its rule once, however often it is checked', async (): Promise<void> => {
    const { city, game, gold, told, turn, wei } = await setUp(story);

    assignAll(wei, game);

    const ye = city(wei, 1, 1, 'Ye');

    turn();
    turn();
    evaluateObjectives(wei, game);
    evaluateObjectives(wei, game);

    expect(told.map(({ what }) => what)).eql(['completed:story/take-ye']);
    expect(gold(wei).value()).equal(100);

    // Lost again, it stays complete, with the turn it was completed in.
    ye.destroy(null);
    turn();

    const [first] = game.extension(playerObjectives).getByPlayer(wei);

    expect(first.status()).equal('complete');
    expect(first.completedTurn()).equal(1);
    expect(gold(wei).value()).equal(100);
  });

  it('should say `complete`, with the reward given, before its rule is processed, and unlock what follows only after', async (): Promise<void> => {
    const { city, game, gold, turn, wei } = await setUp(story),
      seen: unknown[] = [];

    game.rules.register(
      new ObjectiveCompleted(
        new Effect(
          (
            playerObjective: PlayerObjective,
            definition: ObjectiveDefinition
          ): void => {
            seen.push({
              definition,
              status: playerObjective.status(),
              gold: gold(playerObjective.player()).value(),
              next: statuses(game, wei)['story/three-cities'],
            });
          }
        )
      )
    );

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    turn();

    expect(seen).eql([
      { definition: STORY[0], status: 'complete', gold: 100, next: 'locked' },
    ]);
    expect(statuses(game, wei)['story/three-cities']).equal('active');
  });

  it('should let a rule assign what comes next as an objective is completed', async (): Promise<void> => {
    const { city, game, told, turn, wei } = await setUp((game: Game): void =>
      defineObjectives(
        game,
        { id: 'first', condition: { type: 'cities-owned', count: 1 } },
        { id: 'branch', condition: { type: 'cities-owned', count: 1 } }
      )
    );

    game.rules.register(
      new ObjectiveCompleted(
        new Effect((playerObjective: PlayerObjective): void => {
          if (playerObjective.objective() === 'first') {
            assignObjectives(playerObjective.player(), game, ['branch']);
          }
        })
      )
    );

    assignObjectives(wei, game, ['first']);
    city(wei, 1, 1, 'Luoyang');
    turn();

    expect(statuses(game, wei)).eql({ first: 'complete', branch: 'complete' });
    expect(told.map(({ what }) => what)).eql([
      'completed:first',
      'completed:branch',
    ]);
  });

  it('should fail an active objective whose `failsWhen` is met, once, and never check it again', async (): Promise<void> => {
    const { city, game, told, turn, wei } = await setUp((game: Game): void =>
      defineObjectives(
        game,
        {
          id: 'ye-in-time',
          condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
          failsWhen: { type: 'year-reached', year: FIRST_YEAR + 4 },
          reward: { gold: 100 },
        },
        {
          id: 'after',
          condition: { type: 'cities-owned', count: 1 },
          requires: ['ye-in-time'],
        }
      )
    );

    assignAll(wei, game);
    turn();
    turn();

    expect(statuses(game, wei)['ye-in-time']).equal('active');

    turn();

    const [first] = game.extension(playerObjectives).getByPlayer(wei);

    expect(first.status()).equal('failed');
    expect(first.failedTurn()).equal(3);
    expect(first.completedTurn()).null;

    // Too late.
    city(wei, 1, 1, 'Ye');
    turn();

    expect(statuses(game, wei)).eql({
      'ye-in-time': 'failed',
      after: 'locked',
    });
    expect(told).eql([{ what: 'failed:ye-in-time', player: wei }]);
  });

  it('should complete, and not fail, one whose condition and `failsWhen` are met at the same check', async (): Promise<void> => {
    const { city, game, told, turn, wei } = await setUp((game: Game): void =>
      defineObjectives(game, {
        id: 'ye-in-time',
        condition: { type: 'test:city-at', at: { x: 1, y: 1 } },
        failsWhen: { type: 'year-reached', year: FIRST_YEAR },
      })
    );

    city(wei, 1, 1, 'Ye');
    turn();
    assignAll(wei, game);

    expect(told.map(({ what }) => what)).eql(['completed:ye-in-time']);
  });

  it('should owe a reward whose player has no treasury yet, saying so once, and give it once they have', async (): Promise<void> => {
    const { city, game, gold, told, turn, wei } = await setUp(story),
      [treasury] = game.playerTreasuries.getByPlayer(wei);

    game.playerTreasuries.unregister(treasury);
    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');

    const warned = warnings((): void => {
        turn();
        turn();
      }),
      [first] = game.extension(playerObjectives).getByPlayer(wei);

    expect(warned).length(1);
    expect(warned[0]).match(
      /the 100 gold for completing 'story\/take-ye' can't be given yet/
    );
    expect(first.status()).equal('complete');
    expect(first.rewardOwed()).true;

    game.playerTreasuries.register(treasury);
    turn();
    turn();

    expect(first.rewardOwed()).false;
    expect(gold(wei).value()).equal(100);
    expect(told.map(({ what }) => what)).eql(['completed:story/take-ye']);
  });
});

describe('an objective that ends the game', (): void => {
  const over = (game: Game): GameResult[] => {
    const results: GameResult[] = [];

    game.rules.register(
      new GameOver(
        new Effect((result: GameResult): void => {
          results.push(result);
        })
      )
    );

    return results;
  };

  it('should end it once, for its reason, with its player the winner, after its rule', async (): Promise<void> => {
    const { city, game, learn, told, turn, wei } = await setUp(story),
      results = over(game);

    assignAll(wei, game);
    city(wei, 1, 1, 'Ye');
    city(wei, 3, 3, 'Luoyang');
    city(wei, 5, 5, 'Xuchang');
    turn();

    expect(game.gameResult.get()).null;

    learn(wei, Writing);
    turn();
    turn();
    evaluateObjectives(wei, game);

    expect(results).length(1);
    expect(results[0]).equal(game.gameResult.get());
    expect(results[0].reason()).equal('story-told');
    expect(results[0].winner()).equal(wei);
    expect(results[0].turn()).equal(2);
    expect(
      told.map(({ what }) => what).filter((what) => /writing/.test(what))
    ).length(1);
  });

  it('should still end it when a rule for its completion throws', async (): Promise<void> => {
    const { game, turn, wei } = await setUp((game: Game): void =>
        defineObjectives(game, {
          id: 'the-end',
          condition: { type: 'year-reached', year: FIRST_YEAR },
          endsGame: { reason: 'time-up' },
        })
      ),
      results = over(game);

    game.rules.register(
      new ObjectiveCompleted(
        new Effect((): void => {
          throw new Error('a notice went wrong');
        })
      )
    );
    // Met as it is assigned.
    expect(() => assignAll(wei, game)).throw('a notice went wrong');
    expect(results).length(1);
    expect(results[0].reason()).equal('time-up');

    turn();

    expect(results).length(1);
  });

  it('should end it only after every rule for its completion, even when one of them assigns more', async (): Promise<void> => {
    const { game, turn, wei } = await setUp((game: Game): void =>
        defineObjectives(
          game,
          {
            id: 'the-end',
            condition: { type: 'year-reached', year: FIRST_YEAR + 2 },
            endsGame: { reason: 'time-up' },
          },
          {
            id: 'after',
            condition: { type: 'year-reached', year: FIRST_YEAR },
            requires: ['the-end'],
          }
        )
      ),
      order: string[] = [];

    game.rules.register(
      new ObjectiveCompleted(
        new Effect((playerObjective: PlayerObjective): void => {
          order.push(`first:${playerObjective.objective()}`);
          assignAll(playerObjective.player(), game);
          evaluateObjectives(playerObjective.player(), game);
        })
      ),
      new ObjectiveCompleted(
        new Effect((playerObjective: PlayerObjective): void => {
          order.push(`second:${playerObjective.objective()}`);
        })
      ),
      new GameOver(
        new Effect((): void => {
          order.push('over');
        })
      )
    );
    assignObjectives(wei, game, ['the-end']);
    turn();
    turn();

    expect(order).eql([
      'first:the-end',
      'second:the-end',
      'over',
      'first:after',
      'second:after',
    ]);
  });

  it('should end it only after every rule for another player’s objective, when one of those rules sets its player the ending', async (): Promise<void> => {
    const { game, shu, turn, wei } = await setUp((game: Game): void =>
        defineObjectives(
          game,
          {
            id: 'wei/first',
            condition: { type: 'year-reached', year: FIRST_YEAR + 2 },
            reward: { gold: 10 },
          },
          {
            id: 'wei/next',
            condition: { type: 'year-reached', year: FIRST_YEAR },
            requires: ['wei/first'],
          },
          {
            id: 'shu/the-end',
            // Met already when it is assigned.
            condition: { type: 'year-reached', year: FIRST_YEAR },
            endsGame: { reason: 'shu-wins' },
          }
        )
      ),
      order: string[] = [];

    game.rules.register(
      new ObjectiveCompleted(
        new Effect((playerObjective: PlayerObjective): void => {
          order.push(`first:${playerObjective.objective()}`);

          if (playerObjective.objective() === 'wei/first') {
            assignObjectives(shu, game, ['shu/the-end']);
          }
        })
      ),
      new ObjectiveCompleted(
        new Effect((playerObjective: PlayerObjective): void => {
          order.push(
            `second:${playerObjective.objective()}:${
              game.gameResult.get() === null ? 'playing' : 'over'
            }`
          );
        })
      ),
      new GameOver(
        new Effect((result: GameResult): void => {
          order.push(`over:${result.reason()}`);
        })
      )
    );
    assignObjectives(wei, game, ['wei/next']);
    turn(wei);
    turn(wei);

    // Wei's own check is finished, what it unlocked included, before Shu's begins.
    expect(order).eql([
      'first:wei/first',
      'second:wei/first:playing',
      'first:wei/next',
      'second:wei/next:playing',
      'first:shu/the-end',
      'second:shu/the-end:playing',
      'over:shu-wins',
    ]);
    expect(game.gameResult.get()!.winner()).equal(shu);
  });

  it('should still check a player waiting for a check when a rule throws meanwhile, and throw what it threw', async (): Promise<void> => {
    const { game, shu, told, wei } = await setUp((game: Game): void =>
      defineObjectives(
        game,
        {
          id: 'wei/first',
          condition: { type: 'year-reached', year: FIRST_YEAR },
        },
        {
          id: 'shu/first',
          condition: { type: 'year-reached', year: FIRST_YEAR },
        }
      )
    );

    game.rules.register(
      new ObjectiveCompleted(
        new Effect((playerObjective: PlayerObjective): void => {
          if (playerObjective.objective() === 'wei/first') {
            // Shu's check waits for Wei's to be done with, its record as it was made: and Wei's then throws.
            assignObjectives(shu, ['shu/first']);

            expect(statuses(game, shu)).eql({ 'shu/first': 'locked' });

            throw new Error('a rule of a plugin’s');
          }
        })
      )
    );

    expect(() => assignObjectives(wei, game, ['wei/first'])).throw(
      'a rule of a plugin’s'
    );
    expect(statuses(game, shu)).eql({ 'shu/first': 'complete' });
    expect(told.map(({ what }) => what)).eql([
      'completed:wei/first',
      'completed:shu/first',
    ]);

    // And the next check is let in.
    defineObjectives(game, {
      id: 'wei/next',
      condition: { type: 'year-reached', year: FIRST_YEAR },
    });
    assignObjectives(wei, ['wei/next']);

    expect(statuses(game, wei)['wei/next']).equal('complete');
  });

  it('should end it with no winner where it says so, and leave a game already over as it ended', async (): Promise<void> => {
    const { game, shu, turn, wei } = await setUp((game: Game): void =>
        defineObjectives(
          game,
          {
            id: 'the-end',
            condition: { type: 'year-reached', year: FIRST_YEAR + 2 },
            endsGame: { reason: 'time-up', winner: false },
          },
          {
            id: 'later',
            condition: { type: 'year-reached', year: FIRST_YEAR + 4 },
            endsGame: { reason: 'too-late' },
          }
        )
      ),
      results = over(game);

    assignAll(wei, game);
    assignAll(shu, game);
    turn();
    turn();

    // Both players reach the year: the first to be checked ends it, and the second changes nothing.
    expect(results).length(1);
    expect(results[0].reason()).equal('time-up');
    expect(results[0].winner()).null;

    turn();

    expect(results).length(1);
    expect(game.gameResult.get()!.reason()).equal('time-up');
    // Still completed, for the record.
    expect(statuses(game, wei)).eql({
      'the-end': 'complete',
      later: 'complete',
    });
  });
});

describe('an objective whose failure ends the game', (): void => {
  const HOLD: ObjectiveDefinition = {
    id: 'hold-until-dark',
    condition: { type: 'turn-reached', turn: 50 },
    failsWhen: { type: 'units-left', unit: 'Guard' },
    failureEndsGame: { reason: 'king-fallen' },
  };

  it('should end it with no winner, once its rules have been processed', async (): Promise<void> => {
    const { game, told, turn, unit, wei } = await setUp((game: Game): void =>
        defineObjectives(game, HOLD)
      ),
      guard = unit(wei, Guard, 1, 1);

    assignObjectives(wei, game, [HOLD.id]);
    turn(wei);

    expect(game.gameResult.get()).null;

    game.units.unregister(guard);
    turn(wei);

    expect(told.map(({ what }) => what)).eql(['failed:hold-until-dark']);
    expect(game.gameResult.get()).not.null;
    expect(game.gameResult.get()!.reason()).equal('king-fallen');
    expect(game.gameResult.get()!.winner()).null;
  });

  it('should end it even when a rule for the failure throws', async (): Promise<void> => {
    const { game, wei } = await setUp((game: Game): void =>
      defineObjectives(game, HOLD)
    );

    game.rules.register(
      new ObjectiveFailed(
        new Effect((): void => {
          throw new Error('a slip');
        })
      )
    );

    expect(() => assignObjectives(wei, game, [HOLD.id])).to.throw('a slip');
    expect(game.gameResult.get()).not.null;
  });
});
