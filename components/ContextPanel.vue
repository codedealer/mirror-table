<script setup lang="ts">
import type { ContextAction } from '~/models/types';

const props = withDefaults(defineProps<{
  actions: ContextAction[];
  icon?: string;
  openedIcon?: string;
  color?: string;
  size?: 'small' | 'medium' | 'large';
  preset?: string;
  dropdownOnly?: boolean;
  shortcutHints?: boolean;
  active?: boolean;
}>(), {
  icon: 'more_vert',
  openedIcon: 'more_vert',
  color: 'primary-dark',
  size: 'medium',
  preset: 'plain',
  dropdownOnly: false,
});

const dropdownModel = defineModel<boolean>('dropdown', {
  required: false,
});

const pinnedActions = computed(() => {
  if (props.dropdownOnly) {
    return [];
  }

  return props.actions.filter(action => action.pinned);
});
</script>

<template>
  <div
    v-show="actions.length"
    class="context-panel flex gap-05"
  >
    <div
      v-for="(action, index) in pinnedActions"
      :key="action.id"
      class="context-panel__pinned-action"
    >
      <va-button
        :disabled="action.disabled"
        :color="action.icon?.color ?? 'primary-dark'"
        :icon="action.icon?.name"
        :preset="preset"
        :size="size"
        :class="action.alwaysVisible ? '' : 'context-panel__action--hiding'"
        :title="`${action.label}${shortcutHints && index < 9 ? ` (Alt+${index + 1})` : ''}`"
        :aria-label="`${action.label}${shortcutHints && index < 9 ? `, Alt+${index + 1}` : ''}`"
        @click.stop="action.action"
      />
      <span
        v-if="shortcutHints && index < 9"
        class="context-panel__shortcut"
        :class="{ 'context-panel__shortcut--inactive': !active }"
        aria-hidden="true"
      >
        Alt+{{ index + 1 }}
      </span>
    </div>
    <va-button-dropdown
      v-model="dropdownModel"
      :icon="icon"
      :opened-icon="openedIcon"
      :preset="preset"
      :color="color"
      :size="size"
      stick-to-edges
      @click.stop
    >
      <va-list class="drive-node__context-menu">
        <va-list-item
          v-for="action in actions"
          :key="action.id"
          :disabled="action.disabled"
          href="#"
          @click="action.action"
        >
          <va-list-item-section icon>
            <va-icon
              v-if="action.icon"
              :name="action.icon.name"
              :color="action.icon?.color ?? 'primary-dark'"
              size="small"
            />
          </va-list-item-section>
          <va-list-item-section>
            <va-list-item-label caption>
              {{ action.label }}
            </va-list-item-label>
          </va-list-item-section>
        </va-list-item>
      </va-list>
    </va-button-dropdown>
  </div>
</template>

<style scoped lang="scss">
.context-panel__pinned-action {
  position: relative;
  display: flex;
  align-items: center;
}

.context-panel__shortcut {
  position: absolute;
  inset-block-start: 100%;
  inset-inline-start: 50%;
  transform: translateX(-50%);
  block-size: 0.75rem;
  color: var(--va-text-primary);
  font-size: 0.65rem;
  line-height: 0.75rem;
  white-space: nowrap;
}

.context-panel__shortcut--inactive {
  visibility: hidden;
}
</style>
