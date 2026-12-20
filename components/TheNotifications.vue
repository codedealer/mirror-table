<script setup lang="ts">
import { computed } from 'vue';
import ToastNotification from './ToastNotification.vue';

const notificationStore = useNotificationStore();
// Only the queue head mounts and starts its dismissal timer.
const activeNotification = computed(() => notificationStore.notifications[0]);
</script>

<template>
  <div class="notifications-container" role="region" aria-label="Notifications">
    <Transition appear name="slide-fade" mode="out-in">
      <ToastNotification
        v-if="activeNotification"
        :key="activeNotification.id"
        :notification-id="activeNotification.id"
        :title="activeNotification.title"
        :message="activeNotification.message"
        :icon="activeNotification.icon"
        :duration="activeNotification.duration"
        :color="activeNotification.color"
        @close="notificationStore.remove"
      >
        <template v-for="(_, name) in $slots" #[name]="slotData">
          <slot :name="name" v-bind="slotData" />
        </template>
      </ToastNotification>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.notifications-container {
  position: fixed;
  inset-inline: 1rem;
  inset-block-start: 1rem;
  display: grid;
  justify-items: end;
  pointer-events: none;
  z-index: 9999;
}

.notifications-container :deep(.slide-fade-enter-from),
.notifications-container :deep(.slide-fade-leave-to) {
  transform: none;
}

@media (prefers-reduced-motion: reduce) {
  .notifications-container :deep(.slide-fade-enter-active),
  .notifications-container :deep(.slide-fade-leave-active) {
    transition: none;
  }
}
</style>
