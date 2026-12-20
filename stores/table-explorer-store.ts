import type {
  CollectionReference,
  DocumentData,
  DocumentReference,
  WithFieldValue,
} from 'firebase/firestore';
import type { Category, Scene, TreeNode } from '~/models/types';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

type ReloadPhase = 'read-back' | 'reconciliation' | 'listing';
type SaveOutcome =
  | { status: 'rejected' }
  | { status: 'saved' | 'compensated' | 'cleanup-failed'; id: string }
  | { status: 'reload-required'; id: string; phase: ReloadPhase };

export const useTableExplorerStore = defineStore('table-explorer', () => {
  const tableStore = useTableStore();
  const { $db } = useNuxtApp();

  const isReady = computed(() => {
    return !!tableStore.table;
  });

  const categoriesRef = computed(() => {
    if (!tableStore.table) {
      return;
    }

    return collection($db, 'tables', tableStore.table.id, 'categories')
      .withConverter(firestoreDataConverter<Category>());
  });

  const scenesRef = computed(() => {
    if (!tableStore.table) {
      return;
    }

    return collection($db, 'tables', tableStore.table.id, 'scenes')
      .withConverter(firestoreDataConverter<Scene>());
  });

  const categories = ref<Record<string, Category>>({});
  const scenes = ref<Record<string, Scene>>({});
  const openCategoryIds = ref(new Set<string>());

  const rootNode = ref<TreeNode | undefined>();

  const nodes = computed(() => {
    return rootNode.value?.children ?? [];
  });

  const setNodeLoading = (node: TreeNode, loading: boolean) => {
    node.loading = loading;
    if (node.children) {
      node.children.forEach(child => setNodeLoading(child, loading));
    }
  };

  const setCategoryOpen = (categoryId: string, open: boolean) => {
    const nextOpenCategoryIds = new Set(openCategoryIds.value);

    if (open) {
      nextOpenCategoryIds.add(categoryId);
    } else {
      nextOpenCategoryIds.delete(categoryId);
    }

    openCategoryIds.value = nextOpenCategoryIds;
  };

  const reconcileNodes = (currentNodes: TreeNode[] | undefined, nextNodes: TreeNode[]) => {
    const currentById = new Map((currentNodes ?? []).map(node => [node.id, node]));

    return nextNodes.map((nextNode) => {
      const currentNode = currentById.get(nextNode.id);

      if (!currentNode) {
        return nextNode;
      }

      Object.assign(currentNode, nextNode);
      return currentNode;
    });
  };

  const loadChildren = async (node: TreeNode, notifyOnError = true) => {
    setNodeLoading(node, true);

    try {
      const categoriesQuery = query(
        categoriesRef.value!,
        where('parentId', '==', node.id),
        where('deleted', '==', false),
        orderBy('createdAt', 'asc'),
        limit(50),
      );
      const scenesQuery = query(
        scenesRef.value!,
        where('categoryId', '==', node.id),
        where('deleted', '==', false),
        orderBy('createdAt', 'asc'),
        limit(50),
      );

      const { docs: childCategories } = await getDocs(categoriesQuery);
      const { docs: childScenes } = await getDocs(scenesQuery);
      const newNodes = [
        ...childCategories.map((doc) => {
          const category = doc.data();
          categories.value[category.id] = category;
          return ExplorerTreeNodeFactory(category);
        }),
        ...childScenes.map((doc) => {
          const scene = doc.data();
          scenes.value[scene.id] = scene;
          return ExplorerTreeNodeFactory(scene);
        }),
      ];

      node.children = reconcileNodes(node.children, newNodes);
      node.loaded = true;
      return true;
    } catch (error) {
      console.error(error);
      if (notifyOnError) {
        useNotificationStore().error(extractErrorMessage(error));
      }
      return false;
    } finally {
      setNodeLoading(node, false);
    }
  };

  watchEffect(() => {
    if (
      !tableStore.table
      || !tableStore.permissions.isOwner
      || rootNode.value
    ) {
      return;
    }

    rootNode.value = {
      id: tableStore.table.rootCategoryId,
      label: tableStore.table.title,
      isFolder: true,
      loaded: false,
      loading: false,
      disabled: false,
    };
  });

  let rootLoadTries = 0;

  watchEffect(async () => {
    if (
      !rootNode.value
      || rootNode.value.loading
      || rootNode.value.loaded
      || rootLoadTries > 0
    ) {
      return;
    }

    rootLoadTries++;
    await loadChildren(rootNode.value);
  });

  const toggleCategory = async (node: TreeNode) => {
    if (!node.isFolder) {
      return;
    }

    if (node.loaded) {
      return true;
    }

    return await loadChildren(node);
  };

  const loadItem = async <T extends DocumentData>
  (
    id: string,
    dbRef: CollectionReference<T, WithFieldValue<T>>,
  ) => {
    const itemRef = doc(dbRef, id).withConverter(firestoreDataConverter<T>());

    const snapshot = await getDoc(itemRef);
    return snapshot.data();
  };

  const loadCategory = (id: string) => {
    if (!categoriesRef.value) {
      throw new Error('Loading category when firestore is not ready');
    }
    return loadItem<Category>(id, categoriesRef.value);
  };

  const reportFailure = (message: string, error: unknown) => {
    console.error(error);
    useNotificationStore().error(`${message}: ${extractErrorMessage(error)}`);
  };

  const requireReload = (label: string, id: string, phase: ReloadPhase): SaveOutcome => {
    const reason = {
      'read-back': 'it could not be read back',
      'reconciliation': 'the rename could not be reflected in the tree',
      'listing': 'its category could not be refreshed',
    }[phase];
    useNotificationStore().error(`${label} was saved, but ${reason}. Use Reload in the Table Explorer to update the tree.`);
    return { status: 'reload-required', id, phase };
  };

  const revealCreatedItem = async (label: string, id: string, parent: TreeNode): Promise<SaveOutcome> => {
    if (!await loadChildren(parent, false)) {
      return requireReload(label, id, 'listing');
    }

    setCategoryOpen(parent.id, true);
    return { status: 'saved', id };
  };

  const saveCategory = async (title: string, target: TreeNode, id?: string): Promise<SaveOutcome> => {
    const label = `Category "${title}"`;
    const table = tableStore.table;
    let categoryRef: DocumentReference<Category>;

    try {
      if (!table || !categoriesRef.value) {
        throw new Error('Table not loaded');
      }

      categoryRef = id ? doc(categoriesRef.value, id) : doc(categoriesRef.value);
      if (id) {
        await updateDoc(categoryRef, { title });
      } else {
        await setDoc(categoryRef, {
          id: categoryRef.id,
          tableId: table.id,
          title,
          parentId: target.id,
          owner: table.owner,
          createdAt: serverTimestamp(),
          deletable: true,
          deleted: false,
        });
      }
    } catch (error) {
      reportFailure(`Could not save ${label}`, error);
      return { status: 'rejected' };
    }

    if (id) {
      const category = categories.value[id];
      if (!category || target.id !== id) {
        return requireReload(label, id, 'reconciliation');
      }
      category.title = title;
      target.label = title;
      return { status: 'saved', id };
    }

    try {
      const category = (await getDoc(categoryRef)).data();
      if (!category) {
        throw new Error('Category not found after saving');
      }
      categories.value[category.id] = category;
    } catch (error) {
      console.error(error);
      return requireReload(label, categoryRef.id, 'read-back');
    }

    return revealCreatedItem(label, categoryRef.id, target);
  };

  const loadScene = (id: string) => {
    if (!scenesRef.value) {
      throw new Error('Loading scene when firestore is not ready');
    }

    return loadItem<Scene>(id, scenesRef.value);
  };

  const setSceneDeleted = async (sceneRef: DocumentReference<Scene>, value: boolean) => {
    await updateDoc(sceneRef, { deleted: value });
    const scene = scenes.value[sceneRef.id];
    if (scene) {
      scene.deleted = value;
    }
  };

  const trashSceneById = async (sceneId: string, value: boolean) => {
    if (!scenesRef.value) {
      throw new Error('Loading scene when firestore is not ready');
    }
    await setSceneDeleted(doc(scenesRef.value, sceneId), value);
  };

  // For a creation, target and categoryPath describe the destination. For a rename, target is the scene.
  const saveScene = async (title: string, target: TreeNode, id?: string, categoryPath?: string[]): Promise<SaveOutcome> => {
    const label = `Scene "${title}"`;
    const table = tableStore.table;
    let sceneRef: DocumentReference<Scene>;

    try {
      if (!table || !scenesRef.value) {
        throw new Error('Table not loaded');
      }

      sceneRef = id ? doc(scenesRef.value, id) : doc(scenesRef.value);
      if (id) {
        await updateDoc(sceneRef, { title, searchIndex: generateFirestoreSearchIndex(title) });
      } else {
        if (!categoryPath?.length) {
          throw new Error('Category path is required when creating a new scene');
        }

        await setDoc(sceneRef, {
          id: sceneRef.id,
          tableId: table.id,
          categoryId: target.id,
          path: categoryPath,
          title,
          owner: table.owner,
          thumbnail: null,
          createdAt: serverTimestamp(),
          archived: false,
          deletable: true,
          deleted: false,
          slug: '',
          settings: {},
          searchIndex: generateFirestoreSearchIndex(title),
        });
      }
    } catch (error) {
      reportFailure(`Could not save ${label}`, error);
      return { status: 'rejected' };
    }

    let scene: Scene;
    try {
      const savedScene = (await getDoc(sceneRef)).data();
      if (!savedScene) {
        throw new Error('Scene not found after saving');
      }
      scene = savedScene;
    } catch (error) {
      if (id) {
        console.error(error);
        return requireReload(label, id, 'read-back');
      }

      // Only the explorer owns compensation for a newly created, unreadable scene.
      try {
        await setSceneDeleted(sceneRef, true);
      } catch (cleanupError) {
        reportFailure(`Could not read back ${label} (${sceneRef.id})`, error);
        reportFailure(`Could not clean up ${label} (${sceneRef.id}), which may still exist. Use Reload in the Table Explorer before creating it again`, cleanupError);
        return { status: 'cleanup-failed', id: sceneRef.id };
      }

      reportFailure(`Could not read back ${label}. The new scene was moved to trash; you can try again`, error);
      return { status: 'compensated', id: sceneRef.id };
    }

    if (id && (!scenes.value[id] || target.id !== id)) {
      return requireReload(label, id, 'reconciliation');
    }
    scenes.value[scene.id] = scene;

    if (id) {
      target.label = scene.title;
      return { status: 'saved', id };
    }

    return revealCreatedItem(label, sceneRef.id, target);
  };

  const trashScene = async (scene: Scene, value: boolean) => {
    try {
      await trashSceneById(scene.id, value);
    } catch (error) {
      console.error(error);
      useNotificationStore().error(extractErrorMessage(error));
    }
  };

  const trashCategory = async (category: Category, value: boolean) => {
    if (!categoriesRef.value || !scenesRef.value) {
      throw new Error('Loading category when firestore is not ready');
    }

    const docRef = doc(categoriesRef.value, category.id);

    try {
      await updateDoc(docRef, {
        deleted: value,
      });
    } catch (e) {
      console.error(e);
      const notificationStore = useNotificationStore();
      notificationStore.error(extractErrorMessage(e));
      return;
    }

    if (category.id in categories.value) {
      categories.value[category.id].deleted = value;
    }

    // find all scenes that have category.id in path array and trash them in a batch
    const scenesQuery = query<Scene, WithFieldValue<Scene>>(
      scenesRef.value,
      where('path', 'array-contains', category.id),
      where('deleted', '==', !value),
    );

    const snapshot = await getDocs(scenesQuery);

    const batch = writeBatch($db);
    snapshot.docs.forEach((doc) => {
      const ref = doc.ref;
      batch.update(ref, {
        deleted: value,
      });
    });

    try {
      await batch.commit();
    } catch (e) {
      console.error(e);
      const notificationStore = useNotificationStore();
      notificationStore.error(extractErrorMessage(e));
      return;
    }

    // update the cache
    snapshot.docs.forEach((doc) => {
      const scene = doc.data();
      if (scene.id in scenes.value) {
        scenes.value[scene.id].deleted = value;
      }
    });
  };

  return {
    isReady,
    categories,
    scenes,
    openCategoryIds,
    rootNode,
    nodes,
    setNodeLoading,
    setCategoryOpen,
    loadChildren,
    toggleCategory,
    loadCategory,
    saveCategory,
    loadScene,
    saveScene,
    trashScene,
    trashSceneById,
    trashCategory,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(
    acceptHMRUpdate(useTableExplorerStore, import.meta.hot),
  );
}
