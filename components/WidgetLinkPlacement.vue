<script setup lang="ts">
import type { DriveAsset } from '~/models/types';
import type { WidgetTarget } from '~/models/WidgetLink';
import { AssetContextActionsFactory } from '~/models/AssetContextActions';
import { AssetPropertiesKinds, DataRetrievalStrategies, isDriveAsset, TableModes } from '~/models/types';
import toggleFile from '~/utils/toggleFile';

const props = defineProps<WidgetTarget>();
const table = useTableStore();
const { data: link, error } = useWidgetLinkStore().byTarget(() => props.kind === 'nimble-actor'
  ? { kind: props.kind, widgetId: props.widgetId, actorId: props.actorId }
  : { kind: props.kind, widgetId: props.widgetId });
const { file } = useDriveFile<DriveAsset>(toRef(() => link.value?.assetId ?? ''), {
  strategy: DataRetrievalStrategies.RECENT,
  predicate: isDriveAsset,
});
const assetActions = computed(() => {
  const asset = file.value;
  if (table.mode !== TableModes.OWN || error.value || !asset || asset.id !== link.value?.assetId
    || asset.trashed || asset.appProperties.kind !== AssetPropertiesKinds.COMPLEX) {
    return [];
  }

  const actions = [{
    id: 'open-window',
    icon: 'open_in_new',
    title: 'Open Asset in a window',
    label: `Open ${asset.name} in a window`,
    run: () => toggleFile(asset, asset.name, true),
  }];
  for (const action of AssetContextActionsFactory(asset)) {
    if (action.disabled || !action.icon || (action.id !== 'send-to-scene' && action.id !== 'send-to-screen'))
      continue;
    const scene = action.id === 'send-to-scene';
    actions.push({
      id: action.id,
      icon: action.icon.name,
      title: scene ? 'Add to Scene' : action.label,
      label: scene ? `Add ${asset.name} to scene` : `${action.label}: ${asset.name}`,
      run: action.action,
    });
  }
  return actions;
});
</script>

<template>
  <div v-if="assetActions.length" class="flex items-center" style="gap: inherit" role="group" :aria-label="`Linked asset: ${file?.name}`">
    <VaButton
      v-for="action in assetActions"
      :key="action.id"
      preset="plain"
      color="secondary"
      :icon="action.icon"
      :title="action.title"
      :aria-label="action.label"
      @click="action.run()"
    />
  </div>
</template>
