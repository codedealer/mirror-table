import type { DiceRollerMacro } from '~/models/Dice';
import type { Profile } from '~/models/types';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { createDiceRollerMacroAdapter, sanitizeDiceRollerMacros, useDiceRollerMacros, validateDiceMacroExpression } from './useDiceRollerMacros';

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('dice roller macros', () => {
  vi.stubGlobal('ref', ref);
  vi.stubGlobal('computed', computed);
  vi.stubGlobal('onMounted', () => undefined);
  it('wires normal rollers to the user store while injected adapters take precedence', async () => {
    const saved: DiceRollerMacro[][] = [];
    const userStore = {
      user: { uid: 'user-1' },
      profile: { settings: { driveFolderId: '', searchFolderId: '' } } as Profile,
      isAuthResolved: true,
      updateDiceRollerSavedMacros: (macros: DiceRollerMacro[]) => {
        saved.push(macros);
      },
    };
    const explicit = { save: vi.fn() };
    expect(createDiceRollerMacroAdapter(explicit, userStore)).toBe(explicit);

    const adapter = createDiceRollerMacroAdapter(undefined, userStore);
    const macros: DiceRollerMacro[] = [{ id: 'macro-1', expression: '1d6', profileId: 'none', createdAt: 1 }];
    await adapter!.save(macros);
    expect(await adapter!.load!()).toEqual([]);
    expect(saved).toEqual([macros]);
  });

  it('keeps auth-pending saves in loading state before eventual macro hydration', async () => {
    const userStore: {
      user: { uid: string } | null;
      profile: Profile | null;
      isAuthResolved: boolean;
      updateDiceRollerSavedMacros: (macros: DiceRollerMacro[]) => void;
    } = {
      user: null,
      profile: null,
      isAuthResolved: false,
      updateDiceRollerSavedMacros: vi.fn(),
    };
    const adapter = createDiceRollerMacroAdapter(undefined, userStore)!;
    const roller = useDiceRollerMacros(adapter);

    await roller.reload();
    expect(roller.macros.value).toEqual([]);
    expect(roller.error.value).toBeUndefined();
    expect(await roller.save('1d6', 'none')).toBeUndefined();
    expect(roller.error.value).toContain('still loading');
    expect(roller.error.value).not.toContain('sign in');
    expect(userStore.updateDiceRollerSavedMacros).not.toHaveBeenCalled();

    userStore.isAuthResolved = true;
    userStore.user = { uid: 'user-1' };
    userStore.profile = { settings: { driveFolderId: '', searchFolderId: '', diceRoller: { savedMacros: [{ id: 'macro-1', expression: '1d6', profileId: 'none', createdAt: 1 }] } } } as Profile;
    await roller.reload();
    expect(roller.macros.value).toMatchObject([{ id: 'macro-1', expression: '1d6' }]);
    expect(roller.error.value).toBeUndefined();
  });

  it('reports unavailable after auth resolves without a signed-in user', async () => {
    const userStore = {
      user: null,
      profile: null,
      isAuthResolved: false,
      updateDiceRollerSavedMacros: vi.fn(),
    };
    const adapter = createDiceRollerMacroAdapter(undefined, userStore)!;
    const roller = useDiceRollerMacros(adapter);

    await roller.reload();
    expect(roller.error.value).toBeUndefined();

    userStore.isAuthResolved = true;
    await roller.reload();
    expect(roller.error.value).toContain('Please sign in');
  });

  it('validates profile-specific intent without rolling', () => {
    expect(validateDiceMacroExpression('1d20a', 'none')).toContain('D&D 5e');
    expect(validateDiceMacroExpression('1d20a', 'dnd5e')).toBeUndefined();
    expect(validateDiceMacroExpression('nd 2d6', 'nimble5e')).toBeUndefined();
  });

  it('finds nested unresolved intent and names its owning profile', () => {
    expect(validateDiceMacroExpression('1d6 + 1d20a', 'none')).toContain('D&D 5e');
    expect(validateDiceMacroExpression('1d20d + 1d6', 'none')).toContain('D&D 5e');
  });

  it('sanitizes malformed persisted entries and enforces the cap', () => {
    const valid = Array.from({ length: 25 }, (_, index) => ({
      id: String(index),
      expression: `1d${index + 2}`,
      profileId: 'none' as const,
      createdAt: index,
    }));
    expect(sanitizeDiceRollerMacros([{ id: 'bad', expression: '', profileId: 'none', createdAt: 0 }, ...valid])).toHaveLength(20);
    expect(sanitizeDiceRollerMacros(valid)[0]).toMatchObject({ id: '0', expression: '1d2' });
  });

  it('deduplicates persisted entries on read by canonical expression and profile', () => {
    const older: DiceRollerMacro = { id: 'a', expression: '1d20 + 5', profileId: 'none', createdAt: 10, lastUsedAt: 20 };
    const newest: DiceRollerMacro = { id: 'b', expression: '1d20   + 5', profileId: 'none', createdAt: 5, lastUsedAt: 99 };
    const otherProfile: DiceRollerMacro = { id: 'c', expression: '1d20+5', profileId: 'dnd5e', createdAt: 7 };
    const untouched: DiceRollerMacro = { id: 'd', expression: '2d6', profileId: 'none', createdAt: 3 };
    const sanitized = sanitizeDiceRollerMacros([older, newest, otherProfile, untouched]);
    // Most recently used copy wins (lastUsedAt 99 beats 20); whitespace is
    // canonicalized; the same expression under a different profile is distinct.
    expect(sanitized).toEqual([newest, otherProfile, untouched]);
    // Falls back to createdAt when neither copy was used; the greatest
    // timestamp wins, and ties keep the earliest occurrence in the persisted
    // order (here 'x' precedes 'z' with the same createdAt).
    expect(sanitizeDiceRollerMacros([
      { id: 'x', expression: '1d6', profileId: 'none', createdAt: 4 },
      { id: 'y', expression: '1d6', profileId: 'none', createdAt: 2 },
      { id: 'z', expression: '1d6', profileId: 'none', createdAt: 4 },
    ])).toEqual([{ id: 'x', expression: '1d6', profileId: 'none', createdAt: 4 }]);
    // Deduplication happens before the cap, so duplicates cannot consume slots.
    const capped = sanitizeDiceRollerMacros([
      ...Array.from({ length: 25 }, (_, index) => ({ id: `dup-${index}`, expression: '1d8', profileId: 'none' as const, createdAt: index })),
      ...Array.from({ length: 20 }, (_, index) => ({ id: `unique-${index}`, expression: `nd ${index + 1}d6`, profileId: 'nimble5e' as const, createdAt: index })),
    ]);
    expect(capped).toHaveLength(20);
    expect(capped.filter(item => item.expression === '1d8')).toHaveLength(1);
  });

  it('keeps the winning spelling and first slot before the cap, cleaning persistence only on a change', async () => {
    const winner: DiceRollerMacro = { id: 'win', label: 'Damage', expression: '2d6  + 3', profileId: 'none', createdAt: 1, lastUsedAt: 12 };
    const other: DiceRollerMacro = { id: 'other', expression: '2d6+3', profileId: 'dnd5e', createdAt: 9 };
    const fillers = Array.from({ length: 18 }, (_, i) => ({ ...other, id: `f${i}`, expression: String(i) }));
    const save = vi.fn();
    const roller = useDiceRollerMacros({
      load: () => [
        { ...winner, id: 'old', expression: '2d6+3', lastUsedAt: 3 },
        other,
        ...fillers,
        { ...winner, expression: ` ${winner.expression} ` },
        { ...winner, id: 'tie', expression: '2d6 +3', createdAt: 12, lastUsedAt: undefined },
      ],
      save,
    });
    await roller.reload();
    expect(roller.macros.value).toEqual([winner, other, ...fillers]);
    expect(await roller.save('2d6+ 3', 'none', 'Replacement')).toEqual(winner);
    expect(roller.find('2d6 + 3', 'nimble5e')).toBeUndefined();
    expect(await roller.save('1d4', 'none')).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
    expect(await roller.toggle('2d6 + 3', 'dnd5e')).toBe(true);
    expect(save).toHaveBeenCalledWith([winner, ...fillers]);
  });

  it('matches ordered parser nodes, not equivalent rolls or expanded intent', async () => {
    const roller = useDiceRollerMacros();
    const saved = await roller.save('2d6+3', 'none');
    expect(saved).toBeDefined();
    expect(roller.find('raw: (2d6 + 3)', 'none')).toEqual(saved);
    expect(roller.find('3+2d6', 'none')).toBeUndefined();
    await roller.save('2d6', 'none');
    expect(roller.find('1d6+1d6', 'none')).toBeUndefined();
    await roller.save('1d20a', 'dnd5e');
    expect(roller.find('1d20a1', 'dnd5e')).toBeDefined();
    expect(roller.find('2d20kh1', 'dnd5e')).toBeUndefined();
    await roller.save('2d20k1', 'dnd5e');
    expect(roller.find('2d20kh1', 'dnd5e')).toBeDefined();
    expect(roller.find('2d20kl1', 'dnd5e')).toBeUndefined();
    expect(await roller.save('1d20a', 'none')).toBeUndefined();
    expect(roller.error.value).toContain('D&D 5e');
  });

  it('keeps legacy records removable by ID without matching invalid drafts', async () => {
    const legacy: DiceRollerMacro = { id: 'legacy', expression: '2d6  +', profileId: 'none', createdAt: 3 };
    const other: DiceRollerMacro = { ...legacy, id: 'other', profileId: 'nimble5e' };
    const save = vi.fn();
    const roller = useDiceRollerMacros({ save }, [legacy, { ...legacy, id: 'dup', expression: '2d6 +' }, other]);
    expect(roller.macros.value).toEqual([legacy, other]);
    expect(roller.find('2d6 +', 'none')).toBeUndefined();
    expect(roller.error.value).toBeUndefined();
    expect(await roller.toggle('2d6 +', 'none')).toBe(false);
    expect(save).not.toHaveBeenCalled();
    await roller.remove(legacy.id);
    expect(save).toHaveBeenCalledWith([other]);
  });

  it('rolls back a history removal, rebases a queued save and retries only the intended profile', async () => {
    const first: DiceRollerMacro = { id: 'a', expression: '2d6 + 3', profileId: 'none', createdAt: 1 };
    const other: DiceRollerMacro = { ...first, id: 'b', expression: '2d6+ 3', profileId: 'dnd5e' };
    const save = vi.fn().mockRejectedValueOnce(new Error('offline'));
    const roller = useDiceRollerMacros({ load: () => [first, other], save });
    await roller.reload();
    const entry = { result: { expression: '2d6+3' }, profileId: 'none' as const };
    const removal = roller.toggleHistory(entry);
    expect(roller.find('2d6+3', 'none')).toBeUndefined();
    expect(roller.find('2d6+3', 'dnd5e')).toEqual(other);
    const queued = roller.save('1d4', 'none');
    expect(await removal).toBe(false);
    const added = await queued;
    expect(added).toBeDefined();
    expect(roller.find('2d6+3', 'none')).toEqual(first);
    expect(save).toHaveBeenLastCalledWith([added, first, other]);
    expect(await roller.toggleHistory(entry)).toBe(true);
    expect(roller.macros.value).toEqual([added, other]);
    expect(save).toHaveBeenLastCalledWith([added, other]);
  });

  it.each([
    { expression: '2d6+3', saved: true },
    { expression: '1d8', saved: false },
  ])('rechecks a queued $expression history save when a failed removal restores a full list', async ({ expression, saved }) => {
    const original: DiceRollerMacro = { id: 'a', label: 'Damage', expression: '2d6 + 3', profileId: 'none', createdAt: 1, lastUsedAt: 2 };
    const other: DiceRollerMacro = { ...original, id: 'b', profileId: 'dnd5e' };
    const fillers = Array.from({ length: 18 }, (_, i) => ({ ...other, id: `f${i}`, expression: String(i) }));
    const full = [original, ...fillers, other];
    const save = vi.fn().mockRejectedValueOnce(new Error('offline'));
    const roller = useDiceRollerMacros({ load: () => full, save });
    await roller.reload();
    const removal = roller.toggle('2d6+3', 'none');
    const queued = roller.toggleHistory({ result: { expression }, profileId: 'none' });
    expect(roller.find(expression, 'none')?.expression).toBe(expression);
    expect(await removal).toBe(false);
    expect(await queued).toBe(saved);
    expect(roller.macros.value).toEqual(full);
    expect(roller.find('2d6+3', 'none')).toEqual(original);
    expect(roller.find('2d6+3', 'dnd5e')).toEqual(other);
    expect(save).toHaveBeenCalledOnce();
  });

  it('rejects empty IDs and non-finite timestamps at the persistence boundary', () => {
    const valid: DiceRollerMacro = { id: 'ok', expression: '1d6', profileId: 'none', createdAt: 1 };
    expect(sanitizeDiceRollerMacros([
      { id: '', expression: '1d6', profileId: 'none', createdAt: 1 },
      { id: '   ', expression: '1d6', profileId: 'none', createdAt: 1 },
      { id: 'nan', expression: '1d6', profileId: 'none', createdAt: Number.NaN },
      { id: 'inf', expression: '1d6', profileId: 'none', createdAt: Number.POSITIVE_INFINITY },
      valid,
      // A non-finite lastUsedAt is normalized away, not treated as a failure.
      { id: 'stale-use', expression: '1d8', profileId: 'none', createdAt: 1, lastUsedAt: Number.NaN },
    ])).toEqual([valid, { id: 'stale-use', expression: '1d8', profileId: 'none', createdAt: 1 }]);
  });

  it('does not report saves as successful while auth/profile state is unavailable or loading', async () => {
    let resolveLoad!: (value: []) => void;
    let phaseLoading = true;
    let available = false;
    const writes: DiceRollerMacro[][] = [];
    const adapter = {
      load: () => phaseLoading
        ? new Promise<[]>((resolve) => { resolveLoad = resolve; })
        : available ? [] : { status: 'unavailable' as const, message: 'Profile is not ready' },
      save: (value: DiceRollerMacro[]) => {
        writes.push(value);
      },
    };
    const roller = useDiceRollerMacros(adapter);
    const reloadPromise = roller.reload();
    expect(await roller.save('1d6', 'none')).toBeUndefined();
    expect(roller.error.value).toContain('still loading');
    expect(writes).toHaveLength(0);

    phaseLoading = false;
    available = true;
    resolveLoad([]);
    await reloadPromise;
    expect(await roller.save('1d6', 'none')).toMatchObject({ expression: '1d6' });
    expect(writes).toHaveLength(1);

    available = false;
    await roller.reload();
    expect(roller.error.value).toContain('Profile is not ready');
    expect(await roller.save('1d8', 'none')).toBeUndefined();
    expect(writes).toHaveLength(1);
  });

  it('keeps a pending save successful across an ordinary profile snapshot', async () => {
    let resolveWrite!: () => void;
    let snapshot: DiceRollerMacro[] = [];
    const adapter = {
      load: () => snapshot,
      save: (value: DiceRollerMacro[]) => {
        snapshot = value;
        return new Promise<void>((resolve) => {
          resolveWrite = resolve;
        });
      },
    };
    const roller = useDiceRollerMacros(adapter);
    await roller.reload();

    const pendingSave = roller.save('1d6', 'none');
    // This models Firestore replacing profile.value with a new object after updateDoc.
    // The component watcher deliberately does not call reload for this snapshot-only change.
    snapshot = [...snapshot];
    resolveWrite();

    expect(await pendingSave).toMatchObject({ expression: '1d6' });
    expect(roller.error.value).toBeUndefined();
    expect(roller.macros.value).toMatchObject([{ expression: '1d6', profileId: 'none' }]);
  });

  it('rebases a rapid second save when the first persistence fails', async () => {
    let rejectFirst!: (error: Error) => void;
    let resolveSecond!: () => void;
    const writes: string[][] = [];
    const adapter = {
      save: (value: { expression: string }[]) => {
        writes.push(value.map(item => item.expression));
        if (writes.length === 1) {
          return new Promise<void>((_, reject) => {
            rejectFirst = reject;
          });
        }
        return new Promise<void>((resolve) => {
          resolveSecond = resolve;
        });
      },
    };
    const roller = useDiceRollerMacros(adapter);
    const first = roller.save('1d6', 'none');
    const second = roller.save('1d8', 'none');
    rejectFirst(new Error('first write failed'));
    await flush();
    expect(writes).toEqual([['1d6'], ['1d8']]);
    expect(roller.macros.value.map(item => item.expression)).toEqual(['1d8']);
    expect(roller.error.value).toBe('first write failed');
    resolveSecond();
    expect(await first).toBeUndefined();
    expect(await second).toMatchObject({ expression: '1d8' });
    expect(roller.error.value).toBe('first write failed');
    expect(roller.macros.value.map(item => item.expression)).toEqual(['1d8']);
  });

  it('rebases delete and rename operations after a failed save', async () => {
    let rejectFirst!: (error: Error) => void;
    let resolveSecond!: () => void;
    const existing: DiceRollerMacro = { id: 'old', expression: '1d4', profileId: 'none', createdAt: 1 };
    const writes: string[][] = [];
    const adapter = {
      save: (value: DiceRollerMacro[]) => {
        writes.push(value.map(item => item.label ?? item.expression));
        if (writes.length === 1) {
          return new Promise<void>((_, reject) => {
            rejectFirst = reject;
          });
        }
        return new Promise<void>((resolve) => {
          resolveSecond = resolve;
        });
      },
    };
    const roller = useDiceRollerMacros(adapter, [existing]);
    const failedSave = roller.save('1d6', 'none');
    const rename = roller.rename('old', 'kept');
    rejectFirst(new Error('nope'));
    await flush();
    expect(writes).toEqual([['1d6', '1d4'], ['kept']]);
    resolveSecond();
    expect(await failedSave).toBeUndefined();
    expect(await rename).toBe(true);
    expect(roller.macros.value).toMatchObject([{ id: 'old', label: 'kept' }]);
  });
});
