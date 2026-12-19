<script setup lang="ts">
import type { WidgetNimbleGroup } from '~/models/types';
import type { WidgetTarget } from '~/models/WidgetLink';
import { sortNimbleActors } from '~/models/NimbleGroup';
import { isDriveWidget } from '~/models/types';

const props = defineProps<{ assetId: string }>();
const ledger = useWidgetLinkStore();
const search = useDriveSearchStore();
const widgets = useWidgetStore();
const { data: links, error } = ledger.byAsset(() => props.assetId);
const group = shallowRef<WidgetNimbleGroup>();
const busy = ref(false);
const message = ref('');
let active = true;
onScopeDispose(() => {
  active = false;
});

async function run(operation: () => Promise<unknown>) {
  if (busy.value || !active)
    return;
  busy.value = true;
  message.value = '';
  try {
    await operation();
  } catch (e) {
    message.value = extractErrorMessage(e);
  } finally {
    busy.value = false;
  }
}

async function link(target: WidgetTarget) {
  if (!active)
    return;
  await ledger.create({ ...target, assetId: props.assetId });
  group.value = undefined;
}

async function chooseWidget() {
  const file = await search.promptToSearch('widgets').catch(() => undefined);
  if (!file || !active)
    return;
  if (!isDriveWidget(file) || !file.appProperties.firestoreId || file.trashed)
    throw new Error('Choose a saved widget.');
  const { firestoreId: widgetId, template: kind } = file.appProperties;
  if (kind !== 'nimble-group')
    return link({ kind, widgetId });

  const widget = await widgets.getWidget<WidgetNimbleGroup>(widgetId);
  if (!widget || widget.trashed || widget.template !== kind || !widget.actors.length)
    throw new Error('No actors available in this group.');
  group.value = widget;
}

function chooseActor(actorId: string) {
  const widgetId = group.value?.id;
  if (widgetId)
    return run(() => link({ kind: 'nimble-actor', widgetId, actorId }));
}
</script>

<template>
  <section class="widget-links" aria-label="Linked widgets">
    <div class="flex gap-05">
      <strong>Linked widgets · {{ links.length }}</strong>
      <VaSpacer />
      <VaButton v-if="group" preset="plain" size="small" icon="close" aria-label="Cancel actor selection" title="Cancel" @click="group = undefined" />
      <VaButton v-else preset="outlined" color="primary-dark" size="small" icon="add" aria-label="Link widget or actor" title="Link widget or actor" :disabled="busy || !!error" @click="run(chooseWidget)" />
    </div>
    <div v-if="group" role="group" aria-label="Choose an actor">
      <VaButton
        v-for="actor in sortNimbleActors(group.actors)"
        :key="actor.id" preset="plain" size="small" icon="link" color="primary-dark"
        :disabled="busy" @click="chooseActor(actor.id)"
      >
        {{ actor.name || actor.id }} · {{ actor.role || actor.type }}
      </VaButton>
    </div>
    <small role="status">{{ error ? 'Could not load widget links.' : message }}</small>
    <AssetWidgetLinkRow
      v-for="item in links" :key="`${item.widgetId}:${item.actorId ?? ''}`"
      :link="item" :busy="busy" @unlink="run(() => ledger.remove(item))"
    />
  </section>
</template>

<style scoped>
.widget-links {
  margin-block-start: 0.5rem;
  border-block-start: 1px solid var(--va-background-border);
  padding: 0.5rem;
}
</style>
