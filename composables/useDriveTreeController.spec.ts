// @vitest-environment jsdom
import type { Stat } from '@he-tree/tree-utils';
import type { DriveTreeNode } from '~/models/types';
import type { HeTreePublicInstance } from '~/utils/heTree';
import { Draggable } from '@he-tree/vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, defineStore, disposePinia, setActivePinia, storeToRefs } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, onBeforeUnmount, ref, shallowRef, toRef, watch } from 'vue';
import { useDriveTreeController } from '~/composables/useDriveTreeController';
import { useHeTreeChildrenSync } from '~/composables/useHeTreeChildrenSync';
import { DriveTreeNodeFactory } from '~/models/DriveTreeNode';
import { DriveMimeTypes, TREE_MAX_DEPTH } from '~/models/types';
import { useDriveTreeStore } from '~/stores/drive-tree-store';

const boundary = vi.hoisted(() => ({
  context: { startInfo: undefined as unknown, targetInfo: undefined as unknown },
  update: vi.fn(),
  list: vi.fn(),
  savePreference: vi.fn(),
  error: vi.fn(),
}));
vi.mock('@he-tree/vue', async importOriginal => ({
  ...await importOriginal<typeof import('@he-tree/vue')>(),
  dragContext: boundary.context,
}));
vi.mock('~/utils/driveWorkspaceSentinel', () => ({ default: async () => 'workspace' }));

const file = (id: string, mimeType = DriveMimeTypes.MARKDOWN) => ({ id, name: id, mimeType });
const node = (id: string, children?: DriveTreeNode[], loaded = true): DriveTreeNode => ({
  id,
  label: id,
  isFolder: children !== undefined,
  children,
  loaded,
  loading: false,
  disabled: false,
  sendToSceneAvailable: !children,
});
const membership = (parent: DriveTreeNode) => parent.children?.map(child => child.id);
const statOrder = (siblings: Stat<DriveTreeNode>[]) => siblings.map(stat => stat.data.id);

describe('drive tree drops', () => {
  let pinia: ReturnType<typeof createPinia>;
  let store: ReturnType<typeof useDriveTreeStore>;
  let unmount: (() => void) | undefined;

  beforeEach(async () => {
    pinia = createPinia();
    setActivePinia(pinia);
    const useUserStore = defineStore('test-user', () => ({
      user: ref({ uid: 'owner' }),
      profile: ref({ settings: { driveFolderId: 'workspace' } }),
      updateProfileSettings: boundary.savePreference,
    }));
    const useDriveStore = defineStore('test-drive', () => ({
      isReady: ref(true),
      getClient: async () => ({ drive: { files: { update: boundary.update } } }),
    }));
    for (const [key, value] of Object.entries({
      ref,
      computed,
      watch,
      onBeforeUnmount,
      storeToRefs,
      useDriveStore,
      useUserStore,
      useDriveTreeStore,
      useDriveFileStore: () => ({ listFilesInFolder: boundary.list }),
      useDriveSearchStore: () => ({ showSearchModal: vi.fn() }),
      useNotificationStore: () => ({ error: boundary.error }),
      DriveTreeNodeFactory,
      DriveMimeTypes,
    })) {
      vi.stubGlobal(key, value);
    }
    boundary.context.startInfo = undefined;
    boundary.context.targetInfo = undefined;
    boundary.update.mockReset().mockResolvedValue({});
    boundary.list.mockReset().mockResolvedValue([]);
    boundary.savePreference.mockReset().mockResolvedValue(undefined);
    boundary.error.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    store = useDriveTreeStore();
    await flushPromises();
    boundary.list.mockClear();
  });

  afterEach(() => {
    unmount?.();
    unmount = undefined;
    disposePinia(pinia);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function fixture({ atRoot = false, unloaded = false, deep = false, nested = false } = {}) {
    const sourceChildren = [node('before'), node('asset'), node('after')];
    const target = node('target', unloaded ? [] : [node('existing')], !unloaded);
    const targetBranch = deep ? node('outer', [node('inner', [target])]) : nested ? node('outer', [target]) : target;
    const root = store.visibleRootNode;
    root.children = atRoot ? [...sourceChildren, targetBranch] : [node('source', sourceChildren), targetBranch];
    const source = atRoot ? root : root.children[0];
    const asset = source.children![1];
    const branch = root.children.at(-1)!;
    const destination = deep ? branch.children![0].children![0] : nested ? branch.children![0] : branch;
    const tree = shallowRef<(HeTreePublicInstance<DriveTreeNode> & {
      getSiblings: (stat: Stat<DriveTreeNode>) => Stat<DriveTreeNode>[];
    }) | null>(null);
    let controller!: ReturnType<typeof useDriveTreeController>;

    const Row = defineComponent({
      props: { stat: { type: Object, required: true } },
      setup(props) {
        const stat = toRef(() => props.stat as Stat<DriveTreeNode>);
        if (stat.value.data.isFolder) {
          useHeTreeChildrenSync({
            node: toRef(() => stat.value.data),
            stat,
            tree,
            reconcileOnMount: true,
          });
        }
        watch(() => store.openFolderIds.has(stat.value.data.id), (open) => {
          if (open && stat.value.data.loaded) {
            stat.value.open = true;
          }
        }, { immediate: true, flush: 'post' });
        return () => h('span', { 'data-row': stat.value.data.id }, stat.value.data.label);
      },
    });
    const wrapper = mount(defineComponent({
      setup() {
        controller = useDriveTreeController();
        return () => h(Draggable, {
          ref: tree,
          modelValue: store.nodes,
          updateBehavior: 'disabled',
          defaultOpen: true,
          watermark: false,
        }, { default: ({ stat }: { stat: Stat<DriveTreeNode> }) => h(Row, { stat }) });
      },
    }), { global: { plugins: [pinia] } });
    unmount = () => wrapper.unmount();
    const widget = tree.value!;
    const assetStat = widget.getStat(asset);
    const destinationStat = widget.getStat(destination);
    destinationStat.open = !unloaded && !deep;
    const oldParentStat = assetStat.parent;
    const originalStats = [...widget.getSiblings(assetStat)];

    function startDrag() {
      controller.handleBeforeDragStart(assetStat);
      boundary.context.startInfo = {
        tree: widget,
        dragNode: assetStat,
        parent: oldParentStat,
        indexBeforeDrop: 1,
      };
    }
    function drop(parent: Stat<DriveTreeNode> | null, { folderRow = false } = {}) {
      boundary.context.targetInfo = { tree: widget, parent: folderRow ? null : parent };
      if (folderRow) {
        controller.setPendingFolderDropTarget(parent!);
      }
      // he-tree moves the stat before emitting after-drop, sometimes to a different
      // placeholder parent than the folder row that actually received the drop.
      widget.move(assetStat, folderRow ? null : parent, 0);
      return controller.handleAfterDrop();
    }
    const hasRow = (id: string) => wrapper.find(`[data-row="${id}"]`).exists();
    return { asset, assetStat, controller, destination, destinationStat, drop, hasRow, oldParentStat, originalStats, root, source, startDrag, widget };
  }

  it.each([
    { atRoot: false, deep: false, label: 'loaded destination' },
    { atRoot: true, deep: false, label: 'visible-root source' },
    { atRoot: false, deep: true, label: 'maximum-depth destination' },
  ])('keeps its original position when Drive rejects a drop: $label', async ({ atRoot, deep }) => {
    const f = fixture({ atRoot, deep, unloaded: deep });
    let reject!: (error: Error) => void;
    boundary.update.mockReturnValueOnce(new Promise((_, fail) => {
      reject = fail;
    }));
    f.startDrag();
    const completion = f.drop(f.destinationStat, { folderRow: deep });
    expect(f.asset.loading).toBe(true);
    expect(f.assetStat.parent).toBe(f.oldParentStat);
    expect(f.widget.getSiblings(f.assetStat)).toEqual(f.originalStats);
    await Promise.resolve();
    reject(new Error('move rejected'));
    await completion;
    await nextTick();

    expect(f.asset.loading).toBe(false);
    expect(f.widget.getSiblings(f.assetStat)).toEqual(f.originalStats);
    expect(membership(f.source)?.slice(0, 3)).toEqual(['before', 'asset', 'after']);
    expect(membership(f.destination)).toEqual(deep ? [] : ['existing']);
    expect(store.visibleRootNode).toBe(f.root);
    expect(store.openFolderIds.size).toBe(0);
    expect(boundary.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      fileId: 'asset',
      addParents: 'target',
      removeParents: atRoot ? 'workspace' : 'source',
    }));
    expect(boundary.error).toHaveBeenCalledExactlyOnceWith('move rejected');
    expect(boundary.list).not.toHaveBeenCalled();
    expect(boundary.savePreference).not.toHaveBeenCalled();
  });

  it.each([false, true])('restores same-parent drops without a request (root source: %s)', async (atRoot) => {
    const f = fixture({ atRoot });
    f.startDrag();
    await f.drop(f.oldParentStat);
    expect(f.assetStat.parent).toBe(f.oldParentStat);
    expect(f.widget.getSiblings(f.assetStat)).toEqual(f.originalStats);
    expect(membership(f.source)?.slice(0, 3)).toEqual(['before', 'asset', 'after']);
    expect(boundary.update).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
    expect(store.openFolderIds.size).toBe(0);
  });

  it.each([false, true])('moves to a loaded destination exactly once and keeps the original node (root source: %s)', async (atRoot) => {
    const f = fixture({ atRoot });
    const existing = f.destination.children![0];
    // A prior destination list may already contain the item as a different object.
    f.destination.children = [existing, node('asset'), node('asset')];
    f.startDrag();
    await f.drop(f.destinationStat);
    await nextTick();
    expect(membership(f.source)).toEqual(atRoot ? ['before', 'after', 'target'] : ['before', 'after']);
    expect(f.destination.children).toEqual([existing, f.asset]);
    expect(f.destination.children![1]).toBe(f.asset);
    const newDestinationStat = f.widget.getStat(f.destination);
    expect(statOrder(newDestinationStat.children)).toEqual(['existing', 'asset']);
    expect(f.widget.getStat(f.asset).parent).toBe(newDestinationStat);
    expect(f.asset.loading).toBe(false);
    expect(store.openFolderIds.has('target')).toBe(true);
    expect(boundary.list).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('moves to an unloaded destination without leaving a stray widget child or loading the folder', async () => {
    const f = fixture({ unloaded: true });
    f.startDrag();
    await f.drop(f.destinationStat, { folderRow: true });
    await nextTick();
    expect(membership(f.source)).toEqual(['before', 'after']);
    expect(f.widget.has(f.asset)).toBe(false);
    expect(f.destination.loaded).toBe(false);
    expect(f.destination.children).toEqual([]);
    expect(f.destinationStat.children).toEqual([]);
    expect(store.openFolderIds.has('target')).toBe(false);
    expect(boundary.list).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('uses the visible root as a destination for an explicit null widget parent', async () => {
    const f = fixture();
    f.startDrag();
    await f.drop(null);
    await nextTick();
    expect(membership(f.source)).toEqual(['before', 'after']);
    expect(membership(f.root)).toEqual(['source', 'target', 'asset']);
    expect(f.widget.getStat(f.asset).parent ?? null).toBeNull();
    expect(statOrder(f.widget.getSiblings(f.widget.getStat(f.asset)))).toEqual(['source', 'target', 'asset']);
    expect(boundary.update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      fileId: 'asset',
      addParents: 'workspace',
      removeParents: 'source',
    }));
  });

  it.each(['none', 'navigation', 'preference'])('retains the commit through maximum-depth reveal (follow-up failure: %s)', async (failure) => {
    const f = fixture({ deep: true, unloaded: true });
    expect(f.destinationStat.level).toBe(TREE_MAX_DEPTH);
    if (failure === 'navigation') {
      boundary.list.mockRejectedValueOnce(new Error('navigation failed'));
    } else {
      boundary.list.mockResolvedValueOnce([file('asset')]);
    }
    if (failure === 'preference') {
      boundary.savePreference.mockRejectedValueOnce(new Error('preference failed'));
    }
    f.startDrag();
    await f.drop(f.destinationStat, { folderRow: true });
    expect(membership(f.source)).toEqual(['before', 'after']);
    expect(store.visibleRootNode.id).toBe('target');
    expect(store.visibleRootNode.loading).toBe(false);
    expect(boundary.list).toHaveBeenCalledExactlyOnceWith('target');
    if (failure === 'navigation') {
      expect(boundary.savePreference).not.toHaveBeenCalled();
    } else {
      expect(membership(store.visibleRootNode)).toEqual(['asset']);
      expect(boundary.savePreference).toHaveBeenCalledExactlyOnceWith({ lastVisibleRootFolderId: 'target' });
    }
    if (failure === 'none') {
      expect(boundary.error).not.toHaveBeenCalled();
    } else {
      expect(boundary.error).toHaveBeenCalledExactlyOnceWith(`${failure} failed`);
    }
  });

  it.each([false, true])('records a hover-opened destination only after Drive succeeds (accepted: %s)', async (accepted) => {
    const f = fixture();
    vi.useFakeTimers();
    f.destinationStat.open = false;
    f.startDrag();
    f.controller.setHoveredFolderTarget(f.destinationStat);
    await vi.advanceTimersByTimeAsync(1200);
    expect(f.destinationStat.open).toBe(true);
    expect(store.openFolderIds.has('target')).toBe(false);
    if (!accepted) {
      boundary.update.mockRejectedValueOnce(new Error('move rejected'));
    }
    await f.drop(f.destinationStat, { folderRow: true });
    expect(store.openFolderIds.has('target')).toBe(accepted);
    if (accepted) {
      expect(boundary.error).not.toHaveBeenCalled();
    } else {
      expect(f.destinationStat.open).toBe(false);
      expect(boundary.error).toHaveBeenCalledExactlyOnceWith('move rejected');
    }
  });

  it('reconciles a loaded nested destination that remounts after the move commits', async () => {
    const f = fixture({ nested: true });
    const ancestor = f.destinationStat.parent!;
    ancestor.open = false;
    f.destinationStat.open = false;
    await nextTick();
    expect(f.hasRow('target')).toBe(false);

    vi.useFakeTimers();
    const request = Promise.withResolvers<void>();
    boundary.update.mockReturnValueOnce(request.promise);
    f.startDrag();
    f.controller.setHoveredFolderTarget(ancestor);
    await vi.advanceTimersByTimeAsync(1200);
    expect(f.hasRow('target')).toBe(true);
    expect(store.openFolderIds.has(ancestor.data.id)).toBe(false);

    const completion = f.drop(f.destinationStat, { folderRow: true });
    await nextTick();
    expect(f.hasRow('target')).toBe(false);
    expect(f.asset.loading).toBe(true);
    expect(membership(f.source)).toEqual(['before', 'asset', 'after']);

    request.resolve();
    await completion;
    await nextTick();
    expect(f.hasRow('target')).toBe(true);
    expect(f.destinationStat.open).toBe(false);
    f.destinationStat.open = true;
    await nextTick();
    expect(f.hasRow('asset')).toBe(true);
    expect(membership(f.source)).toEqual(['before', 'after']);
    expect(membership(f.destination)).toEqual(['existing', 'asset']);
    expect(f.destination.children![1]).toBe(f.asset);
    expect(statOrder(f.destinationStat.children)).toEqual(['existing', 'asset']);
    expect(f.destinationStat.children[1].data).toBe(f.asset);
    expect(boundary.list).not.toHaveBeenCalled();
    expect(boundary.error).not.toHaveBeenCalled();
  });

  it('leaves a DriveTree Source payload for the canvas and never moves the item', async () => {
    const f = fixture();
    f.startDrag();
    f.controller.handleTreeLeave();
    await f.controller.handleAfterDrop();
    // The canvas reads the shared payload to resolve its asset, then clears it.
    expect(store.draggedFileDragPayload).toEqual({ nodeId: 'asset', eligibility: 'eligible' });
    store.draggedFileDragPayload = null;
    expect(f.controller.draggedFileDragPayload.value).toBeNull();
    expect(boundary.update).not.toHaveBeenCalled();
    expect(membership(f.source)).toEqual(['before', 'asset', 'after']);
    expect(f.assetStat.parent).toBe(f.oldParentStat);
  });
});
