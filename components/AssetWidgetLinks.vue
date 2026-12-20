<script setup lang="ts">
import type { DriveFile, WidgetNimbleGroup } from '~/models/types';
import type { WidgetTarget } from '~/models/WidgetLink';
import { sortNimbleActors } from '~/models/NimbleGroup';
import { isDriveWidget } from '~/models/types';

const props = defineProps<{ assetId: string }>();
const ledger = useWidgetLinkStore();
const search = useDriveSearchStore();
const widgets = useWidgetStore();
const { data: links, error } = ledger.byAsset(() => props.assetId);
const group = shallowRef<WidgetNimbleGroup>();
const groupName = ref('');
const searching = ref(false);
const picking = computed(() => searching.value || !!group.value);
const { data: availableLinks, error: pickerError } = ledger.pickerLinks(() => picking.value);
const linkedAssets = computed(() => new Map(availableLinks.value?.map(link => [`${link.widgetId}:${link.actorId ?? ''}`, link.assetId])));

function linkStatus(widgetId: string, actorId = '') {
  if (pickerError.value)
    return 'Could not check links';
  if (!availableLinks.value)
    return 'Checking links…';
  const asset = linkedAssets.value.get(`${widgetId}:${actorId}`);
  if (!asset)
    return '';
  return asset === props.assetId ? 'Linked here' : 'Linked to another asset';
}

function widgetStatus(file: DriveFile) {
  if (!isDriveWidget(file) || !file.appProperties.firestoreId || file.trashed)
    return 'Unavailable';
  return file.appProperties.template === 'nimble-group' ? '' : linkStatus(file.appProperties.firestoreId);
}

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
  searching.value = true;
  try {
    await pickWidget();
  } finally {
    searching.value = false;
  }
}

async function pickWidget() {
  const file = await search.promptToSearch('widgets', widgetStatus).catch(() => undefined);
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
  groupName.value = file.name;
  group.value = widget;
}

function cancelActorSelection() {
  group.value = undefined;
  message.value = '';
}

function chooseActor(actorId: string) {
  const widgetId = group.value?.id;
  if (widgetId && !linkStatus(widgetId, actorId))
    return run(() => link({ kind: 'nimble-actor', widgetId, actorId }));
}
</script>

<template>
  <section class="widget-links" aria-label="Linked widgets">
    <div class="flex gap-05">
      <h3>Linked widgets <span>({{ links.length }})</span></h3>
      <VaSpacer />
      <VaButton preset="plain" size="small" icon="add" aria-label="Link widget or actor" title="Link widget or actor" :disabled="busy || !!error || !!group" @click="run(chooseWidget)" />
    </div>
    <small v-if="!group && (error || message)" role="status">{{ error ? 'Could not load widget links.' : message }}</small>
    <AssetWidgetLinkRow
      v-for="item in links" :key="`${item.widgetId}:${item.actorId ?? ''}`"
      :link="item" :busy="busy" @unlink="run(() => ledger.remove(item))"
    />
    <VaModal
      v-if="group" :model-value="true" size="small" hide-default-actions without-transitions
      aria-label="Choose an actor" :no-dismiss="busy" @cancel="cancelActorSelection"
    >
      <h2 class="va-h5">
        Choose an actor
      </h2>
      <p>Select one actor from <strong>{{ groupName }}</strong> to link to this asset.</p>
      <div class="actor-list">
        <div v-for="actor in sortNimbleActors(group.actors)" :key="actor.id" class="flex gap-05">
          <div>
            {{ actor.name || actor.id }}
            <small class="text-secondary">{{ actor.role || actor.type }}</small>
          </div>
          <VaSpacer />
          <small v-if="linkStatus(group.id, actor.id)" class="text-secondary">{{ linkStatus(group.id, actor.id) }}</small>
          <VaButton
            v-else preset="outlined" size="small" icon="link" :aria-label="`Link ${actor.name || actor.id}`"
            :disabled="busy" @click="chooseActor(actor.id)"
          >
            Link
          </VaButton>
        </div>
      </div>
      <small role="status">{{ message }}</small>
      <template #footer>
        <VaButton preset="plain" :disabled="busy" @click="cancelActorSelection">
          Cancel
        </VaButton>
      </template>
    </VaModal>
  </section>
</template>

<style scoped>
.widget-links {
  margin-block-start: 0.5rem;
  border-block-start: 1px solid var(--va-background-border);
  padding: 0.5rem;
}
.widget-links h3 {
  margin: 0;
  color: var(--va-text-primary);
  font-size: 0.875rem;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: normal;
}
.widget-links h3 span {
  margin-inline-start: 0.25rem;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}
.actor-list {
  margin-top: 0.75rem;
  max-height: 45vh;
  overflow: auto;
  overscroll-behavior: contain;
}
.actor-list > div {
  padding-block: 0.4rem;
  border-top: 1px solid var(--va-background-border);
  overflow-wrap: anywhere;
}
</style>
