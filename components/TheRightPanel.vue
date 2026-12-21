<script setup lang="ts">
import { onKeyStroke, useTimeoutFn } from '@vueuse/core';
import DriveDirectoryTree from '~/components/DriveDirectoryTree.vue';

const userStore = useUserStore();
const rightPanelStore = useRightPanelStore();
const hotkeyStore = useHotkeyStore();
const { sideBarMinimized } = storeToRefs(rightPanelStore);
const peeking = ref(false);
const isPinned = computed(() => !sideBarMinimized.value);
const open = computed(() => isPinned.value || peeking.value);

const { start: schedulePeek, stop: cancelPeek } = useTimeoutFn(() => {
  peeking.value = true;
}, 500, { immediate: false });

function onEdgeEnter(event: PointerEvent) {
  if (event.pointerType === 'mouse' && !event.buttons) {
    schedulePeek();
  }
}

function togglePanel() {
  cancelPeek();
  peeking.value = false;
  sideBarMinimized.value = !sideBarMinimized.value;
}

onKeyStroke(true, (e) => {
  if (e.target && isEditableElement(e.target)) {
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
    return;
  }

  if (e.code === 'KeyR' && !e.repeat) {
    e.preventDefault();
    togglePanel();
  }
});
onMounted(() => {
  hotkeyStore.registerHotkey({
    id: 'toggle-user-panel',
    key: 'R',
    description: 'Pin or unpin Drive panel',
    modifiers: {},
    namespace: 'User panel',
  });
});
</script>

<template>
  <div
    class="right-panel"
    :class="{ 'right-panel--open': open }"
    @mouseleave="peeking = false"
  >
    <va-sidebar
      id="drive-sidebar"
      class="drive-sidebar"
      width="100%"
      :animated="false"
      :inert="!open"
    >
      <va-sidebar-item class="profile-item" hover-color="background-secondary">
        <va-sidebar-item-content>
          <va-avatar
            :src="userStore.user?.photoURL ?? ''"
            :alt="userStore.user?.displayName ?? ''"
            size="small"
          />

          <va-sidebar-item-title class="text-overflow">
            {{ userStore.user?.displayName ?? '' }}
          </va-sidebar-item-title>

          <va-button
            icon="settings"
            size="small"
            preset="plain"
            color="primary-dark"
            title="Settings"
            aria-label="Settings"
            :disabled="!userStore.isAuthenticated"
            @click="rightPanelStore.isSettingsModalVisible = true"
          />

          <va-button
            preset="plain"
            :color="isPinned ? 'primary' : 'secondary'"
            :class="{ 'pin-inactive': !isPinned }"
            aria-label="Pin Drive panel"
            :aria-pressed="isPinned"
            :title="isPinned ? 'Unpin and hide Drive (R)' : 'Pin Drive to keep it open (R)'"
            @click="togglePanel"
          >
            <va-icon name="push_pin" size="medium" />
          </va-button>
        </va-sidebar-item-content>
      </va-sidebar-item>

      <DriveDirectoryTree />

      <DriveDirectorySearch />
    </va-sidebar>

    <TheSettingsModal />

    <button
      v-if="!open"
      type="button"
      class="drive-edge"
      aria-controls="drive-sidebar"
      aria-label="Open and pin Drive"
      title="Open and pin Drive (R)"
      @pointerenter="onEdgeEnter"
      @pointerleave="cancelPeek()"
      @pointerdown="cancelPeek()"
      @click="togglePanel"
    >
      <span class="drive-handle" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped lang="scss">
.right-panel {
  position: absolute;
  inset: 0 0 0 auto;
  width: var(--drive-width);
  z-index: calc(1 + var(--dynamic-panel-z-index));
  pointer-events: none;
}

.pin-inactive {
  transform: rotate(45deg);
  opacity: 0.6;
}

.drive-sidebar {
  transform: translateX(100%);
  overflow: clip;

  @media (prefers-reduced-motion: no-preference) {
    transition: transform 180ms ease-out;
  }
}

/* Keep the hover target stationary while the sidebar slides under the cursor. */
.right-panel--open {
  pointer-events: auto;

  .drive-sidebar {
    transform: none;
  }
}

.drive-edge {
  position: absolute;
  inset: 0 0 0 auto;
  width: 4px;
  height: 100%;
  overflow: visible;
  padding: 0;
  border: 0;
  background: transparent;
  color: #707780;
  pointer-events: auto;
  cursor: pointer;

  &:focus-visible {
    outline: none;

    .drive-handle {
      outline: 2px solid currentColor;
      outline-offset: -2px;
    }
  }
}

.drive-handle {
  position: absolute;
  top: 50%;
  right: 0;
  transform: translateY(-50%);
  width: 100%;
  height: 56px;
  border-radius: 12px 0 0 12px;
  filter: drop-shadow(0 0 1px var(--va-background-primary));

  /* Overlap the two strokes at their pivot so the resting line has no seam. */
  &::before,
  &::after {
    content: '';
    position: absolute;
    right: 1px;
    top: calc(50% - 1px);
    width: 2px;
    height: 19px;
    border-radius: 2px;
    background: currentColor;
    transform-origin: center 1px;

    @media (prefers-reduced-motion: no-preference) {
      transition: transform 140ms ease-out;
    }
  }

  &::before {
    transform: translateX(0) rotate(180deg);
  }

  @media (any-pointer: coarse) {
    width: 44px;
  }
}

.drive-edge:is(:hover, :focus-visible) .drive-handle {
  width: 32px;
  background: var(--va-background-primary);

  &::before {
    transform: translateX(-18px) rotate(225deg) scaleY(0.7);
  }

  &::after {
    transform: translateX(-18px) rotate(-45deg) scaleY(0.7);
  }
}
</style>
