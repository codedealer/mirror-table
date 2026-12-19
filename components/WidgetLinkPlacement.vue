<script setup lang="ts">
import type { DriveAsset } from '~/models/types';
import type { WidgetTarget } from '~/models/WidgetLink';
import { AssetContextActionsFactory } from '~/models/AssetContextActions';
import { AssetPropertiesKinds, DataRetrievalStrategies, isDriveAsset, TableModes } from '~/models/types';

const props = defineProps<WidgetTarget>();
const table = useTableStore();
const { data: link, error } = useWidgetLinkStore().byTarget(() => props.kind === 'nimble-actor'
  ? { kind: props.kind, widgetId: props.widgetId, actorId: props.actorId }
  : { kind: props.kind, widgetId: props.widgetId });
const { file } = useDriveFile<DriveAsset>(toRef(() => link.value?.assetId ?? ''), {
  strategy: DataRetrievalStrategies.RECENT,
  predicate: isDriveAsset,
});
const placement = computed(() => {
  const asset = file.value;
  if (table.mode !== TableModes.OWN || error.value || !asset || asset.id !== link.value?.assetId
    || asset.trashed || asset.appProperties.kind !== AssetPropertiesKinds.COMPLEX) {
    return;
  }
  return AssetContextActionsFactory(asset).find(action => action.id === 'send-to-scene' && !action.disabled);
});
</script>

<template>
  <VaButton
    v-if="placement"
    preset="plain"
    size="small"
    icon="token"
    title="Add to Scene"
    :aria-label="`Add ${file?.name} to scene`"
    @click="placement?.action()"
  />
</template>
