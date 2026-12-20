import type { DiceProfileId } from '~/models/Dice';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { useDiceRoller } from './useDiceRoller';

const draw = vi.hoisted(() => vi.fn());
vi.mock('~/utils/dice-rng', () => ({ cryptoRNG: draw, randomOrgRNG: draw }));

beforeEach(() => {
  vi.stubGlobal('ref', ref);
  vi.stubGlobal('computed', computed);
  draw.mockResolvedValue(1);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const roll = async (roller: ReturnType<typeof useDiceRoller>, expression: string, profileId: DiceProfileId = 'none') => {
  roller.expression.value = expression;
  roller.profileId.value = profileId;
  expect(await roller.roll()).toBe(true);
  return roller.result.value;
};

describe('useDiceRoller history navigation', () => {
  it('starts Up at the older roll, stops there and restores the original draft and profile past the newest', async () => {
    const roller = useDiceRoller();
    const first = await roll(roller, '1d4', 'dnd5e');
    const second = await roll(roller, '1d6');
    roller.expression.value = '  nd 2d6 +  ';
    roller.profileId.value = 'nimble5e';
    expect(await roller.roll()).toBe(false);
    expect(roller.error.value).toBeTruthy();
    expect(roller.history.value).toHaveLength(2);

    expect(roller.showPrevious()).toBe(true);
    expect(roller.result.value).toBe(first);
    expect(roller.expression.value).toBe('1d4');
    expect(roller.profileId.value).toBe('dnd5e');
    expect(roller.error.value).toBeUndefined();
    roller.showPrevious();
    expect(roller.result.value).toBe(first);
    expect(roller.showNext()).toBe(true);
    expect(roller.result.value).toBe(second);
    expect(roller.profileId.value).toBe('none');
    roller.expression.value = '1d6+';
    expect(await roller.roll()).toBe(false);
    expect(roller.showNext()).toBe(false);
    expect(roller.expression.value).toBe('  nd 2d6 +  ');
    expect(roller.profileId.value).toBe('nimble5e');
    expect(roller.result.value).toBeUndefined();
    expect(roller.error.value).toBeUndefined();
    roller.expression.value = 'new draft';
    expect(roller.showNext()).toBe(false);
    expect(roller.expression.value).toBe('new draft');
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('abandons a walk for a saved choice and returns to that choice after visiting the newest roll', async () => {
    const roller = useDiceRoller();
    await roll(roller, '1d4');
    const newest = await roll(roller, '1d6', 'dnd5e');
    roller.expression.value = 'nd 2d6';
    roller.profileId.value = 'nimble5e';
    roller.showPrevious();
    expect(roller.expression.value).toBe('1d4');
    roller.loadDraft({ expression: '1d20a', profileId: 'dnd5e' });
    const expectSaved = () => {
      expect(roller.expression.value).toBe('1d20a');
      expect(roller.profileId.value).toBe('dnd5e');
      expect(roller.result.value).toBeUndefined();
      expect(roller.error.value).toBeUndefined();
    };
    roller.showNext();
    expectSaved();
    roller.showPrevious();
    expect(roller.result.value).toBe(newest);
    roller.showNext();
    expectSaved();
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('moves from the exact selected occurrence without replacing the empty parked draft or rerolling', async () => {
    const roller = useDiceRoller();
    draw.mockResolvedValueOnce(2).mockResolvedValueOnce(4).mockResolvedValueOnce(6);
    const oldest = await roll(roller, '1d6', 'dnd5e');
    const middle = await roll(roller, '1d6');
    const newest = await roll(roller, '1d6', 'dnd5e');
    roller.expression.value = '';
    roller.profileId.value = 'nimble5e';
    roller.showPrevious();
    expect(roller.result.value).toBe(middle);
    roller.expression.value = '1d6+';
    expect(await roller.roll()).toBe(false);
    expect(roller.showHistoryEntry(2)).toBe(true);
    expect(roller.error.value).toBeUndefined();
    expect(roller.result.value).toBe(oldest);
    expect(roller.profileId.value).toBe('dnd5e');
    expect(roller.expression.value).toBe('1d6');
    expect(roller.loadDraft(undefined)).toBe(false);
    expect(roller.showHistoryEntry(3)).toBe(false);
    expect(roller.result.value).toBe(oldest);
    roller.showNext();
    expect(roller.result.value).toBe(middle);
    expect(roller.profileId.value).toBe('none');
    roller.showNext();
    expect(roller.result.value).toBe(newest);
    roller.showNext();
    expect(roller.expression.value).toBe('');
    expect(roller.profileId.value).toBe('nimble5e');
    expect(draw).toHaveBeenCalledTimes(3);
  });

  it('leaves input and errors alone with empty history until a saved choice is loaded', async () => {
    const roller = useDiceRoller();
    roller.expression.value = '1d6+';
    roller.profileId.value = 'nimble5e';
    expect(await roller.roll()).toBe(false);
    const error = roller.error.value;
    expect(roller.showPrevious()).toBe(false);
    expect(roller.showNext()).toBe(false);
    expect(roller.expression.value).toBe('1d6+');
    expect(roller.profileId.value).toBe('nimble5e');
    expect(roller.error.value).toBe(error);
    roller.loadDraft({ expression: '2d6', profileId: 'none' });
    expect(roller.error.value).toBeUndefined();
  });

  it('ends a walk on a successful roll and keeps only the latest 50 results with their original profiles', async () => {
    const roller = useDiceRoller();
    for (let i = 1; i <= 50; i++)
      await roll(roller, String(i), i % 2 ? 'none' : 'nimble5e');
    roller.expression.value = 'discard me';
    roller.showHistoryEntry(12);
    const pending = roll(roller, '51', 'dnd5e');
    roller.profileId.value = 'none';
    const newest = await pending;
    expect(roller.history.value).toHaveLength(50);
    expect(roller.history.value[0]).toEqual({ result: newest, profileId: 'dnd5e' });
    expect(roller.history.value.at(-1)).toMatchObject({ result: { expression: '2' }, profileId: 'nimble5e' });
    roller.expression.value = 'keep me';
    roller.showPrevious();
    expect(roller.expression.value).toBe('50');
    roller.showNext();
    expect(roller.result.value).toBe(newest);
    roller.showNext();
    expect(roller.expression.value).toBe('keep me');
  });
});
