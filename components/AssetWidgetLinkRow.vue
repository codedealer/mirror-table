<script setup lang="ts">
import type { WidgetLink } from '~/models/WidgetLink';
import { DataRetrievalStrategies } from '~/models/types';
import { isWidgetTargetAvailable } from '~/models/WidgetLink';

const props = defineProps<{ link: WidgetLink; busy: boolean }>();
defineEmits<{ unlink: [] }>();
const windows = useWindowStore();
const widget = useWidgetStore().observeOwnedWidget(props.link.widgetId);
const { file } = useDriveFile(toRef(() => widget.value?.template === 'markdown' ? widget.value.fileId : ''), {
  strategy: DataRetrievalStrategies.RECENT,
});
const summary = computed(() => {
  const item = widget.value;
  if (!item?.fileId || !isWidgetTargetAvailable(props.link, item))
    return;
  if (item.template === 'markdown') {
    return { title: file.value?.name || 'Markdown', subtitle: 'Markdown', avatar: item.avatar };
  }
  if (item.template === 'candela-player') {
    const { name, role, speciality, avatar } = item.player;
    return { title: name || 'Candela player', subtitle: ['Candela', role, speciality].filter(Boolean).join(' · '), avatar };
  }
  const actor = item.actors.find(actor => actor.id === props.link.actorId)!;
  return { title: actor.name || 'Nimble actor', subtitle: ['Nimble actor', actor.role, actor.type].filter(Boolean).join(' · '), avatar: actor.avatar };
});
const { file: image, isLoading, error } = usePreviewImage(toRef(() => summary.value?.avatar), {
  strategy: DataRetrievalStrategies.LAZY,
});
</script>

<template>
  <article class="link-row">
    <DriveThumbnail v-if="summary?.avatar" :file="image" :file-is-loading="isLoading" :error="error" width="32" height="32" fit="cover" />
    <VaIcon v-else name="link" color="secondary" />
    <div class="link-label">
      <strong>{{ summary?.title ?? (widget === undefined ? 'Loading widget…' : 'Unavailable link') }}</strong>
      <small v-if="summary?.subtitle">{{ summary.subtitle }}</small>
      <small v-if="!summary">{{ link.kind }} · {{ link.actorId || link.widgetId }}</small>
    </div>
    <VaButton v-if="summary && widget" preset="plain" size="small" icon="edit" :aria-label="`Edit ${summary.title}`" title="Edit widget" @click="windows.openWidgetEditor(widget.fileId, link.actorId)" />
    <VaButton preset="plain" size="small" icon="link_off" :disabled="busy" :aria-label="`Unlink ${summary?.title || link.actorId || link.widgetId}`" title="Unlink without deleting the widget" @click="$emit('unlink')" />
  </article>
</template>

<style scoped>
.link-row {
  display: grid;
  grid-template-columns: 2rem minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0.1rem;
  border-bottom: 1px solid var(--va-background-border);
}
.link-label {
  display: grid;
  overflow-wrap: anywhere;
  line-height: 1.3;
}
.link-label strong {
  font-size: 0.75rem;
  font-weight: 400;
}
.link-label small {
  color: var(--va-secondary);
  font-size: 0.68rem;
  font-weight: 400;
}
</style>
