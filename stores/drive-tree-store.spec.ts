// @vitest-environment jsdom
import { flushPromises } from '@vue/test-utils';
import { createPinia, defineStore, disposePinia, setActivePinia, storeToRefs } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref, watch } from 'vue';
import { DataRetrievalStrategies, DriveMimeTypes } from '~/models/types';
import { useDriveTreeStore } from './drive-tree-store';

const boundary = vi.hoisted(() => ({
  files: new Map<string, any>(),
  getFile: vi.fn(),
  listFilesInFolder: vi.fn(),
  updateProfileSettings: vi.fn(),
  error: vi.fn(),
  sentinel: vi.fn(),
}));

vi.mock('~/utils/driveOps', () => ({
  buildNodes: (files: any[]) => files.map(file => ({
    id: file.id,
    label: file.name,
    isFolder: file.mimeType === 'application/vnd.google-apps.folder',
    loaded: false,
    loading: false,
    disabled: false,
  })),
  convertToBlob: vi.fn(),
  moveFile: vi.fn(),
}));
vi.mock('~/utils/driveWorkspaceSentinel', () => ({ default: boundary.sentinel }));
vi.mock('~/utils/extractErrorMessage', () => ({
  extractErrorMessage: (error: unknown) => error instanceof Error ? error.message : String(error),
}));
vi.mock('~/models/DriveTreeNode', () => ({
  DriveTreeNodeFactory: (file: any) => ({
    id: file.id,
    label: file.name,
    isFolder: file.mimeType === 'application/vnd.google-apps.folder',
    loaded: false,
    loading: false,
    disabled: false,
  }),
}));

const folder = (id: string, name = id, parents: string[] = []) => ({
  id,
  name,
  mimeType: DriveMimeTypes.FOLDER,
  trashed: false,
  parents,
});
const selectedFolder = (id: string, label = id) => ({
  id,
  label,
  isFolder: true as const,
  loaded: false,
  loading: false,
  disabled: false,
});
const profile = (driveFolderId: string, lastVisibleRootFolderId?: string) => ({
  settings: { driveFolderId, searchFolderId: '', lastVisibleRootFolderId },
});

let pinia: ReturnType<typeof createPinia> | undefined;
let user: ReturnType<typeof ref<{ uid: string }>>;
let activeProfile: ReturnType<typeof ref<ReturnType<typeof profile> | null>>;
let driveReady: ReturnType<typeof ref<boolean>>;
let treeStore: ReturnType<typeof useDriveTreeStore>;

function installStore(
  initialProfile = profile('workspace-a'),
  initialFiles: any[] = [],
  sentinelResult?: string,
  beforeStart?: () => void,
) {
  if (pinia) {
    disposePinia(pinia);
  }
  pinia = createPinia();
  setActivePinia(pinia);
  boundary.files.clear();
  initialFiles.forEach(file => boundary.files.set(file.id, file));
  boundary.getFile.mockReset().mockImplementation(async (id: string) => ({ file: boundary.files.get(id) }));
  boundary.listFilesInFolder.mockReset().mockResolvedValue([]);
  boundary.updateProfileSettings.mockReset().mockResolvedValue(undefined);
  boundary.error.mockReset();
  boundary.sentinel.mockReset().mockResolvedValue(sentinelResult);
  user = ref({ uid: 'user-a' });
  activeProfile = ref<ReturnType<typeof profile> | null>(initialProfile);
  driveReady = ref(true);
  const useUserStore = defineStore('test-user', () => ({ user, profile: activeProfile, updateProfileSettings: boundary.updateProfileSettings }));
  const useDriveStore = defineStore('test-drive', () => ({ isReady: driveReady }));
  const driveFileStore = {
    getFile: boundary.getFile,
    listFilesInFolder: boundary.listFilesInFolder,
  };
  for (const [key, value] of Object.entries({
    ref,
    computed,
    watch,
    storeToRefs,
    useUserStore,
    useDriveStore,
    useDriveFileStore: () => driveFileStore,
    useDriveSearchStore: () => ({ showSearchModal: false }),
    useNotificationStore: () => ({ error: boundary.error }),
  })) {
    vi.stubGlobal(key, value);
  }
  beforeStart?.();
  treeStore = useDriveTreeStore();
}

const settle = flushPromises;

describe('drive tree visible-root persistence', () => {
  beforeEach(() => {
    installStore();
  });

  afterEach(() => {
    if (pinia) {
      disposePinia(pinia);
      pinia = undefined;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const child = (id: string) => ({ id, name: id, mimeType: 'text/plain' });
  const childIds = () => treeStore.nodes.map(node => node.id);
  const expectOnlyPreference = (id: string) => {
    expect(boundary.updateProfileSettings.mock.calls).toEqual([[{ lastVisibleRootFolderId: id }]]);
    expect(activeProfile.value?.settings.driveFolderId).toBe('workspace-a');
  };

  it('initializes at workspace and persists only an explicit folder selection', async () => {
    await settle();
    expect(treeStore.visibleRootNode.id).toBe('workspace-a');
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();

    await treeStore.setVisibleRootFolder(selectedFolder('folder-a'));

    expect(treeStore.visibleRootNode.id).toBe('folder-a');
    expectOnlyPreference('folder-a');
  });

  it.each(['resolves', 'rejects'])('keeps selection B when saved-folder lookup A %s late', async (outcome) => {
    const lookup = Promise.withResolvers<{ file: ReturnType<typeof folder> }>();
    installStore(profile('workspace-a', 'restore-a'), [], undefined, () => {
      boundary.getFile.mockReturnValueOnce(lookup.promise);
      boundary.listFilesInFolder.mockImplementation(async (id: string) => [child(`${id}-child`)]);
    });

    await treeStore.setVisibleRootFolder(selectedFolder('folder-b'));
    if (outcome === 'resolves') {
      lookup.resolve({ file: folder('restore-a') });
    } else {
      lookup.reject(new Error('saved folder not available'));
    }
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'folder-b', loading: false });
    expect(childIds()).toEqual(['folder-b-child']);
    expectOnlyPreference('folder-b');
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('keeps an explicit reset made while the saved folder is being retrieved', async () => {
    const lookup = Promise.withResolvers<{ file: ReturnType<typeof folder> }>();
    installStore(profile('workspace-a', 'restore-a'), [], undefined, () => {
      boundary.getFile.mockReturnValueOnce(lookup.promise);
    });

    expect(await treeStore.resetVisibleRootFolder()).toBe(true);
    lookup.resolve({ file: folder('restore-a') });
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'workspace-a', loaded: true });
    expectOnlyPreference('workspace-a');
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it.each(['saved folder', 'workspace fallback'])('ignores a late child-load failure from the %s while B loads', async (which) => {
    const oldChildren = Promise.withResolvers<ReturnType<typeof child>[]>();
    const newChildren = Promise.withResolvers<ReturnType<typeof child>[]>();
    const savedFolder = which === 'saved folder' ? [folder('restore-a')] : [];
    const oldRoot = savedFolder.length ? 'restore-a' : 'workspace-a';
    installStore(profile('workspace-a', 'restore-a'), savedFolder, undefined, () => {
      boundary.listFilesInFolder.mockImplementation((id: string) => id === oldRoot ? oldChildren.promise : newChildren.promise);
    });
    await settle();
    expect(treeStore.visibleRootNode).toMatchObject({ id: oldRoot, loading: true });

    const selection = treeStore.setVisibleRootFolder(selectedFolder('folder-b'));
    oldChildren.reject(new Error('old folder contents unavailable'));
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'folder-b', loading: true });
    expect(childIds()).toEqual([]);
    expect(boundary.error).not.toHaveBeenCalled();
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();

    newChildren.resolve([child('b-child')]);
    expect(await selection).toBe(true);
    expect(childIds()).toEqual(['b-child']);
    expectOnlyPreference('folder-b');
  });

  it.each(['cache lookup', 'parent lookup'])('ignores a late parent navigation from the %s after a reset', async (stage) => {
    const parent = folder('drive-root');
    const current = { ...folder('restore-a'), parents: [parent.id] };
    installStore(profile('workspace-a', current.id), [parent, current]);
    await settle();
    const lookup = Promise.withResolvers<{ file: ReturnType<typeof folder> }>();
    boundary.getFile.mockImplementation((id: string, strategy?: string) => {
      if ((stage === 'cache lookup' && strategy === DataRetrievalStrategies.CACHE_ONLY)
        || (stage === 'parent lookup' && id === parent.id)) {
        return lookup.promise;
      }
      return Promise.resolve({ file: boundary.files.get(id) });
    });

    const pendingParent = treeStore.setVisibleRootToParent();
    await settle();
    expect(treeStore.visibleRootNode).toMatchObject({ id: current.id, loading: true });
    await treeStore.resetVisibleRootFolder();
    if (stage === 'cache lookup') {
      lookup.resolve({ file: current });
    } else {
      lookup.reject(new Error('parent lookup failed'));
    }

    expect(await pendingParent).toBe(false);
    expect(treeStore.visibleRootNode).toMatchObject({ id: 'workspace-a', loading: false });
    expectOnlyPreference('workspace-a');
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('does not let a stale listing change the tree or loading during a parent lookup on the same root', async () => {
    const parent = folder('drive-root');
    const current = { ...folder('restore-a'), parents: [parent.id] };
    const listing = Promise.withResolvers<ReturnType<typeof child>[]>();
    installStore(profile('workspace-a', current.id), [parent, current], undefined, () => {
      boundary.listFilesInFolder.mockReturnValueOnce(listing.promise);
    });
    await settle();
    const lookup = Promise.withResolvers<{ file: ReturnType<typeof folder> }>();
    boundary.getFile.mockReturnValueOnce(lookup.promise);
    const pendingParent = treeStore.setVisibleRootToParent();

    listing.resolve([child('stale-child')]);
    await settle();
    expect(treeStore.visibleRootNode).toMatchObject({ id: current.id, loading: true });
    expect(childIds()).toEqual([]);
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();

    boundary.listFilesInFolder.mockResolvedValueOnce([child('parent-child')]);
    lookup.resolve({ file: current });
    expect(await pendingParent).toBe(true);
    expect(treeStore.visibleRootNode).toMatchObject({ id: parent.id, loading: false });
    expect(childIds()).toEqual(['parent-child']);
    expectOnlyPreference(parent.id);
  });

  it('does not let refreshing children supersede a pending explicit selection', async () => {
    const listing = Promise.withResolvers<ReturnType<typeof child>[]>();
    boundary.listFilesInFolder.mockReturnValueOnce(listing.promise);
    const selection = treeStore.setVisibleRootFolder(selectedFolder('folder-b'));
    await settle();
    boundary.listFilesInFolder.mockResolvedValueOnce([child('refreshed')]);
    expect(await treeStore.refreshVisibleRootFolder()).toBe(true);
    expect(childIds()).toEqual(['refreshed']);
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();

    listing.resolve([child('selected')]);
    expect(await selection).toBe(true);
    expectOnlyPreference('folder-b');
  });

  it('restores a saved folder and its children without persisting or notifying', async () => {
    installStore(profile('workspace-a', 'saved-folder'), [folder('saved-folder')], undefined, () => {
      boundary.listFilesInFolder.mockResolvedValueOnce([child('saved-child')]);
    });
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'saved-folder', loading: false });
    expect(childIds()).toEqual(['saved-child']);
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it.each(['missing', 'trashed', 'non-folder', 'lookup failure', 'listing failure'])('silently falls back for a %s saved folder', async (reason) => {
    const saved = folder('saved-folder');
    const filesByReason = {
      'trashed': [{ ...saved, trashed: true }],
      'non-folder': [child(saved.id)],
      'listing failure': [saved],
    };
    installStore(profile('workspace-a', saved.id), filesByReason[reason as keyof typeof filesByReason] ?? [], undefined, () => {
      if (reason === 'lookup failure') {
        boundary.getFile.mockRejectedValueOnce(new Error('saved lookup failed'));
      } else if (reason === 'listing failure') {
        boundary.listFilesInFolder.mockRejectedValueOnce(new Error('saved listing failed'));
      }
    });
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'workspace-a', loaded: true });
    expect(activeProfile.value?.settings.lastVisibleRootFolderId).toBe(saved.id);
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('does not open workspace provisioning or notify if both the saved folder and its fallback are unavailable', async () => {
    installStore(profile('workspace-a', 'missing'), [], undefined, () => {
      boundary.listFilesInFolder.mockRejectedValueOnce(new Error('workspace unavailable'));
    });
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'workspace-a', loaded: false, loading: false });
    expect(boundary.sentinel).not.toHaveBeenCalled();
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('reports an explicit listing failure without persisting the unloaded folder', async () => {
    await settle();
    boundary.listFilesInFolder.mockRejectedValueOnce(new Error('listing failed'));

    expect(await treeStore.setVisibleRootFolder(selectedFolder('folder-a'))).toBe(false);

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'folder-a', loaded: false, loading: false });
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();
    expect(boundary.error.mock.calls).toEqual([['listing failed']]);
  });

  it('keeps an explicit selection visible and reports a current preference failure', async () => {
    await settle();
    boundary.updateProfileSettings.mockRejectedValueOnce(new Error('save failed'));

    expect(await treeStore.setVisibleRootFolder(selectedFolder('folder-a'))).toBe(true);

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'folder-a', loaded: true, loading: false });
    expectOnlyPreference('folder-a');
    expect(boundary.error.mock.calls).toEqual([['save failed']]);
  });

  it('ignores a preference failure after a newer choice has loaded', async () => {
    const write = Promise.withResolvers<void>();
    boundary.updateProfileSettings.mockReturnValueOnce(write.promise);
    const previous = treeStore.setVisibleRootFolder(selectedFolder('folder-a'));
    await settle();
    expectOnlyPreference('folder-a');
    await treeStore.setVisibleRootFolder(selectedFolder('folder-b'));
    write.reject(new Error('old preference write failed'));
    await previous;

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'folder-b', loaded: true });
    expect(boundary.updateProfileSettings.mock.calls).toEqual([
      [{ lastVisibleRootFolderId: 'folder-a' }],
      [{ lastVisibleRootFolderId: 'folder-b' }],
    ]);
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('does not let a pending navigation from the prior user change or persist the new user root', async () => {
    const listing = Promise.withResolvers<ReturnType<typeof child>[]>();
    await settle();
    boundary.listFilesInFolder.mockReturnValueOnce(listing.promise);
    const pendingNavigation = treeStore.setVisibleRootFolder(selectedFolder('folder-a'));
    await settle();
    expect(treeStore.visibleRootNode).toMatchObject({ id: 'folder-a', loading: true });

    boundary.files.set('user-b-root', folder('user-b-root'));
    activeProfile.value = null;
    user.value = { uid: 'user-b' };
    activeProfile.value = profile('workspace-b', 'user-b-root');
    await settle();
    listing.resolve([child('user-a-child')]);

    expect(await pendingNavigation).toBe(false);
    expect(treeStore.visibleRootNode).toMatchObject({ id: 'user-b-root', loading: false });
    expect(childIds()).toEqual([]);
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('uses the newly created workspace ID before the profile snapshot arrives', async () => {
    installStore(profile(''), [], 'workspace-created');
    await settle();

    expect(treeStore.visibleRootNode).toMatchObject({ id: 'workspace-created', loaded: true });
    expect(boundary.updateProfileSettings).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });
});
