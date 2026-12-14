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
  let initializedProfileUid: string | null = null;
  let initializationGeneration = 0;

  const captureProfileGuard = () => {
    const uid = user.value?.uid ?? null;
    const generation = initializationGeneration;

    return () => generation === initializationGeneration
      && (user.value?.uid ?? null) === uid
      && !!profile.value;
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
    let success = false;

    try {
      setNodeLoading(node, true);

      const driveFileStore = useDriveFileStore();
      const nextChildren = buildNodes(await driveFileStore.listFilesInFolder(node.id));

      node.children = reconcileNodes(node.children, nextChildren);

      node.loaded = true;
      success = true;
    } catch (e) {
      if (!options?.silentErrors && (!options?.isCurrent || options.isCurrent())) {
        const notificationStore = useNotificationStore();
        notificationStore.error(extractErrorMessage(e));
      }
    } finally {
      if (node) {
        setNodeLoading(node, false);
      }
    }

    return success;
  };

  const setVisibleRootFolder = async (
    newVisibleRootNode?: DriveTreeNode,
    options: { persist?: boolean; silentErrors?: boolean; isCurrent?: () => boolean } = {},
  ) => {
    let success = false;

    if (!profile.value) {
      throw new Error('Setting visible Drive root when profile is not loaded');
    }

    const isCurrent = options.isCurrent ?? captureProfileGuard();
    let selectedRoot: DriveTreeNode | undefined;
    try {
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
      selectedRoot = visibleRootNode.value;
      selectedRoot.loading = true;

      const workspaceFolderId = await driveWorkspaceSentinel();
      if (!isCurrent()) {
        return false;
      }
      if (!newVisibleRootNode && workspaceFolderId) {
        // The sentinel may have just provisioned the workspace, while the profile
        // snapshot that updates canonicalRootId is still in flight.
        selectedRoot.id = workspaceFolderId;
      }

      success = await loadChildren(selectedRoot, {
        silentErrors: options.silentErrors,
        isCurrent,
      });
      if (success && options.persist !== false && isCurrent() && visibleRootNode.value === selectedRoot) {
        try {
          await userStore.updateProfileSettings({ lastVisibleRootFolderId: selectedRoot.id });
        } catch (e) {
          if (isCurrent()) {
            const notificationStore = useNotificationStore();
            notificationStore.error(extractErrorMessage(e));
          }
        }
      }
    } catch (e) {
      if (!options.silentErrors && isCurrent()) {
        const notificationStore = useNotificationStore();
        notificationStore.error(extractErrorMessage(e));
      }
    } finally {
      if (selectedRoot) {
        selectedRoot.loading = false;
      }
    }

    return success;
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
      if (uid !== activeProfileUid) {
        activeProfileUid = uid;
        initializationGeneration++;
        initializedProfileUid = null;
        visibleRootNode.value = createVisibleRootNode();
        openFolderIds.value = new Set();
      }

      if (!uid || !currentProfile || !driveReady || initializedProfileUid === uid) {
        return;
      }

      initializedProfileUid = uid;
      const generation = initializationGeneration;
      const isCurrent = () => generation === initializationGeneration
        && user.value?.uid === uid
        && !!profile.value;
      const savedRootId = currentProfile.settings.lastVisibleRootFolderId;

      if (savedRootId) {
        try {
          const driveFileStore = useDriveFileStore();
          const { file } = await driveFileStore.getFile(savedRootId, DataRetrievalStrategies.SOURCE);
          if (!isCurrent()) {
            return;
          }

          if (file && !file.trashed && file.mimeType === DriveMimeTypes.FOLDER) {
            const restored = await setVisibleRootFolder(DriveTreeNodeFactory(file), {
              persist: false,
              silentErrors: true,
              isCurrent,
            });
            if (restored || !isCurrent()) {
              return;
            }
          }
        } catch {
          // A stale or inaccessible preference is not an initialization error.
        }
      }

      if (isCurrent()) {
        await setVisibleRootFolder(undefined, { persist: false, isCurrent });
      }
    },
    { immediate: true, flush: 'sync' },
  );

  const setVisibleRootToParent = async () => {
    if (!profile.value) {
      return false;
    }

    const isCurrent = captureProfileGuard();
    const rootNode = visibleRootNode.value;
    const isCurrentRoot = () => isCurrent() && visibleRootNode.value === rootNode;
    const driveFileStore = useDriveFileStore();
    if (!rootNode.id) {
      return false;
    }

    let rootFile: DriveFile | undefined;
    try {
      ({ file: rootFile } = await driveFileStore.getFile(
        rootNode.id,
        DataRetrievalStrategies.CACHE_ONLY,
      ));
    } catch {
      // If cache is missing, we cannot resolve parent without fetching.
      return false;
    }

    if (!isCurrentRoot()) {
      return false;
    }

    if (!rootFile?.parents) {
      return false;
    }

    const parentId = rootFile.parents[0];

    if (!parentId) {
      return false;
    }

    let parentNode: DriveTreeNode;
    try {
      rootNode.loading = true;

      const { file: parentFile } = await driveFileStore.getFile(parentId);
      if (!isCurrentRoot()) {
        return false;
      }

      if (!parentFile) {
        throw new Error('Parent file not found');
      }

      parentNode = DriveTreeNodeFactory(parentFile);
    } catch (e) {
      if (isCurrentRoot()) {
        const notificationStore = useNotificationStore();
        notificationStore.error(extractErrorMessage(e));
      }
      return false;
    } finally {
      rootNode.loading = false;
    }

    if (!isCurrentRoot()) {
      return false;
    }

    return await setVisibleRootFolder(parentNode, { isCurrent });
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
              && result.docs.length > 0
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
  ) => {
    try {
      setNodeLoading(node, true);

      await moveFile(node.id, oldParent.id, newParent.id);

      // Update store data in-place so it stays consistent with the tree's visual state.
      // Calling loadChildren would create new node objects and orphan existing stats.
      if (oldParent.children) {
        oldParent.children = oldParent.children.filter(c => c.id !== node.id);
      }
      if (newParent.loaded) {
        const nextChildren = newParent.children ?? [];
        if (!nextChildren.some(child => child.id === node.id)) {
          newParent.children = [...nextChildren, node];
        }
      }
    } catch (e) {
      const notificationStore = useNotificationStore();
      notificationStore.error(extractErrorMessage(e));
      console.error(e);
    } finally {
      setNodeLoading(node, false);
    }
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
