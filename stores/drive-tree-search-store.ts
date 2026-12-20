import type { DriveFile } from '~/models/types';
import { acceptHMRUpdate, defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { AssetPropertiesKinds, isDriveAsset, isDriveWidget } from '~/models/types';

type Picker = 'assets' | 'widgets';
type SearchMode = 'all' | Picker;
type SelectionStatus = (file: DriveFile) => string;
interface Prompt {
  purpose: Picker;
  status?: SelectionStatus;
  resolve: (file: DriveFile) => void;
  reject: (error: Error) => void;
}

export const useDriveSearchStore = defineStore('drive-search', () => {
  const request = shallowRef<{ id: number; mode: SearchMode; prompt?: Prompt }>();
  let nextId = 0;
  const recentSelected = ref<DriveFile[]>([]);

  function addRecentSelected(file: DriveFile) {
    recentSelected.value = [file, ...recentSelected.value.filter(item => item.id !== file.id)].slice(0, 10);
  }

  function cancel() {
    const previous = request.value;
    request.value = undefined;
    previous?.prompt?.reject(new Error('Search cancelled'));
  }

  function showSearchModal(mode: SearchMode = 'all') {
    cancel();
    request.value = { id: ++nextId, mode };
  }

  function promptToSearch(purpose: Picker = 'assets', status?: SelectionStatus) {
    cancel();
    return new Promise<DriveFile>((resolve, reject) => {
      request.value = { id: ++nextId, mode: purpose, prompt: { purpose, status, resolve, reject } };
    });
  }

  // Each rendered modal receives handlers bound to its request, even on an open-to-open replacement.
  const activeSearch = computed(() => {
    const current = request.value;
    if (!current)
      return;
    const { id, mode, prompt } = current;
    const matches = (file: DriveFile) => {
      if (mode === 'widgets')
        return isDriveWidget(file);
      if (mode === 'assets')
        return isDriveAsset(file) && file.appProperties.kind === AssetPropertiesKinds.COMPLEX;
      return true;
    };
    return {
      id,
      mode,
      purpose: prompt?.purpose ?? 'browse' as const,
      status: prompt?.status,
      matches,
      setFilter(filter: SearchMode) {
        if (request.value === current && !prompt)
          request.value = { id, mode: filter };
      },
      cancel() {
        if (request.value?.id === id)
          cancel();
      },
      select(file: DriveFile) {
        if (request.value !== current || !matches(file) || prompt?.status?.(file))
          return;
        request.value = undefined;
        addRecentSelected(file);
        if (prompt)
          prompt.resolve(file);
        else
          toggleFile(file, file.name);
      },
    };
  });

  return { activeSearch, recentSelected, showSearchModal, promptToSearch, addRecentSelected };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useDriveSearchStore, import.meta.hot));
}
