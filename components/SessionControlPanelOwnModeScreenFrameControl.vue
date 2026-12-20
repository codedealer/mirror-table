<script setup lang="ts">
import type { TableSessionPresence } from '~/models/types';
import { onKeyStroke } from '@vueuse/core';
import { TableModes } from '~/models/types';

const sessionStore = useSessionStore();
const tableStore = useTableStore();
const { privateSessions } = storeToRefs(sessionStore);
const hotkeyStore = useHotkeyStore();

const toggleScreenFrames = async () => {
  if (!tableStore.table) {
    return;
  }
  const newSessions = JSON.parse(JSON.stringify(toValue(privateSessions))) as unknown as TableSessionPresence[];
  if (!newSessions) {
    return;
  }

  const sessions: { [sessionId: string]: TableSessionPresence } = {};
  newSessions.forEach((presence) => {
    if (!presence.screen) {
      // technically shouldn't happen
      console.warn('Trying to toggle screen frame on session without screen');
      return;
    }
    presence.screen.enabled = !presence.screen.enabled;
    sessions[presence.sessionId] = presence;
  });

  try {
    await tableStore.updateSessionPresence(tableStore.table.id, sessions);
  } catch (e) {
    console.error(e);
    const notificationStore = useNotificationStore();
    notificationStore.error('Failed to update screen frame');
  }
};

onMounted(() => {
  hotkeyStore.registerHotkey({
    id: 'toggle-screen-frames',
    key: 'F',
    modifiers: {},
    description: 'Toggle screen frames',
    namespace: 'Canvas',
  });
});
onUnmounted(() => {
  hotkeyStore.unregisterHotkey('toggle-screen-frames');
});
onKeyStroke(true, (e) => {
  if (
    tableStore.mode !== TableModes.OWN
    || e.code !== 'KeyF'
    || e.shiftKey
    || e.ctrlKey
    || e.altKey
    || e.metaKey
    || (e.target && isEditableElement(e.target))
  ) {
    return;
  }

  e.preventDefault();
  toggleScreenFrames();
});
</script>

<template>
  <va-card-block
    horizontal
  >
    <va-card-content class="flex gap-05">
      <va-popover
        message="Toggle screen frames (F)"
      >
        <va-button
          icon="crop_square"
          preset="secondary"
          color="primary"
          @click="toggleScreenFrames"
        />
      </va-popover>
    </va-card-content>
  </va-card-block>
</template>

<style scoped lang="scss">

</style>
