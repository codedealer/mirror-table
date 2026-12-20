<script setup lang="ts">
import type { DriveFile } from '~/models/types';
import { onKeyStroke, useDebounceFn } from '@vueuse/core';
import { stripFileExtension } from '~/utils';
import { registerDriveSearchActionShortcuts } from '~/utils/drive-search-action-shortcuts';

const driveStore = useDriveStore();
const driveSearchStore = useDriveSearchStore();
const driveFileStore = useDriveFileStore();

const { searchModalState: state, searchModalMode: mode, recentSelected } = storeToRefs(driveSearchStore);

const search = ref('');
const activeFile = ref<DriveFile>();
const selectedFile = ref<DriveFile>();
const loading = ref(false);

const getFileContextActions = (file: DriveFile) => {
  if (driveSearchStore.selectionStatus)
    return [];
  if (!file) {
    return [];
  }

  if (isDriveAsset(file)) {
    return AssetContextActionsFactory(file);
  }
  if (isDriveWidget(file)) {
    return WidgetContextActionsFactory(file);
  }

  return [];
};

const dispatchAction = (file: DriveFile, action: ReturnType<typeof getFileContextActions>[number]) => {
  if (action.disabled) {
    return;
  }
  driveSearchStore.addRecentSelected(file);
  return action.action();
};

const getDispatchedActions = (file: DriveFile) => getFileContextActions(file).map(action => ({
  ...action,
  action: () => dispatchAction(file, action),
}));
let removeActionShortcutListener = () => {};
onMounted(() => {
  removeActionShortcutListener = registerDriveSearchActionShortcuts(window, {
    isOpen: () => state.value,
    getActiveActions: () => activeFile.value ? getDispatchedActions(activeFile.value) : undefined,
  });
});
onBeforeUnmount(() => removeActionShortcutListener());

const result = ref<DriveFile[]>([]);
const selectorOptions = computed(() => {
  if (!driveStore.isReady) {
    return [];
  }

  const files = search.value ? result.value : recentSelected.value;
  return driveSearchStore.selectionStatus ? files.filter(isDriveWidget) : files;
});

function selectionHint(file: DriveFile) {
  const reason = driveSearchStore.selectionStatus?.(file);
  return reason || (isDriveWidget(file) && file.appProperties?.template === 'nimble-group' ? 'Choose actor…' : '');
}

const modalTitle = computed(() => {
  if (mode.value === 'assets') {
    return 'Search assets';
  } else if (mode.value === 'widgets') {
    return 'Search widgets';
  }

  return 'Search files';
});

const searchFn = useDebounceFn(async (value: string) => {
  if (!driveStore.isReady || value.length < 3) {
    result.value = [];
    return;
  }

  loading.value = true;

  const type = mode.value !== 'widgets' ? AppPropertiesTypes.ASSET : AppPropertiesTypes.WIDGET;
  if (mode.value === 'assets') {
    result.value = await driveFileStore.search(value, type, AssetPropertiesKinds.COMPLEX);
  } else {
    result.value = await driveFileStore.search(value, type);
  }

  loading.value = false;
}, 400, {
  maxWait: 4000,
});

const reset = () => {
  search.value = '';
  selectedFile.value = undefined;
  activeFile.value = undefined;
  result.value = [];
};

watch(search, searchFn);

watchEffect(() => {
  if (selectedFile.value) {
    // If there's a pending programmatic selection, resolve it instead of opening the file
    if (driveSearchStore.isPendingSelection) {
      driveSearchStore.resolve(selectedFile.value);
    } else {
      toggleFile(selectedFile.value, selectedFile.value.name);
    }
    driveSearchStore.addRecentSelected(selectedFile.value);
    reset();
    state.value = false;
  }
});

// Reject pending selection when modal is closed without selection
watch(state, (newState) => {
  if (!newState && driveSearchStore.isPendingSelection) {
    driveSearchStore.reject(new Error('Search cancelled'));
  }
});

const hotkeyStore = useHotkeyStore();
hotkeyStore.registerHotkey({
  id: 'drive-search-all',
  key: 'F',
  modifiers: { shift: true },
  description: 'Search for files',
  namespace: 'Global',
});
hotkeyStore.registerHotkey({
  id: 'drive-search-assets',
  key: 'A',
  modifiers: { shift: true },
  description: 'Search for assets',
  namespace: 'Global',
});
hotkeyStore.registerHotkey({
  id: 'drive-search-widgets',
  key: 'W',
  modifiers: { shift: true },
  description: 'Search for widgets',
  namespace: 'Global',
});
onKeyStroke(true, (e) => {
  if (
    !driveStore.isReady
    || (e.code !== 'KeyF' && e.code !== 'KeyA' && e.code !== 'KeyW')
    || !e.shiftKey
    || (e.target && isEditableElement(e.target))
  ) {
    return;
  }

  e.preventDefault();

  if (state.value) {
    state.value = false;
  } else {
    const mode = e.code === 'KeyA' ? 'assets' : e.code === 'KeyW' ? 'widgets' : 'all';
    driveSearchStore.showSearchModal(mode);
  }
}, {
  dedupe: true,
});
</script>

<template>
  <va-modal
    v-model="state"
    hide-default-actions
    without-transitions
    no-padding
    size="small"
    @cancel="reset"
  >
    <va-card>
      <va-card-title>
        <va-icon name="search" />
        {{ modalTitle }}
      </va-card-title>
      <va-card-content>
        <div v-if="!driveSearchStore.selectionStatus" class="mb">
          <va-button-group
            preset="secondary"
            size="small"
          >
            <va-button
              :color="mode === 'all' ? 'primary' : 'primary-dark'"
              @click="mode = 'all'"
            >
              Files
            </va-button>
            <va-button
              :color="mode === 'assets' ? 'primary' : 'primary-dark'"
              @click="mode = 'assets'"
            >
              Assets
            </va-button>
            <va-button
              :color="mode === 'widgets' ? 'primary' : 'primary-dark'"
              @click="mode = 'widgets'"
            >
              Widgets
            </va-button>
          </va-button-group>
        </div>
        <ItemSelector
          v-model="search"
          v-model:selected="selectedFile"
          v-model:active="activeFile"
          :options="selectorOptions"
          :disabled-reason="driveSearchStore.selectionStatus"
          :loading="loading"
          :placeholder="modalTitle"
          autofocus
        >
          <template #header>
            <div v-if="!search && selectorOptions.length > 0" class="mb-05 text-secondary">
              Recent files
            </div>
            <div v-else-if="search.length > 0 && result.length > 0" class="mb-05 text-secondary">
              Search results
            </div>
          </template>

          <template #default="{ option }">
            <va-list-item-section>
              <va-list-item-label caption>
                {{ stripFileExtension(option.name) }}
              </va-list-item-label>
            </va-list-item-section>

            <small v-if="driveSearchStore.selectionStatus" class="text-secondary">
              {{ selectionHint(option) }}
            </small>
            <va-list-item-section v-else icon class="selector-actions">
              <ContextPanel
                :actions="getDispatchedActions(option)"
                shortcut-hints
                :active="activeFile?.id === option.id"
              />
            </va-list-item-section>
          </template>
        </ItemSelector>
      </va-card-content>
    </va-card>
  </va-modal>
</template>

<style scoped lang="scss">

</style>
