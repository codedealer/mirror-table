import type { WidgetLink } from '~/models/WidgetLink';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, reactive, ref } from 'vue';
import { WidgetNimbleGroupActorPlayerFactory, WidgetNimbleGroupFactory } from '~/models/NimbleGroup';
import { isWidgetTargetAvailable } from '~/models/WidgetLink';

const firestore = vi.hoisted(() => {
  const records = new Map<string, Record<string, unknown>>();
  const listeners = new Set<() => void>();
  const reference = (path: string) => ({ path, withConverter: () => reference(path) });
  const snapshot = ({ path }: { path: string }) => ({ exists: () => records.has(path), data: () => records.get(path) });
  return { records, listeners, reference, snapshot };
});

vi.mock('firebase/firestore', () => {
  const { records, listeners, reference, snapshot } = firestore;
  return {
    collection: (_db: unknown, ...parts: string[]) => reference(parts.join('/')),
    doc: (base: { path?: string }, ...parts: string[]) => reference([base.path, ...parts].filter(Boolean).join('/')),
    where: (field: string, _op: string, value: string) => ({ field, value }),
    query: ({ path }: { path: string }, filter: object) => ({ path, ...filter }),
    onSnapshot: (source: { path: string; field?: string; value?: string }, next: (result: unknown) => void) => {
      const emit = () => {
        const { path, field, value } = source;
        if (!field && !path.endsWith('/widgetLinks')) {
          next(snapshot(source));
          return;
        }
        const docs = Array.from(records).filter(([id, data]) => id.startsWith(`${path}/`) && (!field || data[field] === value));
        next({ docs: docs.map(([id]) => snapshot(reference(id))) });
      };
      listeners.add(emit);
      emit();
      return () => listeners.delete(emit);
    },
    runTransaction: async (_db: unknown, callback: (tx: object) => Promise<unknown>) => {
      const result = await callback({
        get: snapshot,
        set: ({ path }: { path: string }, data: WidgetLink) => records.set(path, data),
        delete: ({ path }: { path: string }) => records.delete(path),
      });
      listeners.forEach(emit => emit());
      return result;
    },
  };
});

const markdown = { assetId: 'asset', widgetId: 'm', kind: 'markdown' } as const;
const candela = { assetId: 'asset', widgetId: 'c', kind: 'candela-player' } as const;
const actor = { assetId: 'asset', widgetId: 'n', kind: 'nimble-actor', actorId: 'a' } as const;
const group = () => ({
  ...WidgetNimbleGroupFactory('file'),
  id: 'n',
  rank: 0,
  owner: 'alice',
  actors: ['a', 'b'].map(id => WidgetNimbleGroupActorPlayerFactory(id)),
});
const user = reactive({ user: { uid: 'alice' } });
const table = reactive({ mode: 'own' });
let scope: ReturnType<typeof effectScope>;
let store: ReturnType<typeof import('./widget-link-store')['useWidgetLinkStore']>;

describe('owner widget links', () => {
  beforeEach(async () => {
    scope = effectScope();
    user.user.uid = 'alice';
    table.mode = 'own';
    vi.stubGlobal('defineStore', (_id: string, setup: () => unknown) => setup);
    vi.stubGlobal('useNuxtApp', () => ({ $db: {} }));
    vi.stubGlobal('useUserStore', () => user);
    vi.stubGlobal('useTableStore', () => table);
    firestore.records.clear();
    for (const owner of ['alice', 'bob']) {
      for (const { widgetId: id, kind: template } of [markdown, candela]) {
        firestore.records.set(`users/${owner}/widgets/${id}`, { owner, id, template });
      }
    }
    firestore.records.set('users/alice/widgets/n', group());
    const { useWidgetLinkStore } = await import('./widget-link-store');
    store = scope.run(() => useWidgetLinkStore())!;
  });

  afterEach(() => {
    scope.stop();
    vi.unstubAllGlobals();
    expect(firestore.listeners.size).toBe(0);
  });

  it('only watches cross-asset links while the picker is open', async () => {
    const open = ref(false);
    const { data } = scope.run(() => store.pickerLinks(() => open.value))!;
    expect(firestore.listeners.size).toBe(0);
    await store.create(markdown);
    open.value = true;
    expect(data.value).toEqual([markdown]);
    const other = { ...actor, assetId: 'other' };
    await store.create(other);
    expect(data.value).toEqual([markdown, other]);
    open.value = false;
    expect(data.value).toBeUndefined();
    expect(firestore.listeners.size).toBe(0);
  });

  it('observes multiple links by asset and resolves distinct actors within and across groups', async () => {
    const asset = ref('asset');
    const list = scope.run(() => store.byAsset(asset))!.data;
    const target = ref<WidgetLink>(markdown);
    const result = scope.run(() => store.byTarget(target))!.data;
    expect(result.value).toBeNull();
    const sibling = { ...actor, actorId: 'b' };
    const other = { ...actor, widgetId: 'other', assetId: 'second' };
    firestore.records.set('users/alice/widgets/other', { ...group(), id: 'other' });
    for (const link of [markdown, candela, actor, sibling, other]) {
      await store.create(link);
      target.value = link;
      expect(result.value).toEqual(link);
    }
    expect(list.value).toEqual([markdown, candela, actor, sibling]);
    await store.remove(actor);
    expect(list.value).toEqual([markdown, candela, sibling]);
    expect(firestore.records.get('users/alice/widgets/n')).toEqual(group());
    asset.value = 'second';
    expect(list.value).toEqual([other]);
  });

  it.each([markdown, candela, actor])('rejects reassignment and stale removal of $kind', async (link) => {
    const result = scope.run(() => store.byTarget(link))!.data;
    const other = { ...link, assetId: 'another' };
    await store.create(link);
    await expect(store.create(other)).rejects.toThrow('already linked');
    expect(result.value).toEqual(link);
    await store.remove(link);
    expect(result.value).toBeNull();
    await store.create(other);
    expect(await store.remove(link)).toBe(false);
    expect(result.value).toEqual(other);
  });

  it('keeps unavailable links visible and independently removable', async () => {
    const list = scope.run(() => store.byAsset('asset'))!.data;
    await store.create(markdown);
    await store.create(actor);
    firestore.records.delete('users/alice/widgets/m');
    const changed = { ...group(), actors: [] };
    firestore.records.set('users/alice/widgets/n', changed);
    expect(list.value).toEqual([markdown, actor]);
    expect(isWidgetTargetAvailable(markdown, null)).toBe(false);
    expect(isWidgetTargetAvailable(actor, changed)).toBe(false);
    for (const link of [markdown, actor]) {
      expect(await store.remove(link)).toBe(true);
      await expect(store.create(link)).rejects.toThrow('unavailable');
    }
    expect(list.value).toEqual([]);
  });

  it('isolates owners and drops observations and write access outside owner mode', async () => {
    const result = scope.run(() => store.byTarget(markdown))!.data;
    await store.create(markdown);
    user.user.uid = 'bob';
    expect(result.value).toBeNull();
    await store.create({ ...markdown, assetId: 'bob-asset' });
    table.mode = 'view';
    expect(result.value).toBeNull();
    await expect(store.create(candela)).rejects.toThrow('Owner required');
    await expect(store.remove(markdown)).rejects.toThrow('Owner required');
    user.user.uid = 'alice';
    table.mode = 'own';
    expect(result.value).toEqual(markdown);
  });

  it('rejects invalid identifiers, foreign owners and mismatched templates', async () => {
    await expect(store.create({ ...actor, actorId: 'x:y' })).rejects.toThrow('identifier');
    await expect(store.create({ ...candela, widgetId: 'm' })).rejects.toThrow('unavailable');
    firestore.records.set('users/alice/widgets/n', { ...group(), owner: 'bob' });
    await expect(store.create(actor)).rejects.toThrow('unavailable');
  });
});
