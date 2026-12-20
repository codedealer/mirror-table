import type { Stat } from '@he-tree/tree-utils';
import type { DriveTreeNode } from '~/models/types';
import type { CanvasDropEligibility, DriveTreeDragOpenProgress } from '~/utils/heTree';
import { dragContext } from '@he-tree/vue';
import { useEventListener } from '@vueuse/core';
import { TREE_MAX_DEPTH } from '~/models/types';

const DRAG_OPEN_DELAY = 1200;

export const useDriveTreeController = () => {
  const driveTreeStore = useDriveTreeStore();
  const { draggedFileDragPayload } = storeToRefs(driveTreeStore);

  const isDragging = ref(false);
  const hoveredFolderTarget = ref<Stat<DriveTreeNode> | null>(null);
  const pendingFolderDropTarget = ref<Stat<DriveTreeNode> | null>(null);
  const dragOpenProgress = ref<DriveTreeDragOpenProgress | null>(null);
  let dragOpenTimer: ReturnType<typeof setTimeout> | null = null;
  const hoverOpenedFolders = new Set<Stat<DriveTreeNode>>();

  const clearHoverTimer = () => {
    if (dragOpenTimer) {
      clearTimeout(dragOpenTimer);
      dragOpenTimer = null;
    }
  };

  onBeforeUnmount(() => {
    clearHoverTimer();
  });

  const clearHoveredFolderTarget = (folderId?: string) => {
    if (folderId && hoveredFolderTarget.value?.data.id !== folderId) {
      return;
    }

    clearHoverTimer();
    hoveredFolderTarget.value = null;
    dragOpenProgress.value = null;
  };

  const clearDragState = ({ keepSharedPayload = false }: { keepSharedPayload?: boolean } = {}) => {
    clearHoverTimer();
    isDragging.value = false;
    hoveredFolderTarget.value = null;
    pendingFolderDropTarget.value = null;
    dragOpenProgress.value = null;
    for (const stat of hoverOpenedFolders) {
      if (!driveTreeStore.openFolderIds.has(stat.data.id)) {
        stat.open = false;
      }
    }
    hoverOpenedFolders.clear();
    if (!keepSharedPayload) {
      draggedFileDragPayload.value = null;
    }
  };

  // Drag sessions can finish outside both tree and canvas (for example, dropping on browser chrome).
  // Always clear shared payload at dragend so a stale payload cannot be reused by a later, unrelated drag.
  const handleGlobalDragEnd = () => {
    clearDragState();
  };

  if (import.meta.client) {
    useEventListener(window, 'dragend', handleGlobalDragEnd);
  }

  const handleTreeLeave = () => {
    // Leaving the tree is expected for external drops (for example, canvas).
    // Keep the shared drag payload until drop completes, but reset folder-target UI state.
    clearDragState({ keepSharedPayload: true });
  };

  const setHoveredFolderTarget = (stat: Stat<DriveTreeNode>) => {
    if (!isDragging.value || hoveredFolderTarget.value === stat) {
      return;
    }

    clearHoverTimer();
    hoveredFolderTarget.value = stat;
    dragOpenProgress.value = null;

    if (stat.open || stat.level >= TREE_MAX_DEPTH) {
      return;
    }

    dragOpenProgress.value = {
      folderId: stat.data.id,
      startedAt: Date.now(),
      duration: DRAG_OPEN_DELAY,
    };

    dragOpenTimer = setTimeout(async () => {
      if (hoveredFolderTarget.value !== stat) {
        return;
      }

      const loaded = stat.data.loaded || await driveTreeStore.loadChildren(stat.data);
      if (hoveredFolderTarget.value === stat) {
        if (loaded && !stat.open) {
          // Hover opens a path for browsing; dropping does not persist it until Drive succeeds.
          stat.open = true;
          hoverOpenedFolders.add(stat);
        }
        dragOpenProgress.value = null;
      }
    }, DRAG_OPEN_DELAY);
  };

  const setPendingFolderDropTarget = (stat: Stat<DriveTreeNode>) => {
    pendingFolderDropTarget.value = stat;
    hoveredFolderTarget.value = stat;
    clearHoverTimer();
    dragOpenProgress.value = null;
  };

  const eachDraggable = (stat: Stat<DriveTreeNode>) => {
    const node = stat.data;
    return !node.loading && !node.disabled;
  };

  const eachDroppable = (stat: Stat<DriveTreeNode>) => {
    return stat.data.isFolder && !stat.data.disabled;
  };

  const rootDroppable = () => {
    return true;
  };

  const restoreOriginalPosition = ({ tree, dragNode, parent, indexBeforeDrop }: typeof dragContext.startInfo) => {
    if (dragNode.parent === parent && tree.getSiblings(dragNode)[indexBeforeDrop] === dragNode) {
      return;
    }
    tree.batchUpdate(() => {
      tree.move(dragNode, parent, indexBeforeDrop);
    });
  };

  const handleBeforeDragStart = (draggedStat?: Stat<DriveTreeNode>) => {
    clearDragState();
    isDragging.value = true;

    if (!draggedStat) {
      return;
    }

    const nodeId = draggedStat.data.id;
    const eligibility: CanvasDropEligibility = draggedStat.data.sendToSceneAvailable ? 'eligible' : 'ineligible';

    draggedFileDragPayload.value = {
      nodeId,
      eligibility,
    };
  };

  const handleAfterDrop = async () => {
    const ctx = dragContext;
    if (!ctx?.startInfo) {
      clearDragState();
      return;
    }

    const { startInfo, targetInfo } = ctx;
    const draggedStat = startInfo.dragNode as Stat<DriveTreeNode>;
    const draggedNode = draggedStat.data;

    // External drops occur when the drag finishes outside this tree.
    // Root drops inside the tree can still have parent=null, so rely on tree identity.
    const droppedInThisTree = targetInfo?.tree === startInfo.tree;
    const isExternalDrop = !pendingFolderDropTarget.value && !droppedInThisTree;

    // For external drops (canvas), keep shared payload until target drop lifecycle consumes it.
    // This avoids racing source-side cleanup against canvas drop handlers.
    if (isExternalDrop) {
      clearDragState({ keepSharedPayload: true });
      return;
    }

    const root = driveTreeStore.visibleRootNode;
    const oldParentNode: DriveTreeNode = startInfo.parent?.data ?? root;
    const resolvedTargetStat = pendingFolderDropTarget.value
      ?? (targetInfo?.parent as Stat<DriveTreeNode> | null | undefined);
    const newParentNode = resolvedTargetStat?.data ?? root;
    const revealAsRoot = resolvedTargetStat && resolvedTargetStat.level >= TREE_MAX_DEPTH;
    const foldersToOpen: string[] = [];
    if (!revealAsRoot && resolvedTargetStat) {
      if (resolvedTargetStat.open) {
        foldersToOpen.push(newParentNode.id);
      }
      for (let ancestor = resolvedTargetStat.parent; ancestor; ancestor = ancestor.parent) {
        if (hoverOpenedFolders.has(ancestor)) {
          foldersToOpen.push(ancestor.data.id);
        }
      }
    }

    // he-tree already repositioned its stat. Keep showing the original position until
    // Drive commits; the store's child collections then drive the widget update.
    restoreOriginalPosition(startInfo);
    clearDragState();
    if (newParentNode.id === oldParentNode.id) {
      return;
    }

    const moved = await driveTreeStore.moveNode(draggedNode, oldParentNode, newParentNode);
    if (!moved) {
      return;
    }

    if (revealAsRoot) {
      await driveTreeStore.setVisibleRootFolder(newParentNode);
      return;
    }

    for (const folderId of foldersToOpen) {
      driveTreeStore.setFolderOpen(folderId, true);
    }
  };

  return {
    isDragging,
    hoveredFolderTarget,
    dragOpenProgress,
    draggedFileDragPayload,
    clearDragState,
    clearHoveredFolderTarget,
    setHoveredFolderTarget,
    setPendingFolderDropTarget,
    eachDraggable,
    eachDroppable,
    rootDroppable,
    handleTreeLeave,
    handleBeforeDragStart,
    handleAfterDrop,
  };
};
