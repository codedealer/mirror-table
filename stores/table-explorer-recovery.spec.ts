import type { AssetProperties } from '~/models/types';
import { createPinia, defineStore, disposePinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref, watchEffect } from 'vue';
import { useTableImportImagesAsScenes } from '~/composables/useTableImportImagesAsScenes';
import { ExplorerTreeNodeFactory } from '~/models/ExplorerTreeNode';
import { SelectionGroups } from '~/models/types';
import { extractErrorMessage } from '~/utils/extractErrorMessage';
import firestoreDataConverter from '~/utils/firestoreDataConverter';
import { ID_PLACEHOLDER } from '~/utils/replaceIdPlaceholder';
import { useNotificationStore } from './notification-store';

let useSceneStore: typeof import('./scene-store').useSceneStore;
let useTableExplorerModalStore: typeof import('./table-explorer-modal-store').useTableExplorerModalStore;
let useTableExplorerStore: typeof import('./table-explorer-store').useTableExplorerStore;

type Fields = Record<string, unknown>;

interface DbRef {
  path: string;
  id: string;
  withConverter: () => DbRef;
}

const io = vi.hoisted(() => ({
  setDoc: vi.fn<(ref: DbRef, fields: Fields) => Promise<void>>(),
  updateDoc: vi.fn<(ref: DbRef, fields: Fields) => Promise<void>>(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  createFile: vi.fn<(file: File, parentId: string, appProperties: AssetProperties) => Promise<string | undefined>>(),
  getFiles: vi.fn(),
  getFile: vi.fn(),
  removeFile: vi.fn(),
  deleteFile: vi.fn(),
  refreshVisibleRootFolder: vi.fn(),
}));

vi.mock('firebase/firestore', () => {
  let nextId = 0;
  const reference = (path: string): DbRef => ({ path, id: path.split('/').at(-1)!, withConverter: () => reference(path) });
  return {
    collection: (_db: unknown, ...segments: string[]) => reference(segments.join('/')),
    doc: (collection: DbRef, id = `generated-${++nextId}`) => reference(`${collection.path}/${id}`),
    query: (collection: DbRef, ...constraints: unknown[]) => ({ ...collection, constraints: constraints.filter(Boolean) }),
    where: (field: string, operator: string, value: unknown) => ({ field, operator, value }),
    orderBy: vi.fn(),
    limit: vi.fn(),
    serverTimestamp: () => 1,
    setDoc: io.setDoc,
    updateDoc: io.updateDoc,
    getDoc: io.getDoc,
    getDocs: io.getDocs,
  };
});
vi.mock('@vueuse/firebase/useFirestore', () => ({ useFirestore: () => ref() }));
vi.mock('~/utils/driveOps', () => ({ uploadRawMedia: vi.fn(), deleteFile: io.deleteFile }));

const table = { id: 'table', rootCategoryId: 'root', owner: 'owner', title: 'Table' };
const categories = 'tables/table/categories';
const scenes = 'tables/table/scenes';
const documents = new Map<string, Fields>();
const copy = (data: Fields) => JSON.parse(JSON.stringify(data)) as Fields;
const write = async (target: DbRef, fields: Fields) => {
  documents.set(target.path, copy(fields));
};
const update = async (target: DbRef, fields: Fields) => {
  const current = documents.get(target.path);
  if (!current) {
    throw new Error(`Missing document ${target.path}`);
  }
  documents.set(target.path, { ...current, ...copy(fields) });
};
const listing = async (collection: DbRef & { constraints: Array<{ field: string; value: unknown }> }) => ({
  docs: [...documents.entries()]
    .filter(([path, data]) => path.slice(0, path.lastIndexOf('/')) === collection.path
      && collection.constraints.every(({ field, value }) => data[field] === value))
    .map(([, data]) => ({ data: () => copy(data) })),
});
const createCategory = (id: string, parentId: string) => ({ id, parentId, tableId: table.id, title: id, owner: table.owner, createdAt: 1, deletable: true, deleted: false });
const createScene = (id: string, categoryId: string) => ({ id, categoryId, tableId: table.id, title: id, owner: table.owner, createdAt: 1, thumbnail: null, archived: false, deletable: true, deleted: false, slug: '' });
const byTitle = (title: string) => [...documents.values()].filter(doc => doc.title === title);
const cleanupIds = () => io.updateDoc.mock.calls.filter(([, fields]) => fields.deleted === true).map(([target]) => target.id);
const messages = () => useNotificationStore().notifications.map(notification => notification.message);
const modal = () => useTableExplorerModalStore();
const explorer = () => useTableExplorerStore();
const parent = () => explorer().nodes[0]!;
const showCreate = (type: 'category' | 'scene', title = 'New item') => modal().show(type, `Create ${type}`, parent(), title, undefined, ['root', 'parent']);
const listingError = new Error('listing denied');

let pinia: ReturnType<typeof createPinia>;
let tableStore: { table: typeof table | null; permissions: { isOwner: boolean } };

beforeEach(async () => {
  vi.resetAllMocks();
  documents.clear();
  documents.set(`${categories}/parent`, createCategory('parent', 'root'));
  documents.set(`${categories}/category`, createCategory('category', 'parent'));
  documents.set(`${scenes}/scene`, createScene('scene', 'parent'));
  io.setDoc.mockImplementation(write);
  io.updateDoc.mockImplementation(update);
  io.getDoc.mockImplementation(async ({ path }: DbRef) => ({ data: () => documents.has(path) ? copy(documents.get(path)!) : undefined }));
  io.getDocs.mockImplementation(listing);
  vi.spyOn(console, 'error').mockImplementation(() => {});

  pinia = createPinia();
  setActivePinia(pinia);
  tableStore = reactive({ table, permissions: { isOwner: true } });
  const globals = {
    computed,
    defineStore,
    ref,
    watchEffect,
    ExplorerTreeNodeFactory,
    ID_PLACEHOLDER,
    SelectionGroups,
    extractErrorMessage,
    firestoreDataConverter,
    generateFirestoreSearchIndex: (title: string) => [title.toLowerCase()],
    useNuxtApp: () => ({ $db: {} }),
    useTableStore: () => tableStore,
    useNotificationStore,
    useSessionStore: () => ({}),
    useDriveStore: () => ({}),
    useCanvasStageStore: () => ({ fitToStage: (container: unknown) => container }),
    useUserStore: () => ({ profile: { settings: { driveFolderId: 'workspace' } } }),
    useDriveTreeStore: () => ({ visibleRootNode: { id: 'folder' }, refreshVisibleRootFolder: io.refreshVisibleRootFolder }),
    useDriveFileStore: () => ({ createFile: io.createFile, getFiles: io.getFiles, getFile: io.getFile, removeFile: io.removeFile }),
  };
  Object.entries(globals).forEach(([name, value]) => vi.stubGlobal(name, value));
  ({ useTableExplorerStore } = await import('./table-explorer-store'));
  ({ useTableExplorerModalStore } = await import('./table-explorer-modal-store'));
  ({ useSceneStore } = await import('./scene-store'));
  vi.stubGlobal('useTableExplorerStore', useTableExplorerStore);
  vi.stubGlobal('useSceneStore', useSceneStore);

  await vi.waitFor(() => expect(explorer().rootNode?.loaded).toBe(true));
  expect(await explorer().toggleCategory(parent())).toBe(true);
});

afterEach(() => {
  disposePinia(pinia);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function expectClearedForm() {
  expect(modal()).toMatchObject({ modalState: false, loading: false, title: '', formTitle: '', docId: undefined, parent: undefined });
}

describe('table explorer modal saves', () => {
  it.each(['category', 'scene'] as const)('retains and retries a rejected %s creation', async (type) => {
    io.setDoc.mockRejectedValueOnce(new Error('write denied'));
    showCreate(type);
    await modal().submit();

    expect(modal()).toMatchObject({ modalState: true, loading: false, title: 'New item', formTitle: `Create ${type}`, parent: parent(), docId: undefined });
    expect(byTitle('New item')).toEqual([]);
    expect(messages()).toEqual([expect.stringContaining('write denied')]);

    await modal().submit();

    expectClearedForm();
    expect(byTitle('New item')).toEqual([expect.objectContaining(type === 'scene'
      ? { categoryId: 'parent', path: ['root', 'parent'] }
      : { parentId: 'parent' })]);
    expect(parent().children?.map(node => node.label)).toContain('New item');
    expect(explorer().openCategoryIds.has('parent')).toBe(true);
    expect(io.setDoc).toHaveBeenCalledTimes(2);
    expect(cleanupIds()).toEqual([]);
  });

  it.each(['category', 'scene'] as const)('retains and retries a rejected %s rename', async (type) => {
    io.updateDoc.mockRejectedValueOnce(new Error('rename denied'));
    const node = parent().children!.find(node => node.id === type)!;
    const cache = type === 'scene' ? explorer().scenes : explorer().categories;
    modal().show(type, `Edit ${type}`, node, type, type);
    modal().title = 'Revised';
    await modal().submit();

    expect(modal()).toMatchObject({ modalState: true, loading: false, title: 'Revised', formTitle: `Edit ${type}`, parent: node, docId: type });
    expect(node.label).toBe(type);
    expect(messages()).toEqual([expect.stringContaining('rename denied')]);

    await modal().submit();

    expectClearedForm();
    expect(node.label).toBe('Revised');
    expect(cache[type]?.title).toBe('Revised');
    expect(byTitle('Revised')).toEqual([expect.objectContaining({ id: type, deleted: false })]);
    expect(io.setDoc).not.toHaveBeenCalled();
    expect(cleanupIds()).toEqual([]);
  });

  it('cannot create twice while submission is pending or after the form has cleared', async () => {
    const pending = Promise.withResolvers<void>();
    io.setDoc.mockImplementationOnce(async (target, fields) => {
      await pending.promise;
      await write(target, fields);
    });
    showCreate('scene');
    const first = modal().submit();
    expect(modal().loading).toBe(true);
    await modal().submit();
    modal().hide();
    showCreate('category', 'Other form');
    expect(modal()).toMatchObject({ modalState: true, loading: true, title: 'New item' });
    pending.resolve();
    await first;
    await modal().submit();
    expect(io.setDoc).toHaveBeenCalledTimes(1);
    expectClearedForm();
  });

  it.each(['category', 'scene'] as const)('keeps the form open without writing if the table is unavailable (%s)', async (type) => {
    tableStore.table = null;
    showCreate(type);
    await modal().submit();
    expect(modal()).toMatchObject({ modalState: true, loading: false, title: 'New item' });
    expect(messages()).toEqual([expect.stringContaining('Table not loaded')]);
    expect(io.setDoc).not.toHaveBeenCalled();
  });

  it('keeps the form open without writing when the scene category path is missing', async () => {
    modal().show('scene', 'Create scene', parent(), 'Missing path');
    await modal().submit();
    expect(modal()).toMatchObject({ modalState: true, loading: false, title: 'Missing path' });
    expect(messages()).toEqual([expect.stringContaining('Category path is required')]);
    expect(io.setDoc).not.toHaveBeenCalled();
  });

  it('directs the Owner to reload after a committed category cannot be read back', async () => {
    io.getDoc.mockResolvedValueOnce({ data: () => undefined });
    showCreate('category');
    await modal().submit();
    expectClearedForm();
    expect(messages()).toEqual([expect.stringMatching(/was saved.*could not be read back.*Reload/)]);
    expect(parent().children?.map(node => node.label)).not.toContain('New item');

    await explorer().loadChildren(explorer().rootNode!); // The header's Reload action.
    await explorer().toggleCategory(parent());
    expect(parent().children?.map(node => node.label)).toContain('New item');
    await modal().submit();
    expect(io.setDoc).toHaveBeenCalledTimes(1);
    expect(io.updateDoc).not.toHaveBeenCalled();
  });

  it.each(['category', 'scene'] as const)('closes after a committed %s creation if listing returns false', async (type) => {
    io.getDocs.mockRejectedValueOnce(listingError);
    showCreate(type);
    await modal().submit();
    expectClearedForm();
    expect(parent().loading).toBe(false);
    expect(explorer().openCategoryIds.has('parent')).toBe(false);
    expect(messages()).toEqual([expect.stringMatching(/was saved.*could not be refreshed.*Reload/)]);
    expect(byTitle('New item')).toEqual([expect.objectContaining({ deleted: false })]);
    expect(cleanupIds()).toEqual([]);
    await modal().submit();
    expect(io.setDoc).toHaveBeenCalledTimes(1);
  });

  it.each(['category', 'scene'] as const)('closes after a committed %s rename if its local item cannot be reconciled', async (type) => {
    const node = parent().children!.find(node => node.id === type)!;
    const cache = type === 'scene' ? explorer().scenes : explorer().categories;
    delete cache[type];
    modal().show(type, `Edit ${type}`, node, 'Revised', type);
    await modal().submit();
    expectClearedForm();
    expect(messages()).toEqual([expect.stringMatching(/was saved.*rename could not be reflected.*Reload/)]);
    expect(byTitle('Revised')).toEqual([expect.objectContaining({ id: type, deleted: false })]);
    expect(io.updateDoc).toHaveBeenCalledTimes(1);
    expect(cleanupIds()).toEqual([]);
  });

  it('never trashes an existing scene after a committed rename if read-back fails', async () => {
    const node = parent().children!.find(node => node.id === 'scene')!;
    io.getDoc.mockRejectedValueOnce(new Error('read denied'));
    modal().show('scene', 'Edit scene', node, 'Revised', 'scene');
    await modal().submit();
    expectClearedForm();
    expect(messages()).toEqual([expect.stringMatching(/was saved.*could not be read back.*Reload/)]);
    expect(byTitle('Revised')).toEqual([expect.objectContaining({ id: 'scene', deleted: false })]);
    expect(cleanupIds()).toEqual([]);
  });

  it('can retry an unreadable new scene only after confirmed compensation', async () => {
    io.getDoc.mockResolvedValueOnce({ data: () => undefined });
    showCreate('scene');
    await modal().submit();
    const committed = byTitle('New item')[0]!;
    expect(committed.deleted).toBe(true);
    expect(cleanupIds()).toEqual([committed.id]);
    expect(modal()).toMatchObject({ modalState: true, loading: false, title: 'New item', parent: parent() });
    expect(messages()).toEqual([expect.stringMatching(/Could not read back.*moved to trash.*try again/)]);

    await modal().submit();
    expectClearedForm();
    expect(byTitle('New item').filter(scene => !scene.deleted)).toHaveLength(1);
    expect(cleanupIds()).toEqual([committed.id]);
  });

  it('reports both read-back and cleanup failure, with the committed scene ID and no blind retry', async () => {
    vi.setSystemTime(0); // Multiple notifications from the same save must not share an ID.
    io.getDoc.mockRejectedValueOnce(new Error('read denied'));
    io.updateDoc.mockRejectedValueOnce(new Error('trash denied'));
    showCreate('scene');
    await modal().submit();
    expectClearedForm();
    const committed = byTitle('New item')[0]!;
    expect(committed.deleted).toBe(false);
    expect(cleanupIds()).toEqual([committed.id]);
    expect(messages()).toEqual([
      expect.stringMatching(/Could not read back.*read denied/),
      expect.stringMatching(new RegExp(`Could not clean up.*${committed.id}.*may still exist.*Reload.*trash denied`)),
    ]);
    expect(new Set(useNotificationStore().notifications.map(notification => notification.id)).size).toBe(2);
    await modal().submit();
    expect(io.setDoc).toHaveBeenCalledTimes(1);
  });

  it('still trashes and restores scenes using the ordinary tree action', async () => {
    const scene = explorer().scenes.scene!;
    await explorer().trashScene(scene, true);
    expect(scene.deleted).toBe(true);
    await explorer().trashScene(scene, false);
    expect(scene.deleted).toBe(false);
    expect(documents.get(`${scenes}/scene`)?.deleted).toBe(false);
    expect(messages()).toEqual([]);
  });
});

function pickImages(...ids: string[]) {
  const action = { PICKED: 'picked', CANCEL: 'cancel' };
  vi.stubGlobal('google', { picker: { Action: action } });
  vi.stubGlobal('usePicker', () => ({
    buildPicker: async ({ callback }: { callback: (result: unknown) => void }) => callback({ action: action.PICKED, docs: ids.map(id => ({ id })) }),
  }));
  const assets = new Map<string, AssetProperties>();
  io.getFiles.mockResolvedValue({ files: ids.filter(id => id !== 'missing').map(id => ({ id, name: `${id}.png`, imageMediaMetadata: { width: 10, height: 10 } })), errors: { missing: new Error('image denied') } });
  io.createFile.mockImplementation(async (_file, _parentId, appProperties) => {
    const imageId = appProperties.preview!.id;
    if (imageId === 'no-asset') {
      throw new Error('asset write denied');
    }
    const id = `asset-${imageId}`;
    assets.set(id, appProperties);
    return id;
  });
  io.getFile.mockImplementation(async (id: string) => id === 'asset-unreadable-asset'
    ? { error: new Error('asset read denied') }
    : { file: { id, appProperties: assets.get(id) } });
}

const importImages = () => useTableImportImagesAsScenes().importImagesAsScenes(parent(), ['root', 'parent']);

describe('image import cleanup ownership', () => {
  it('continues a mixed batch across rejected writes, scene compensation, asset/attachment failures, and listing failures', async () => {
    pickImages('rejected', 'compensated', 'unreadable-scene', 'no-asset', 'unreadable-asset', 'attachment', 'readable', 'later', 'missing', 'later');
    io.setDoc.mockImplementation(async (target, fields) => {
      if (fields.title === 'rejected') {
        throw Object.assign(new Error('scene write denied'), { sceneId: 'scene' });
      }
      if ((fields.asset as Fields | undefined)?.id === 'asset-attachment') {
        throw new Error('attachment denied');
      }
      await write(target, fields);
    });
    const normalGetDoc = io.getDoc.getMockImplementation()!;
    io.getDoc.mockImplementation(async (target: DbRef) => {
      const title = documents.get(target.path)?.title;
      if (title === 'unreadable-scene' || title === 'compensated') {
        throw new Error(`read denied (${title})`);
      }
      if (title === 'readable') {
        io.getDocs.mockRejectedValueOnce(listingError);
      }
      return normalGetDoc(target);
    });
    io.updateDoc.mockImplementation(async (target, fields) => {
      const title = documents.get(target.path)?.title;
      if (fields.deleted && (title === 'unreadable-scene' || title === 'attachment')) {
        throw new Error(`scene cleanup denied (${title})`);
      }
      await update(target, fields);
    });
    io.removeFile.mockRejectedValueOnce(new Error('asset cleanup denied'));

    expect(await importImages(), messages().join('\n')).toBe(true);

    const idFor = (title: string) => byTitle(title)[0]!.id;
    expect(cleanupIds()).toHaveLength(5);
    expect(cleanupIds()).toEqual(expect.arrayContaining(['compensated', 'unreadable-scene', 'no-asset', 'unreadable-asset', 'attachment'].map(idFor)));
    expect(documents.get(`${scenes}/scene`)?.deleted).toBe(false);
    expect(byTitle('compensated')[0]?.deleted).toBe(true);
    expect(byTitle('no-asset')[0]?.deleted).toBe(true);
    expect(byTitle('unreadable-asset')[0]?.deleted).toBe(true);
    expect(io.createFile.mock.calls.map(([, , properties]) => properties.preview?.id)).toEqual(['no-asset', 'unreadable-asset', 'attachment', 'readable', 'later']);
    expect(io.deleteFile).toHaveBeenCalledExactlyOnceWith('asset-unreadable-asset', false);
    expect(io.removeFile).toHaveBeenCalledExactlyOnceWith('asset-attachment');
    for (const title of ['readable', 'later']) {
      expect(byTitle(title)[0]?.deleted).toBe(false);
      expect([...documents.entries()].filter(([path]) => path.startsWith(`${scenes}/${idFor(title)}/elements/`))).toEqual([
        [expect.any(String), expect.objectContaining({ selectionGroup: SelectionGroups.BACKGROUND, enabled: true })],
      ]);
    }
    expect(messages()).toEqual(expect.arrayContaining([
      expect.stringContaining('scene write denied'),
      expect.stringContaining('scene cleanup denied (unreadable-scene)'),
      expect.stringContaining('asset write denied'),
      expect.stringContaining('asset read denied'),
      expect.stringContaining('scene cleanup denied (attachment)'),
      expect.stringContaining('asset cleanup denied'),
      expect.stringMatching(/"readable" was saved.*Reload/),
      expect.stringContaining('image denied'),
      'Imported 2 scene(s), 7 failed',
    ]));
    expect(messages().filter(message => message.includes('attachment denied'))).toHaveLength(1);
    expect(messages().filter(message => message.includes('read denied (unreadable-scene)'))).toHaveLength(1);
    expect(parent().loading).toBe(false);
  });

  it('counts failures and releases loading even when no images import successfully', async () => {
    pickImages('missing', 'no-asset');
    expect(await importImages()).toBe(false);
    expect(messages()).toContain('Imported 0 scene(s), 2 failed');
    expect(cleanupIds()).toEqual([byTitle('no-asset')[0]?.id]);
    expect(parent().loading).toBe(false);
  });
});
