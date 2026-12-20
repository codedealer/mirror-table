import type {
  AppProperties,
  AssetPropertiesKind,
  DriveFile,
  DriveTreeNode,
} from '~/models/types';
import type { DriveFileDragPayload } from '~/utils/heTree';
import { acceptHMRUpdate, defineStore } from 'pinia';
import { DriveTreeNodeFactory } from '~/models/DriveTreeNode';
import { DataRetrievalStrategies, DriveMimeTypes } from '~/models/types';

import { buildNodes, convertToBlob, moveFile } from '~/utils/driveOps';
import driveWorkspaceSentinel from '~/utils/driveWorkspaceSentinel';
import { extractErrorMessage } from '~/utils/extractErrorMessage';

const createVisibleRootNode = (id = '') => {
  return {
    id,
    label: '',
    isFolder: true,
    loaded: false,
    loading: false,
    disabled: false,
  } as DriveTreeNode;
};

const reconcileNodes = (
  existingChildren: DriveTreeNode[] | undefined,
  nextChildren: DriveTreeNode[],
) => {
  const existingById = new Map((existingChildren ?? []).map(child => [child.id, child]));

  return nextChildren.map((nextChild) => {
    const existingChild = existingById.get(nextChild.id);

    if (!existingChild || existingChild.isFolder !== nextChild.isFolder) {
      return nextChild;
    }

    existingChild.label = nextChild.label;
    existingChild.icon = nextChild.icon;
    existingChild.disabled = nextChild.disabled;
    existingChild.sendToSceneAvailable = nextChild.sendToSceneAvailable;

    if (!existingChild.isFolder) {
      existingChild.loaded = nextChild.loaded;
    }

    return existingChild;
  });
};

export const useDriveTreeStore = defineStore('drive-tree', () => {
  const visibleRootNode = ref<DriveTreeNode>(createVisibleRootNode());
  const openFolderIds = ref(new Set<string>());
  const draggedFileDragPayload = ref<DriveFileDragPayload | null>(null);

  const nodes = computed(() => {
    return visibleRootNode.value.children ?? [];
  });

  const driveStore = useDriveStore();
  const userStore = useUserStore();
  const driveSearchStore = useDriveSearchStore();

  const { isReady } = storeToRefs(driveStore);
  const { profile, user } = storeToRefs(userStore);

  const canonicalRootId = computed(() => {
    return profile.value?.settings.driveFolderId ?? '';
  });

  const isCanonicalRootVisible = computed(() => {
    if (!profile.value) {
      // passthrough until initialized
      return true;
    }

    return visibleRootNode.value.id === canonicalRootId.value;
  });

  let activeProfileUid: string | null = null;
  let navigationChoice: symbol | undefined;
  const pendingChildLoads = new Set<() => void>();

  const captureNavigationGuard = () => {
    const uid = activeProfileUid;
    const choice = navigationChoice;
    return () => choice === navigationChoice && uid === activeProfileUid && !!profile.value;
  };

  const beginNavigation = () => {
    navigationChoice = Symbol('Drive navigation choice');
    // Parent lookup can keep the old root on screen. Release its pending child
    // loaders now so their late completions cannot clear the new choice's loading.
    pendingChildLoads.forEach(finish => finish());
    return captureNavigationGuard();
  };
  const setNodeLoading = (node: DriveTreeNode, loading: boolean) => {
    node.loading = loading;
    if (node.children) {
      node.children.forEach(child => setNodeLoading(child, loading));
    }
  };

  const setFolderOpen = (folderId: string, open: boolean) => {
    const nextOpenFolderIds = new Set(openFolderIds.value);

    if (open) {
      nextOpenFolderIds.add(folderId);
    } else {
      nextOpenFolderIds.delete(folderId);
    }

    openFolderIds.value = nextOpenFolderIds;
  };

  const loadChildren = async (
    node: DriveTreeNode,
    options?: { silentErrors?: boolean; isCurrent?: () => boolean },
  ) => {
    const root = visibleRootNode.value;
    const isCurrentChoice = options?.isCurrent ?? captureNavigationGuard();
    const isCurrent = () => isCurrentChoice() && visibleRootNode.value === root;
    if (!isCurrent()) {
      return false;
    }

    const finish = () => {
      if (pendingChildLoads.delete(finish)) {
        setNodeLoading(node, false);
      }
    };
    pendingChildLoads.add(finish);
    try {
      setNodeLoading(node, true);

      const driveFileStore = useDriveFileStore();
      const files = await driveFileStore.listFilesInFolder(node.id);
      if (!isCurrent()) {
        return false;
      }

      node.children = reconcileNodes(node.children, buildNodes(files));
      node.loaded = true;
      return true;
    } catch (e) {
      if (!options?.silentErrors && isCurrent()) {
        useNotificationStore().error(extractErrorMessage(e));
      }
      return false;
    } finally {
      finish();
    }
  };

  const navigateToRoot = async (
    newVisibleRootNode: DriveTreeNode | undefined,
    isCurrent: () => boolean,
    mode: 'explicit' | 'restore' | 'initialize',
  ) => {
    if (!isCurrent()) {
      return false;
    }

    visibleRootNode.value = newVisibleRootNode === undefined
      ? createVisibleRootNode(canonicalRootId.value)
      : {
          id: newVisibleRootNode.id,
          label: newVisibleRootNode.label,
          isFolder: newVisibleRootNode.isFolder,
          loaded: false,
          loading: false,
          disabled: newVisibleRootNode.disabled,
          ...(newVisibleRootNode.icon !== undefined && { icon: newVisibleRootNode.icon }),
        };
    const selectedRoot = visibleRootNode.value;
    selectedRoot.loading = true;

    if (mode === 'restore' && !selectedRoot.id) {
      selectedRoot.loading = false;
      return false;
    }
    const explicit = mode === 'explicit';
    // Restoring an existing preference must never prompt for or provision a workspace.
    if (mode !== 'restore') {
      try {
        const workspaceFolderId = await driveWorkspaceSentinel({ isCurrent });
        if (!isCurrent()) {
          return false;
        }
        if (!newVisibleRootNode && workspaceFolderId) {
          // The profile snapshot may not have received the newly provisioned workspace ID yet.
          selectedRoot.id = workspaceFolderId;
        }
      } catch (e) {
        if (isCurrent()) {
          selectedRoot.loading = false;
          if (explicit) {
            useNotificationStore().error(extractErrorMessage(e));
          }
        }
        return false;
      }
    }

    const loaded = await loadChildren(selectedRoot, { silentErrors: !explicit, isCurrent });
    if (!loaded || !isCurrent()) {
      return false;
    }
    if (explicit) {
      try {
        await userStore.updateProfileSettings({ lastVisibleRootFolderId: selectedRoot.id });
      } catch (e) {
        if (isCurrent()) {
          useNotificationStore().error(extractErrorMessage(e));
        }
      }
    }
    return isCurrent();
  };

  const setVisibleRootFolder = async (node?: DriveTreeNode) => {
    if (!profile.value) {
      throw new Error('Setting visible Drive root when profile is not loaded');
    }
    return await navigateToRoot(node, beginNavigation(), 'explicit');
  };

  const resetVisibleRootFolder = async () => {
    return await setVisibleRootFolder();
  };
  const refreshVisibleRootFolder = async (options?: { onlyIfFolderId?: string }) => {
    const visibleRootId = visibleRootNode.value.id;

    if (!visibleRootId) {
      return false;
    }

    if (options?.onlyIfFolderId && options.onlyIfFolderId !== visibleRootId) {
      return false;
    }

    return await loadChildren(visibleRootNode.value);
  };

  watch(
    [() => user.value?.uid ?? null, profile, isReady],
    async ([uid, currentProfile, driveReady]) => {
      const profileUid = currentProfile ? uid : null;
      if (profileUid !== activeProfileUid) {
        activeProfileUid = profileUid;
        navigationChoice = undefined;
        pendingChildLoads.forEach(finish => finish());
        visibleRootNode.value = createVisibleRootNode();
        openFolderIds.value = new Set();
      }

      if (!profileUid || !currentProfile || !driveReady || navigationChoice) {
        return;
      }

      const isCurrent = beginNavigation();
      const savedRootId = currentProfile.settings.lastVisibleRootFolderId;
      if (savedRootId) {
        try {
          const driveFileStore = useDriveFileStore();
          const { file } = await driveFileStore.getFile(savedRootId, DataRetrievalStrategies.SOURCE);
          if (!isCurrent()) {
            return;
          }

          if (file && !file.trashed && file.mimeType === DriveMimeTypes.FOLDER) {
            const restored = await navigateToRoot(DriveTreeNodeFactory(file), isCurrent, 'restore');
            if (restored || !isCurrent()) {
              return;
            }
          }
        } catch {
          // An inaccessible preference is not an initialization error.
        }
      }

      if (isCurrent()) {
        await navigateToRoot(undefined, isCurrent, savedRootId ? 'restore' : 'initialize');
      }
    },
    { immediate: true, flush: 'sync' },
  );

  const setVisibleRootToParent = async () => {
    const rootNode = visibleRootNode.value;
    if (!profile.value || !rootNode.id) {
      return false;
    }

    const isCurrent = beginNavigation();
    const driveFileStore = useDriveFileStore();
    rootNode.loading = true;
    let parentNode: DriveTreeNode;
    try {
      let rootFile: DriveFile | undefined;
      try {
        ({ file: rootFile } = await driveFileStore.getFile(rootNode.id, DataRetrievalStrategies.CACHE_ONLY));
      } catch {
        // If cache is missing, we cannot resolve parent without fetching.
        return false;
      }

      const parentId = rootFile?.parents?.[0];
      if (!isCurrent() || !parentId) {
        return false;
      }

      const { file: parentFile } = await driveFileStore.getFile(parentId);
      if (!isCurrent()) {
        return false;
      }
      if (!parentFile) {
        throw new Error('Parent file not found');
      }
      parentNode = DriveTreeNodeFactory(parentFile);
    } catch (e) {
      if (isCurrent()) {
        useNotificationStore().error(extractErrorMessage(e));
      }
      return false;
    } finally {
      if (isCurrent()) {
        rootNode.loading = false;
      }
    }

    return await navigateToRoot(parentNode, isCurrent, 'explicit');
  };
  const createChild = async (
    nameOrFile: string | File,
    parent: DriveTreeNode,
    appProperties?: AppProperties,
  ) => {
    let success = false;

    try {
      setNodeLoading(parent, true);

      const driveFileStore = useDriveFileStore();
      await driveFileStore.createFile(nameOrFile, parent.id, appProperties);

      // update and unfold the parent folder
      success = await loadChildren(parent);
      if (success) {
        setFolderOpen(parent.id, true);
      }
    } catch (e) {
      const notificationStore = useNotificationStore();
      notificationStore.error(extractErrorMessage(e));
      console.error(e);
    } finally {
      setNodeLoading(parent, false);
    }

    return success;
  };

  const removeFile = async (node: DriveTreeNode, restore = false) => {
    try {
      setNodeLoading(node, true);

      const driveFileStore = useDriveFileStore();
      await driveFileStore.removeFile(node.id, restore);

      if (node.isFolder && !restore) {
        // Folder will be collapsed by the tree component when disabled
      }

      node.disabled = !restore;
    } catch (e) {
      const notificationStore = useNotificationStore();
      notificationStore.error(extractErrorMessage(e));
      console.error(e);
    } finally {
      setNodeLoading(node, false);
    }
  };

  const setNodeLabel = (node: DriveTreeNode, label: string) => {
    node.label = label;
  };

  const importImages = async (
    kind: AssetPropertiesKind,
    parentNode: DriveTreeNode,
  ) => {
    const { importImagesAsAssets } = useTableImportImagesAsScenes();

    await importImagesAsAssets(kind, parentNode);
  };

  const importTextAssets = async (parentNode: DriveTreeNode) => {
    const userStore = useUserStore();
    const notificationStore = useNotificationStore();
    const workspaceFolderId = userStore.profile?.settings.driveFolderId;

    if (!workspaceFolderId) {
      notificationStore.error('User workspace folder not configured');
      return;
    }

    try {
      const { buildPicker } = usePicker();

      const pickedDocs = await new Promise<Array<{ id: string; name?: string }> | null>((resolve, reject) => {
        void buildPicker({
          parentId: workspaceFolderId,
          uploadParentId: parentNode.id,
          template: PickerViewTemplates.ALL,
          allowMultiSelect: true,
          allowUpload: true,
          callback: (result) => {
            if (
              result.action === google.picker.Action.PICKED
              && result.docs?.length
            ) {
              resolve(
                result.docs
                  .map(doc => ({ id: doc.id, name: doc.name }))
                  .filter(doc => !!doc.id),
              );
              return;
            }

            if (
              result.action === google.picker.Action.CANCEL
              || result.action === google.picker.Action.PICKED
            ) {
              resolve(null);
            }
          },
        }).catch(reject);
      });

      if (!pickedDocs?.length) {
        return;
      }

      const driveFileStore = useDriveFileStore();

      setNodeLoading(parentNode, true);

      let successCount = 0;
      let failureCount = 0;

      try {
        for (const pickedDoc of pickedDocs) {
          const fallbackName = pickedDoc.name || pickedDoc.id;

          try {
            const { file, error } = await driveFileStore.getFile(
              pickedDoc.id,
              DataRetrievalStrategies.SOURCE,
            );

            if (error || !file) {
              throw error ?? new Error(`Selected file "${fallbackName}" not found`);
            }

            if (file.mimeType !== DriveMimeTypes.MARKDOWN) {
              notificationStore.error(`Skipped "${file.name || fallbackName}": only .md files are supported`);
              continue;
            }

            const appProperties = AssetPropertiesFactory({
              type: AppPropertiesTypes.ASSET,
              kind: AssetPropertiesKinds.TEXT,
            });

            // Picker uploads already create the file in uploadParentId.
            // Reuse the selected file when it is already in the target folder.
            const isAlreadyInTargetFolder = !!file.parents?.includes(parentNode.id);
            if (isAlreadyInTargetFolder) {
              await driveFileStore.saveFile(file.id, appProperties);
              successCount++;
              continue;
            }

            const media = await driveFileStore.downloadMedia(
              file,
              DataRetrievalStrategies.SOURCE,
              DataRetrievalStrategies.SOURCE,
            );

            if (!media) {
              throw new Error(`Failed to download "${file.name || fallbackName}"`);
            }

            const fileName = file.name.toLowerCase().endsWith('.md') ? file.name : `${file.name}.md`;
            const markdownBlob = await convertToBlob(media);
            const markdownFile = new File([markdownBlob], fileName, { type: DriveMimeTypes.MARKDOWN });

            await driveFileStore.createFile(markdownFile, parentNode.id, appProperties);
            successCount++;
          } catch (e) {
            failureCount++;
            console.error(e);
            notificationStore.error(`Failed to import "${fallbackName}": ${extractErrorMessage(e)}`);
          }
        }

        if (successCount > 0) {
          await loadChildren(parentNode);
          setFolderOpen(parentNode.id, true);
        }
      } finally {
        setNodeLoading(parentNode, false);
      }

      if (successCount > 0) {
        notificationStore.success(
          failureCount > 0
            ? `Imported ${successCount} text asset(s), ${failureCount} failed`
            : `Successfully imported ${successCount} text asset(s)`,
        );
      }
    } catch (e) {
      notificationStore.error(extractErrorMessage(e));
      console.error(e);
    }
  };

  const moveNode = async (
    node: DriveTreeNode,
    oldParent: DriveTreeNode,
    newParent: DriveTreeNode,
  ): Promise<boolean> => {
    try {
      setNodeLoading(node, true);

      await moveFile(node.id, oldParent.id, newParent.id);
    } catch (e) {
      const notificationStore = useNotificationStore();
      notificationStore.error(extractErrorMessage(e));
      console.error(e);
      return false;
    } finally {
      setNodeLoading(node, false);
    }

    if (oldParent.children) {
      oldParent.children = oldParent.children.filter(child => child.id !== node.id);
    }
    if (newParent.loaded) {
      const children = newParent.children ?? [];
      newParent.children = [...children.filter(child => child.id !== node.id), node];
    }
    return true;
  };

  return {
    nodes,
    canonicalRootId,
    visibleRootNode,
    draggedFileDragPayload,
    isCanonicalRootVisible,
    setVisibleRootFolder,
    resetVisibleRootFolder,
    refreshVisibleRootFolder,
    setVisibleRootToParent,
    loadChildren,
    createChild,
    removeFile,
    moveNode,
    setNodeLoading,
    setNodeLabel,
    openFolderIds,
    setFolderOpen,
    importImages,
    importTextAssets,
    showSearchModal: driveSearchStore.showSearchModal,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useDriveTreeStore, import.meta.hot));
}
