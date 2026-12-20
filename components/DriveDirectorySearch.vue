<script setup lang="ts">
import type { DriveFile } from '~/models/types';
import { onKeyStroke, useDebounceFn } from '@vueuse/core';
import { stripFileExtension } from '~/utils';
import { registerDriveSearchActionShortcuts } from '~/utils/drive-search-action-shortcuts';

const driveStore = useDriveStore();
const driveSearchStore = useDriveSearchStore();
const driveFileStore = useDriveFileStore();

const { activeSearch, recentSelected } = storeToRefs(driveSearchStore);
const mode = computed(() => activeSearch.value?.mode);
const pickingWidget = computed(() => activeSearch.value?.purpose === 'widgets');
// Vuestic releases its global keyup listener when modelValue becomes false, not on unmount.
// Render the old modal closed before replacing its key, even for an open-to-open switch.
const modalId = ref(activeSearch.value?.id);
watch(() => activeSearch.value?.id, (id) => {
  modalId.value = id;
}, { flush: 'post' });
const modal = ref<{ listenKeyUp?: (event: KeyboardEvent) => void }>();
const modalEvents = computed(() => {
  const session = activeSearch.value;
  if (!session || session.id !== modalId.value)
    return {};
  return {
    'cancel': session.cancel,
    'update:modelValue': (open: boolean) => {
      if (!open)
        session.cancel();
    },
  };
});

const search = ref('');
const activeFile = ref<DriveFile>();
const loading = ref(false);

const getFileContextActions = (file: DriveFile) => {
  if (pickingWidget.value)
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

const getDispatchedActions = (file: DriveFile) => {
  const session = activeSearch.value;
  return getFileContextActions(file).map(action => ({
    ...action,
    action: () => session === activeSearch.value ? dispatchAction(file, action) : undefined,
  }));
};
let removeActionShortcutListener = () => {};
onMounted(() => {
  removeActionShortcutListener = registerDriveSearchActionShortcuts(window, {
    isOpen: () => !!activeSearch.value,
    getActiveActions: () => pickingWidget.value ? [] : activeFile.value ? getDispatchedActions(activeFile.value) : undefined,
  });
});
onBeforeUnmount(() => {
  removeActionShortcutListener();
  // Owner teardown cannot render a final closed frame.
  if (modal.value?.listenKeyUp)
    window.removeEventListener('keyup', modal.value.listenKeyUp);
  activeSearch.value?.cancel();
});

const result = ref<DriveFile[]>([]);
const selectorOptions = computed(() => {
  if (!driveStore.isReady) {
    return [];
  }

  const files = search.value ? result.value : recentSelected.value;
  return activeSearch.value ? files.filter(activeSearch.value.matches) : [];
});

function selectionHint(file: DriveFile) {
  const reason = activeSearch.value?.status?.(file);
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

const searchFn = useDebounceFn(async (value: string, session: typeof activeSearch.value) => {
  if (!session || activeSearch.value !== session || !driveStore.isReady || value.length < 3)
    return;

  loading.value = true;
  const type = session.mode === 'widgets' ? AppPropertiesTypes.WIDGET : AppPropertiesTypes.ASSET;
  const files = session.mode === 'assets'
    ? await driveFileStore.search(value, type, AssetPropertiesKinds.COMPLEX)
    : await driveFileStore.search(value, type);
  if (activeSearch.value === session && search.value === value) {
    result.value = files;
    loading.value = false;
  }
}, 400, {
  maxWait: 4000,
});

watch(() => activeSearch.value?.id, () => {
  search.value = '';
  activeFile.value = undefined;
});
watch([search, activeSearch], ([value, session]) => {
  result.value = [];
  loading.value = false;
  searchFn(value, session);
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

  if (activeSearch.value) {
    activeSearch.value.cancel();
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
    v-if="modalId !== undefined"
    :key="modalId"
    ref="modal"
    :model-value="activeSearch?.id === modalId"
    hide-default-actions
    without-transitions
    no-padding
    size="small"
    v-on="modalEvents"
  >
    <va-card v-if="activeSearch && activeSearch.id === modalId">
      <va-card-title>
        <va-icon name="search" />
        {{ modalTitle }}
      </va-card-title>
      <va-card-content>
        <div v-if="activeSearch.purpose === 'browse'" class="mb">
          <va-button-group
            preset="secondary"
            size="small"
          >
            <va-button
              :color="mode === 'all' ? 'primary' : 'primary-dark'"
              @click="activeSearch.setFilter('all')"
            >
              Files
            </va-button>
            <va-button
              :color="mode === 'assets' ? 'primary' : 'primary-dark'"
              @click="activeSearch.setFilter('assets')"
            >
              Assets
            </va-button>
            <va-button
              :color="mode === 'widgets' ? 'primary' : 'primary-dark'"
              @click="activeSearch.setFilter('widgets')"
            >
              Widgets
            </va-button>
          </va-button-group>
        </div>
        <ItemSelector
          v-model="search"
          v-model:active="activeFile"
          :options="selectorOptions"
          :disabled-reason="activeSearch.status"
          :loading="loading"
          :placeholder="modalTitle"
          autofocus
          v-on="{ 'update:selected': activeSearch.select }"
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

            <small v-if="pickingWidget || activeSearch.status?.(option)" class="text-secondary">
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
