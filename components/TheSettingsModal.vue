<script setup lang="ts">
import type { MarkdownStyles } from '~/models/types';
import { SelectionGroupNames, SelectionGroups } from '~/models/types';

const rightPanelStore = useRightPanelStore();
const { isSettingsModalVisible } = storeToRefs(rightPanelStore);

const dynamicPanelStore = useDynamicPanelStore();
const layersStore = useLayersStore();

const userStore = useUserStore();
const notificationStore = useNotificationStore();

const panelOptions: { label: string; type: DynamicPanelContentType }[] = [
  { label: 'Scenes', type: DynamicPanelContentTypes.EXPLORER },
  { label: 'Sessions', type: DynamicPanelContentTypes.SESSIONS },
  { label: 'Layers', type: DynamicPanelContentTypes.LAYERS },
  { label: 'Panels', type: DynamicPanelContentTypes.WIDGETS },
];

const selectionGroupOptions = Object.entries(SelectionGroupNames) as [string, string][];

// Markdown styling: local draft state with per-field debounced persistence.
// VaColorInput only exposes continuous model updates, so each field write is
// debounced — a drag session produces one write of the final color, not one
// write per picker tick.
const markdownStylingFields = ['text', 'bold', 'italic', 'quote'] as const;
type MarkdownStylingField = (typeof markdownStylingFields)[number];

const markdownStyling = ref<MarkdownStyles>({});
const markdownStylingWrites = new Map<MarkdownStylingField, ReturnType<typeof setTimeout>>();
const markdownStylingProfile = computed<MarkdownStyles>(
  () => userStore.profile?.settings.markdownStyling ?? {},
);

const writeMarkdownStylingField = async (field: MarkdownStylingField) => {
  try {
    await userStore.updateMarkdownStyle(field, markdownStyling.value[field]);
  } catch (e) {
    notificationStore.error(extractErrorMessage(e));
  }
};

const scheduleMarkdownStylingWrite = (field: MarkdownStylingField) => {
  const pending = markdownStylingWrites.get(field);
  if (pending)
    clearTimeout(pending);
  markdownStylingWrites.set(field, setTimeout(() => {
    markdownStylingWrites.delete(field);
    // Read the latest local value at fire time so rapid picker updates
    // coalesce into a single write of the final color.
    void writeMarkdownStylingField(field);
  }, 500));
};

const onMarkdownStylingUpdate = (next: MarkdownStyles) => {
  for (const field of markdownStylingFields) {
    if ((markdownStyling.value[field] ?? '') !== (next[field] ?? ''))
      scheduleMarkdownStylingWrite(field);
  }
  markdownStyling.value = next;
};

// Profile changes from elsewhere (another tab, another window) propagate
// live. A field whose local value has diverged from the previous profile
// value owns its own state (pending or in-flight write) and is left
// untouched so an echo of our own write cannot clobber an active drag.
watch(markdownStylingProfile, (next, previous) => {
  for (const field of markdownStylingFields) {
    if (markdownStyling.value[field] !== previous?.[field])
      continue;
    markdownStyling.value[field] = next[field];
  }
});

watch(isSettingsModalVisible, (visible) => {
  if (visible) {
    markdownStyling.value = { ...markdownStylingProfile.value };
    return;
  }
  // Flush writes that have not fired yet so a color committed just before
  // closing the modal is not lost.
  for (const [field, timer] of markdownStylingWrites) {
    clearTimeout(timer);
    markdownStylingWrites.delete(field);
    void writeMarkdownStylingField(field);
  }
});
</script>

<template>
  <va-modal
    v-model="isSettingsModalVisible"
    title="Settings"
    close-button
    hide-default-actions
  >
    <va-card outlined>
      <va-card-content>
        <h3 class="settings-section-title">
          Panel behaviour
        </h3>
        <p class="settings-section-description">
          Pinned panels stay open; unpinned panels close on click outside.
        </p>
        <div
          v-for="panel in panelOptions"
          :key="panel.type"
          class="settings-row"
        >
          <span class="settings-label">{{ panel.label }}</span>
          <va-button
            preset="plain"
            :color="dynamicPanelStore.isPinned(panel.type) ? 'primary' : 'secondary'"
            :class="{ 'pin-inactive': !dynamicPanelStore.isPinned(panel.type) }"
            :title="dynamicPanelStore.isPinned(panel.type) ? 'Unpin panel' : 'Pin panel'"
            @click="dynamicPanelStore.togglePin(panel.type)"
          >
            <va-icon name="push_pin" size="medium" />
          </va-button>
        </div>

        <va-divider class="settings-divider" />

        <h3 class="settings-section-title">
          Layer visibility
        </h3>
        <p class="settings-section-description">
          Controls which selection groups are active in the Layers panel.
        </p>
        <div
          v-for="[group, name] in selectionGroupOptions"
          :key="group"
          class="settings-row"
        >
          <span class="settings-label">{{ name }}</span>
          <va-switch
            :model-value="layersStore.activeGroups[Number(group) as SelectionGroup] ?? true"
            :disabled="Number(group) === SelectionGroups.SCREEN"
            size="small"
            @update:model-value="layersStore.toggleGroup(Number(group) as SelectionGroup)"
          />
        </div>

        <va-divider class="settings-divider" />

        <h3 class="settings-section-title">
          Markdown styling
        </h3>
        <p class="settings-section-description">
          Colors for text, bold, italic, and quotes in your Markdown. Unset treatments keep the default look.
        </p>
        <SettingsMarkdownStyling
          :model-value="markdownStyling"
          @update:model-value="onMarkdownStylingUpdate"
        />
      </va-card-content>
    </va-card>
  </va-modal>
</template>

<style scoped lang="scss">
.settings-section-title {
  font-size: 1.1rem;
  font-weight: 400;
  padding-bottom: 3px;
  margin-bottom: 0.25rem;
  border-bottom: 1px solid var(--va-background-border);
}

.settings-section-description {
  font-size: 0.85rem;
  color: var(--va-secondary);
  margin-bottom: 0.75rem;
}

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.5rem;
}

.settings-label {
  font-size: 0.95rem;
}

.settings-divider {
  margin: 1rem 0;
}

.pin-inactive {
  transform: rotate(45deg);
  opacity: 0.6;
}
</style>
