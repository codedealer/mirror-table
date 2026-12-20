import type { DriveAsset, DriveWidget } from '~/models/types';
import { createPinia, setActivePinia, storeToRefs } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { CanvasEmptyContextActionsFactory } from '~/models/CanvasContextActions';
import { isDriveAsset, isObject } from '~/models/types';
import { useDriveSearchStore } from './drive-tree-search-store';

const file = { loading: false, loadedAt: 0, originalFilename: '', ownedByMe: true, shared: false, trashed: false };
const asset: DriveAsset = { ...file, id: 'a', name: 'Asset', appProperties: { type: 'asset', kind: 'complex', title: '', showTitle: false } };
const widget: DriveWidget = { ...file, id: 'w', name: 'Widget', appProperties: { type: 'widget', template: 'markdown' } };
const open = vi.fn();

beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubGlobal('toggleFile', open.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('drive search lifecycle', () => {
  it('cancels the canvas action before the widget picker finishes, then resumes browsing', async () => {
    const addAsset = vi.fn();
    const error = vi.spyOn(console, 'error');
    vi.stubGlobal('useDriveSearchStore', useDriveSearchStore);
    vi.stubGlobal('useSessionStore', () => ({ privateSessions: ref([]) }));
    vi.stubGlobal('storeToRefs', storeToRefs);
    vi.stubGlobal('useSceneStore', () => ({ addAsset }));
    vi.stubGlobal('isObject', isObject);
    vi.stubGlobal('isDriveAsset', isDriveAsset);
    const store = useDriveSearchStore();
    const add = CanvasEmptyContextActionsFactory({ stageX: 1, stageY: 2 }).find(action => action.id === 'add-asset-here')!;
    const adding = add.action();
    const previous = store.activeSearch!;
    const picking = store.promptToSearch('widgets', () => 'Unavailable');
    await adding;
    expect(addAsset).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    previous.cancel();
    previous.select(asset);
    expect(store.activeSearch?.purpose).toBe('widgets');
    store.activeSearch!.cancel();
    await expect(picking).rejects.toThrow('Search cancelled');
    expect(store.activeSearch).toBeUndefined();
    store.showSearchModal();
    expect(store.activeSearch?.purpose).toBe('browse');
    store.activeSearch!.select(asset);
    expect(open).toHaveBeenCalledExactlyOnceWith(asset, asset.name);
    expect(store.activeSearch).toBeUndefined();
  });

  it('supersedes a prompt with ordinary widget browsing even with the same filter', async () => {
    const store = useDriveSearchStore();
    const picking = store.promptToSearch('widgets');
    const old = store.activeSearch!;
    store.showSearchModal('widgets');
    await expect(picking).rejects.toThrow('Search cancelled');
    old.select(widget);
    old.cancel();
    expect(open).not.toHaveBeenCalled();
    store.activeSearch!.select(widget);
    expect(open).toHaveBeenCalledExactlyOnceWith(widget, widget.name);
  });

  it.each([['widgets', widget, asset], ['assets', asset, widget]] as const)('checks kind and availability before settling %s once', async (purpose, valid, wrong) => {
    const store = useDriveSearchStore();
    const disabled = { ...valid, id: 'disabled' };
    const picking = store.promptToSearch(purpose, file => file.id === disabled.id ? 'Disabled' : '');
    const picker = store.activeSearch!;
    picker.select(wrong);
    picker.select(disabled);
    expect(store.recentSelected).toEqual([]);
    picker.select(valid);
    picker.cancel();
    await expect(picking).resolves.toEqual(valid);
    expect(store.activeSearch).toBeUndefined();
    store.showSearchModal();
    picker.select(valid);
    picker.cancel();
    expect(store.activeSearch?.purpose).toBe('browse');
    expect(open).not.toHaveBeenCalled();
    expect(store.recentSelected).toEqual([valid]);
  });
});
