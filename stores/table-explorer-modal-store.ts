import type { TreeNode } from '~/models/types';
import { acceptHMRUpdate } from 'pinia';

export const useTableExplorerModalStore = defineStore('table-explorer-modal', () => {
  const modalState = ref(false);
  const loading = ref(false);
  const formTitle = ref('');
  const title = ref('');
  const docId = ref<string>();
  const parent = ref<TreeNode>();
  const categoryPath = ref<string[]>();
  const modalType = ref<'scene' | 'category'>('scene');

  const clearForm = () => {
    formTitle.value = '';
    title.value = '';
    parent.value = undefined;
    docId.value = undefined;
    categoryPath.value = undefined;
  };

  const show = (
    type: 'scene' | 'category',
    header: string,
    parentNode: TreeNode,
    name?: string,
    id?: string,
    parentCategoryPath?: string[],
  ) => {
    if (loading.value) {
      return;
    }

    modalType.value = type;
    formTitle.value = header;
    parent.value = parentNode;
    title.value = name ?? '';
    docId.value = id;
    categoryPath.value = parentCategoryPath;
    modalState.value = true;
  };

  const hide = () => {
    if (loading.value) {
      return;
    }
    clearForm();
    modalState.value = false;
  };

  const submit = async () => {
    if (loading.value || !modalState.value || !parent.value) {
      return;
    }
    loading.value = true;

    try {
      const tableExplorerStore = useTableExplorerStore();
      const outcome = modalType.value === 'scene'
        ? await tableExplorerStore.saveScene(title.value, parent.value, docId.value, categoryPath.value)
        : await tableExplorerStore.saveCategory(title.value, parent.value, docId.value);

      if (outcome.status !== 'rejected' && outcome.status !== 'compensated') {
        modalState.value = false;
        clearForm();
      }
    } finally {
      loading.value = false;
    }
  };

  return {
    modalState,
    loading,
    formTitle,
    title,
    docId,
    parent,
    show,
    hide,
    submit,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useTableExplorerModalStore, import.meta.hot),
  );
}
