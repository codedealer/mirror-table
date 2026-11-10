<script setup lang="ts">
import type { DriveAsset, DriveImage, SceneElementScreen } from '~/models/types';
import { TableModes } from '~/models/types';

const props = defineProps<{
  item: SceneElementScreen;
}>();

const tableStore = useTableStore();
const sceneStore = useSceneStore();
const layersStore = useLayersStore();

const isEditable = computed(() => {
  return tableStore.mode === TableModes.OWN;
});

const { file, isLoading: fileIsLoading } = useDriveFile<DriveAsset>(
  toRef(() => props.item.file),
  {
    strategy: DataRetrievalStrategies.RECENT,
    predicate: isDriveAsset,
  },
);

const { media: contentObject } = useDriveMedia(file);

const { file: imageFile, isLoading: imageIsLoading } = useDriveFile<DriveImage>(
  toRef(() => props.item.thumbnail ?? ''),
  {
    strategy: DataRetrievalStrategies.LAZY,
  },
);

const { media: imageObject } = useDriveMedia(imageFile);

const { src } = useMediaImageSrc(imageObject);

const isLoading = computed(() => {
  return fileIsLoading.value || imageIsLoading.value;
});

const userStore = useUserStore();
// The profile is reactive through the existing Firestore listener, so the
// user's Markdown styling propagates live to this surface, including from
// another tab.
const markdownStyles = computed(() => userStore.profile?.settings.markdownStyling);

const toggleEnabled = () => {
  if (!isEditable.value) {
    return;
  }

  sceneStore.updateElement(props.item.id, {
    enabled: !props.item.enabled,
  });
};
</script>

<template>
  <div
    v-show="layersStore.hideHiddenElements ? item.enabled : true"
    class="title-screen"
    :class="item.enabled ? '' : 'title-screen--hidden'"
  >
    <div class="title-screen__controls">
      <div class="title-screen__controls__status">
        <va-icon
          v-show="isLoading"
          name="sync"
          color="primary"
          size="medium"
          spin
        />

        <va-button
          v-show="!isLoading && isEditable"
          :disabled="isLoading"
          :icon="item.enabled ? 'visibility' : 'visibility_off'"
          :color="item.enabled ? 'primary' : 'warning'"
          preset="plain"
          size="large"
          @click="toggleEnabled"
        >
          {{ item.enabled ? '' : 'Screen is hidden' }}
        </va-button>
      </div>
      <div v-show="isEditable" class="title-screen__controls__actions">
        <va-button
          :disabled="!isEditable"
          :loading="isLoading"
          :icon="isLoading ? 'loading' : 'close'"
          color="text-primary"
          preset="plain"
          size="large"
          @click="sceneStore.removeElement(props.item)"
        />
      </div>
    </div>
    <div class="title-screen__content">
      <div
        v-if="imageFile"
        class="title-screen__content__image"
      >
        <DriveThumbnail
          :src="src"
          :file-is-loading="!src"
          fit="contain"
          :width="imageFile.imageMediaMetadata.width ?? 32"
          :height="imageFile.imageMediaMetadata.height ?? 32"
          :class="contentObject && contentObject.data ? 'title-screen__content__image--with-text' : ''"
        />
      </div>
      <div class="title-screen__content__text">
        <MarkdownRenderer
          :source="contentObject?.data ?? ''"
          :styles="markdownStyles"
        />
      </div>
    </div>
    <div class="title-screen__status" />
  </div>
</template>

<style scoped lang="scss">

</style>
