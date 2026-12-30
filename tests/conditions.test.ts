import {
  assignObjectives,
  conditionTypes,
  defineObjectives,
  evaluateCondition,
  playerObjectivesOf,
  registerConditionType,
  registerObjectives,
} from '../objectives';
import { gameForLoad } from '@civ-clone/core-save-game/gameForLoad';
import setUp, {
  Bronze,
  FIRST_YEAR,
  Grain,
  Guard,
  Junk,
  Spearman,
  Writing,
  warnings,
} from './lib/setUp';
import CONDITION_TYPES, {
  ObjectiveConditionType,
  cityById,
  cityIdAt,
} from '../conditions';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import Game from '@civ-clone/core-game/Game';
import { ObjectiveCondition } from '../ObjectiveDefinition';
import Player from '@civ-clone/core-player/Player';
import PlayerTreasury from '@civ-clone/core-treasury/PlayerTreasury';
import { expect } from 'chai';

describe('the condition types', (): void => {
  it('should be the fifteen every game has', (): void => {
    expect(CONDITION_TYPES.map(({ name }) => name)).eql([
      'cities-owned',
      'city-held',
      'tiles-seen',
      'advance-known',
      'players-met',
      'year-reached',
      'gold-held',
      'units-owned',
      'units-left',
      'units-in-area',
      'turn-reached',
      'improvement-built',
      'all-of',
      'any-of',
      'counted',
    ]);
  });

  it('should be met by few enough units left, a player’s own or a civilization’s, for `units-left`', async (): Promise<void> => {
    const { game, shu, unit, wei } = await setUp(),
      read = (parameters: object, player: Player): number =>
        evaluateCondition({ type: 'units-left', ...parameters }, player, game)
          .current;

    // Nobody has any: none left.
    expect(read({}, wei)).equal(1);

    unit(wei, Spearman, 1, 1);

    const guard = unit(wei, Guard, 1, 1),
      junk = unit(wei, Junk, 2, 2);

    expect(read({}, wei)).equal(0);
    expect(read({}, shu)).equal(1);
    expect(read({ count: 2 }, wei)).equal(0);
    expect(read({ count: 3 }, wei)).equal(1);
    expect(read({ count: 3, civilization: 'Wei' }, shu)).equal(1);
    expect(read({ count: 2, civilization: 'Wei' }, shu)).equal(0);
    // A class and those that extend it.
    expect(read({ count: 1, unit: 'Spearman' }, wei)).equal(0);
    expect(read({ unit: 'Junk' }, wei)).equal(0);

    game.units.unregister(junk);
    game.units.unregister(guard);

    expect(read({ unit: 'Junk' }, wei)).equal(1);
    expect(read({ count: 1, civilization: 'Wei' }, shu)).equal(1);
  });

  it('should warn, once, of a `units-left` that names a civilization nobody is', async (): Promise<void> => {
    const { game, wei } = await setUp(),
      condition = { type: 'units-left', civilization: 'Yan' };

    expect(
      warnings((): void => {
        evaluateCondition(condition, wei, game);
        evaluateCondition(condition, wei, game);
      })
    ).length(1);
  });

  it('should count the player’s units inside the area, edges included, for `units-in-area`', async (): Promise<void> => {
    const { game, shu, unit, wei } = await setUp(),
      area = { x: 2, y: 3, width: 2, height: 2 },
      read = (parameters: object = {}, player: Player = wei) =>
        evaluateCondition(
          { type: 'units-in-area', area, ...parameters },
          player,
          game
        );

    unit(wei, Spearman, 2, 3);
    unit(wei, Junk, 3, 4);
    unit(wei, Spearman, 4, 4);
    unit(wei, Spearman, 2, 5);
    unit(wei, Spearman, 1, 3);
    unit(shu, Spearman, 2, 4);

    expect(read()).eql({ current: 2, target: 1 });
    expect(read({ count: 3 })).eql({ current: 2, target: 3 });
    expect(read({ unit: 'Spearman' }).current).equal(1);
    expect(read({}, shu).current).equal(1);
  });

  it('should read the turn for `turn-reached`, and cities with an improvement for `improvement-built`', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp(),
      before = game.turn.value(),
      reached = { type: 'turn-reached', turn: before + 2 };

    expect(evaluateCondition(reached, wei, game).current).equal(before);
    turn();
    turn();
    expect(evaluateCondition(reached, wei, game)).eql({
      current: before + 2,
      target: before + 2,
    });

    class Keep extends CityImprovement {}

    const built = { type: 'improvement-built', improvement: 'Keep' },
      ye = city(wei, 1, 1, 'Ye');

    expect(evaluateCondition(built, wei, game)).eql({ current: 0, target: 1 });
    game.cityImprovements.register(new Keep(ye, game.rules));
    expect(evaluateCondition(built, wei, game).current).equal(1);
  });

  it('should count a player’s cities, without those destroyed, for `cities-owned`', async (): Promise<void> => {
    const { city, game, shu, wei } = await setUp(),
      condition = { type: 'cities-owned', count: 2 };

    expect(evaluateCondition(condition, wei, game)).eql({
      current: 0,
      target: 2,
    });

    city(wei, 1, 1, 'Luoyang');
    city(shu, 5, 5, 'Chengdu');

    const second = city(wei, 3, 3, 'Xuchang');

    expect(evaluateCondition(condition, wei, game)).eql({
      current: 2,
      target: 2,
    });
    expect(evaluateCondition(condition, shu, game).current).equal(1);

    second.destroy(null);

    expect(evaluateCondition(condition, wei, game).current).equal(1);
  });

  it('should ask whether the player holds that very city, by its id, whatever it is called, for `city-held`', async (): Promise<void> => {
    const { city, game, shu, wei, wu } = await setUp(),
      ye = city(shu, 4, 2, 'Ye'),
      elsewhere = city(wei, 6, 6, 'Luoyang'),
      held = { type: 'city-held', city: ye.id() },
      read = (player: Player): number =>
        evaluateCondition(held, player, game).current;

    expect(cityIdAt(game, { x: 4, y: 2 })).equal(ye.id());
    expect(cityIdAt(game, { x: 0, y: 7 })).null;
    expect(cityById(game, ye.id()) === ye).true;
    expect(evaluateCondition(held, shu, game)).eql({ current: 1, target: 1 });
    expect(read(wei)).equal(0);

    // Calling another city by its name gets nobody anywhere, and nor does renaming it away.
    elsewhere.setName('Ye');
    ye.setName('Nowhere');

    expect([read(wei), read(shu)]).eql([0, 1]);

    // Taken by a third player, it is theirs: not the loser's, and not the one's who wanted it.
    ye.capture(wu);

    expect([read(wei), read(shu), read(wu)]).eql([0, 0, 1]);

    ye.capture(wei);

    expect([read(wei), read(shu), read(wu)]).eql([1, 0, 0]);
  });

  it('should not be met by a city that has been destroyed, nor by another founded where it stood, for `city-held`', async (): Promise<void> => {
    const { city, game, shu, wei } = await setUp(),
      ye = city(shu, 4, 2, 'Ye'),
      held = { type: 'city-held', city: ye.id() },
      heldOrGone = { ...held, orDestroyed: true },
      read = (condition: ObjectiveCondition, player: Player): number =>
        evaluateCondition(condition, player, game).current;

    // Standing, and someone else's: `orDestroyed` changes nothing yet.
    expect([read(held, wei), read(heldOrGone, wei)]).eql([0, 0]);
    expect([read(held, shu), read(heldOrGone, shu)]).eql([1, 1]);

    ye.destroy(wei);

    // Gone: nobody holds it, its last holder included, and that is enough only where the condition says so.
    expect(ye.player() === shu).true;
    expect([read(held, wei), read(held, shu)]).eql([0, 0]);
    expect([read(heldOrGone, wei), read(heldOrGone, shu)]).eql([1, 1]);

    // Another city on the same tile, under the same name, and the player's own: a different city.
    const again = city(wei, 4, 2, 'Ye');

    expect(again.id()).not.equal(ye.id());
    expect(game.cities.getByTile(again.tile()) === again).true;
    // The tile's first city is still the one it names.
    expect(cityIdAt(game, { x: 4, y: 2 })).equal(ye.id());
    expect([read(held, wei), read(held, shu)]).eql([0, 0]);
    // Met by the destruction, it stays met, whatever becomes of the tile.
    expect([read(heldOrGone, wei), read(heldOrGone, shu)]).eql([1, 1]);

    again.capture(shu);

    expect([read(held, wei), read(held, shu)]).eql([0, 0]);
    expect(read({ type: 'city-held', city: again.id() }, shu)).equal(1);
  });

  it('should read a `city-held` whose id is no city’s as not met, warning once for each id and never throwing', async (): Promise<void> => {
    const { city, game, turn, wei } = await setUp((game: Game): void =>
      defineObjectives(game, {
        id: 'take-nowhere',
        condition: {
          type: 'any-of',
          conditions: [
            { type: 'city-held', city: 'City-nowhere' },
            { type: 'city-held', city: 'City-nowhere', orDestroyed: true },
          ],
        },
      })
    );

    city(wei, 1, 1, 'Ye');

    const warned = warnings((): void => {
      assignObjectives(wei, game, ['take-nowhere']);
      turn();
      turn();
      // What a client is sent says nothing more of it.
      expect(playerObjectivesOf(wei, game)[0].progress).eql({
        current: 0,
        target: 1,
      });
      expect(
        evaluateCondition({ type: 'city-held', city: 'City-other' }, wei, game)
      ).eql({ current: 0, target: 1 });
      evaluateCondition({ type: 'city-held', city: 'City-other' }, wei, game);
    });

    expect(warned).length(2);
    expect(warned[0]).match(/no city in this game has the id 'City-nowhere'/);
    expect(warned[1]).match(/no city in this game has the id 'City-other'/);
  });

  it('should count the tiles a player has seen, for `tiles-seen`', async (): Promise<void> => {
    const { game, see, shu, wei } = await setUp(),
      condition = { type: 'tiles-seen', count: 30 };

    expect(evaluateCondition(condition, wei, game)).eql({
      current: 0,
      target: 30,
    });

    see(wei, 12);
    see(shu, 40);

    expect(evaluateCondition(condition, wei, game).current).equal(12);
    expect(evaluateCondition(condition, shu, game).current).equal(40);
  });

  it('should find an advance by its class name, for `advance-known`', async (): Promise<void> => {
    const { game, learn, shu, wei } = await setUp(),
      condition = { type: 'advance-known', advance: 'Writing' };

    learn(wei, Bronze);
    learn(shu, Writing);

    expect(evaluateCondition(condition, wei, game)).eql({
      current: 0,
      target: 1,
    });
    expect(evaluateCondition(condition, shu, game)).eql({
      current: 1,
      target: 1,
    });
  });

  it('should count the other players a player has met, or find one by civilization, for `players-met`', async (): Promise<void> => {
    const { game, meet, shu, wei, wu } = await setUp(),
      two = { type: 'players-met', count: 2 },
      metWu = { type: 'players-met', civilization: 'Wu' };

    expect(evaluateCondition(two, wei, game)).eql({ current: 0, target: 2 });

    meet(wei, shu);
    // Twice is still one player met.
    meet(shu, wei);

    expect(evaluateCondition(two, wei, game).current).equal(1);
    expect(evaluateCondition(metWu, wei, game)).eql({ current: 0, target: 1 });

    meet(wu, wei);

    expect(evaluateCondition(two, wei, game).current).equal(2);
    expect(evaluateCondition(metWu, wei, game).current).equal(1);
    // Shu has met Wei alone.
    expect(evaluateCondition(two, shu, game).current).equal(1);
    expect(evaluateCondition(metWu, shu, game).current).equal(0);
  });

  it('should read the year of the turn, for `year-reached`', async (): Promise<void> => {
    const { game, turn, wei } = await setUp(),
      condition = { type: 'year-reached', year: FIRST_YEAR + 4 };

    turn();

    expect(evaluateCondition(condition, wei, game)).eql({
      current: FIRST_YEAR,
      target: FIRST_YEAR + 4,
    });

    turn();
    turn();

    expect(evaluateCondition(condition, wei, game).current).equal(
      FIRST_YEAR + 4
    );
  });

  it('should read the player’s treasury, for `gold-held`', async (): Promise<void> => {
    const { game, gold, shu, wei } = await setUp(),
      condition = { type: 'gold-held', count: 150 };

    gold(wei).add(120);
    gold(shu).add(200);

    expect(evaluateCondition(condition, wei, game)).eql({
      current: 120,
      target: 150,
    });
    expect(evaluateCondition(condition, shu, game).current).equal(200);
  });

  it('should read the treasury of the yield it was told holds gold, of a player with several', async (): Promise<void> => {
    const withGrain = (game: Game, player: Player): void => {
        const grain = new PlayerTreasury(
          player,
          Grain,
          game.cityBuilds,
          game.rules
        );

        grain.add(999);
        game.playerTreasuries.register(grain);
      },
      condition = { type: 'gold-held', count: 150 },
      untold = await setUp(),
      told = await setUp(undefined, { gold: Grain });

    withGrain(untold.game, untold.wei);
    withGrain(told.game, told.wei);
    untold.gold(untold.wei).add(500);

    // Which of the two is gold was never said: none of it counts, and that is said once.
    expect(
      warnings((): void => {
        expect(
          evaluateCondition(condition, untold.wei, untold.game).current
        ).equal(0);
        evaluateCondition(condition, untold.wei, untold.game);
      })
    )
      .length(1)
      .and.satisfy(([warned]: string[]) =>
        /more than one treasury/.test(warned)
      );

    expect(evaluateCondition(condition, told.wei, told.game).current).equal(
      999
    );
  });

  it('should count units of a class, and of those that extend it, for `units-owned`', async (): Promise<void> => {
    const { game, shu, unit, wei } = await setUp(),
      spearmen = { type: 'units-owned', unit: 'Spearman', count: 3 },
      aJunk = { type: 'units-owned', unit: 'Junk' };

    unit(wei, Spearman);
    unit(wei, Guard);
    unit(wei, Junk);
    unit(shu, Spearman);

    expect(evaluateCondition(spearmen, wei, game)).eql({
      current: 2,
      target: 3,
    });
    expect(evaluateCondition(aJunk, wei, game)).eql({ current: 1, target: 1 });
    expect(evaluateCondition(aJunk, shu, game).current).equal(0);
    expect(
      evaluateCondition({ type: 'units-owned', unit: 'Guard' }, wei, game)
        .current
    ).equal(1);
  });

  it('should count how many of its conditions are met, for `all-of`, and ask for one, for `any-of`', async (): Promise<void> => {
    const { city, game, learn, wei } = await setUp(),
      conditions = [
        { type: 'cities-owned', count: 1 },
        { type: 'advance-known', advance: 'Writing' },
        {
          type: 'any-of',
          conditions: [
            { type: 'gold-held', count: 1000 },
            { type: 'test:city-at', at: { x: 5, y: 5 } },
          ],
        },
      ],
      all = { type: 'all-of', conditions },
      any = { type: 'any-of', conditions };

    expect(evaluateCondition(all, wei, game)).eql({ current: 0, target: 3 });
    expect(evaluateCondition(any, wei, game)).eql({ current: 0, target: 1 });

    city(wei, 2, 2, 'Luoyang');

    expect(evaluateCondition(all, wei, game)).eql({ current: 1, target: 3 });
    expect(evaluateCondition(any, wei, game)).eql({ current: 1, target: 1 });

    learn(wei, Writing);
    city(wei, 5, 5, 'Ye');

    expect(evaluateCondition(all, wei, game)).eql({ current: 3, target: 3 });
  });

  it('should read a player with no world, research, treasury or civilization as having nothing, without throwing', async (): Promise<void> => {
    const { city, game, shu } = await setUp(),
      nobody = new Player(game.rules),
      ye = city(shu, 1, 1, 'Ye');

    expect(
      warnings((): void => {
        CONDITION_TYPES.forEach(({ name }): void => {
          const { current, target } = evaluateCondition(
            {
              type: name,
              count: 1,
              city: ye.id(),
              target: 1,
              advance: 'Writing',
              unit: 'Junk',
              year: 5000,
              turn: 5000,
              area: { x: 0, y: 0, width: 8, height: 8 },
              improvement: 'Keep',
              conditions: [{ type: 'gold-held', count: 1 }],
            },
            nobody,
            game
          );

          expect(current, name).equal(
            // They have no units, which is what `units-left` asks for.
            ({ 'year-reached': 200, 'units-left': 1 } as any)[name] ?? 0
          );
          expect(target, name).above(0);
        });
      })
    ).eql([]);
  });
});

describe('a condition type of another package’s', (): void => {
  const populous: ObjectiveConditionType = {
    name: 'citizens',
    check: ({ count }): string[] =>
      Number.isInteger(count) ? [] : ['needs `count`, a whole number'],
    evaluate: ({ count }) => ({
      current: 7,
      target: count as number,
    }),
  };

  it('should be registered in a game, and read as the built-in ones are', async (): Promise<void> => {
    const { game, wei } = await setUp();

    registerConditionType(game, populous);

    expect(conditionTypes(game).map(({ name }) => name)).include('citizens');
    expect(evaluateCondition({ type: 'citizens', count: 10 }, wei, game)).eql({
      current: 7,
      target: 10,
    });

    // A definition can name it, and its own check is asked.
    defineObjectives(game, {
      id: 'grow',
      condition: { type: 'citizens', count: 10 },
    });
    expect(() =>
      defineObjectives(game, {
        id: 'grow-more',
        condition: { type: 'citizens' },
      })
    ).throw(
      /the objective 'grow-more': its condition \(citizens\) needs `count`, a whole number/
    );
  });

  // As a plugin writes it: a literal, made anew each time its registration runs.
  const mine = (current: number = 7): ObjectiveConditionType => ({
    name: 'my-plugin:citizens',
    evaluate: ({ count }) => ({ current, target: count as number }),
  });

  it('should keep the first type of a name, without a word, when its name is registered again', async (): Promise<void> => {
    const { game, wei } = await setUp(),
      read = (type: string) =>
        evaluateCondition({ type, count: 9 }, wei, game).current;

    registerConditionType(game, mine());
    // The same registration again, and another type under the name: neither throws, and the first is kept.
    registerConditionType(game, [mine(), mine(8)]);

    expect(
      conditionTypes(game).filter(({ name }) => name === 'my-plugin:citizens')
    ).length(1);
    expect(read('my-plugin:citizens')).equal(7);

    // A built-in name is kept as it is too.
    registerConditionType(game, { ...mine(100), name: 'cities-owned' });

    expect(read('cities-owned')).equal(0);
  });

  it('should take a name from the type that has it when told to replace it, in that game alone', async (): Promise<void> => {
    const { game, wei } = await setUp((game: Game): void =>
        registerConditionType(game, mine())
      ),
      loaded = gameForLoad(game);

    registerObjectives(loaded);
    registerConditionType(loaded, mine(8), { replace: true });
    registerConditionType(
      loaded,
      { ...mine(100), name: 'cities-owned' },
      {
        replace: true,
      }
    );

    const read = (type: string, of: Game) =>
      evaluateCondition({ type, count: 9 }, wei, of).current;

    expect(read('my-plugin:citizens', loaded)).equal(8);
    expect(read('cities-owned', loaded)).equal(100);
    // The game it was made from has its own, as they were.
    expect(read('my-plugin:citizens', game)).equal(7);
    expect(read('cities-owned', game)).equal(0);

    // And a game made from one that replaced a type starts with the replacement.
    const again = gameForLoad(loaded);

    registerObjectives(again);

    expect(
      conditionTypes(again)
        .find(({ name }) => name === 'cities-owned')!
        .evaluate({ type: 'cities-owned' }, {} as any).current
    ).equal(100);
  });

  it('should be refused a name that isn’t one, or no name or no way to be read', async (): Promise<void> => {
    const { game } = await setUp();

    expect(() =>
      registerConditionType(game, { ...populous, name: 'Citizens!' })
    ).throw(TypeError, /lower-case words/);
    expect(() => registerConditionType(game, { name: 'nothing' } as any)).throw(
      TypeError,
      /`evaluate`/
    );
  });

  it('should be read as not met, and warned of once, when it throws or answers with no number, or isn’t there', async (): Promise<void> => {
    const { game, wei } = await setUp();

    registerConditionType(game, [
      {
        name: 'broken',
        evaluate: () => {
          throw new Error('no such registry');
        },
      },
      {
        name: 'vague',
        evaluate: () => ({ current: NaN, target: 1 }),
      },
    ]);

    const warned = warnings((): void => {
      ['broken', 'vague', 'missing'].forEach((type): void => {
        expect(evaluateCondition({ type }, wei, game), type).eql({
          current: 0,
          target: 1,
        });
        // A second time says nothing more.
        evaluateCondition({ type }, wei, game);
      });
    });

    expect(warned).length(3);
    expect(warned[0]).match(/'broken' couldn't be read.*no such registry/);
    expect(warned[1]).match(/'vague' couldn't be read.*NaN of 1/);
    expect(warned[2]).match(/no condition type 'missing' is registered/);
  });
});
