<script setup lang="ts">
import { useTimeoutPoll } from '@vueuse/core';

interface ToastNotificationProps {
  notificationId: string;
  title?: string;
  message: string;
  icon?: string;
  duration?: number;
  color?: string;
}

interface ToastNotificationEmits {
  (event: 'close', id: string): void;
}

const props = withDefaults(defineProps<ToastNotificationProps>(), {
  title: '',
  icon: 'info_outline',
  duration: 5000,
  color: 'var(--va-background-secondary)',
});

const emits = defineEmits<ToastNotificationEmits>();

let resumeHook = () => {};
let pauseHook = () => {};

const close = () => {
  pauseHook();
  emits('close', props.notificationId);
};

const { title, message, icon, duration, color } = toRefs(props);

let lifetime: number = duration.value;
const loop = 500; // ms
const decreaseLifetime = () => {
  lifetime -= loop;
  if (lifetime <= 0) {
    close();
  }
};

let hovered = false;
let focused = false;
const syncTimer = () => {
  if (hovered || focused) {
    pauseHook();
  } else if (lifetime > 0) {
    resumeHook();
  }
};

const setHovered = (value: boolean) => {
  hovered = value;
  syncTimer();
};

const setFocused = (value: boolean) => {
  focused = value;
  syncTimer();
};

onMounted(() => {
  const { pause, resume } = useTimeoutPoll(decreaseLifetime, loop, {
    immediate: true,
  });
  pauseHook = pause;
  resumeHook = resume;
});
</script>

<template>
  <div
    class="toast-notification"
    :style="`background-color: ${color}`"
    @mouseenter="setHovered(true)"
    @mouseleave="setHovered(false)"
    @focusin="setFocused(true)"
    @focusout="setFocused(false)"
  >
    <div v-show="icon" class="toast-notification__icon">
      <va-icon class="material-icons">
        {{ icon }}
      </va-icon>
    </div>
    <div class="toast-notification__content">
      <div v-if="title" class="toast-notification__title">
        {{ title }}
      </div>
      <div class="toast-notification__message">
        <slot name="content" :message="message">
          {{ message }}
        </slot>
      </div>
    </div>
    <div class="toast-notification__close">
      <va-button
        icon="close"
        preset="plain"
        color="primary-dark"
        size="large"
        aria-label="Dismiss notification"
        @click="close"
      />
    </div>
  </div>
</template>

<style lang="scss">
.toast-notification {
  display: flex;
  box-sizing: border-box;
  max-inline-size: min(400px, 100%);
  max-block-size: calc(100vh - 2rem);
  max-block-size: calc(100dvh - 2rem);
  gap: 1rem;
  padding: 1rem;
  align-items: flex-start;
  border-radius: 12px;
  border: 1px solid var(--va-background-border);
  pointer-events: auto;

  &__content {
    min-inline-size: 0;
    align-self: stretch;
    overflow: auto;
    overflow-wrap: anywhere;
  }
}
</style>
