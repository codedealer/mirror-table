<script setup lang="ts">
import type { AssetProperties, DriveAsset, ModalWindow, RawMediaObject } from '~/models/types';
import { useForm } from 'vuestic-ui';
import AppPropertiesTitleForm from '~/components/AppPropertiesTitleForm.vue';
import { usePreviewImage } from '~/composables/usePreviewImage';
import { PreviewPropertiesFactory } from '~/models/PreviewProprerties';
import { AssetPropertiesKinds, DataRetrievalStrategies, DriveMimeTypes, ModalWindowStatus } from '~/models/types';
import { nameValidationsRules } from '~/utils';

const props = defineProps<{
  window: ModalWindow;
  media?: RawMediaObject;
}>();

const { file, label } = useDriveFile<DriveAsset>(
  toRef(() => props.window.id),
  {
    predicate: isDriveAsset,
    strategy: DataRetrievalStrategies.OPTIMISTIC_CACHE,
  },
);

const {
  imageFileId,
  file: imageFile,
  isLoading: imageLoading,
  error: imageError,
} = usePreviewImage(file, {
  strategy: DataRetrievalStrategies.RECENT,
});

const saving = ref(false);
const isLoading = computed(() => (
  saving.value
  || props.window.status === ModalWindowStatus.LOADING
  || file.value?.loading
  || imageLoading.value
));

const isTrashed = computed(() => !!file.value?.trashed);
const isDisabled = computed(() => isLoading.value || isTrashed.value);

const expanded = ref(false);
const body = ref('');

// A successful save briefly clears the media while Drive refreshes its checksum.
// Keep the editor mounted during that gap so the echo preserves undo and focus.
const ready = ref(false);
const source = computed(() => props.media?.id === props.window.id ? props.media.data : undefined);
watch([() => props.window.id, source], ([id, data], [previous]) => {
  if (id !== previous) {
    ready.value = false;
    expanded.value = false;
    body.value = '';
  }
  if (data !== undefined) {
    ready.value = true;
    body.value = data;
  }
}, { immediate: true });

const windowStore = useWindowStore();

const fileName = ref('');
const showTitle = ref(false);
const title = ref('');

watchEffect(() => {
  if (showTitle.value && !title.value) {
    title.value = label.value;
  }
});

watchEffect(() => {
  if (!file.value) {
    return;
  }

  showTitle.value = file.value.appProperties.showTitle;
  title.value = file.value.appProperties.title;
  fileName.value = label.value;
});

watchEffect(() => {
  windowStore.setWindowTitle(props.window, label.value);
});

const setDirty = () => {
  if (
    isDisabled.value
  ) {
    return;
  }

  windowStore.setWindowStatus(props.window, ModalWindowStatus.DIRTY);
};

const onImageUpdate = (fileId: string = '') => {
  if (isDisabled.value) {
    return;
  }

  imageFileId.value = fileId;
  setDirty();
};

const windowForm = ref();
const { validate } = useForm(windowForm);

const updatePreviewProperties = (assetProperties: AssetProperties) => {
  // check if the image is dirty
  if (
    (!imageFileId.value && !assetProperties.preview)
    || (imageFileId.value === assetProperties.preview?.id)
  ) {
    return assetProperties;
  }

  if (!imageFile.value) {
    // remove the existing preview
    assetProperties.preview = null;
    return assetProperties;
  }

  // set the new preview
  assetProperties.preview = PreviewPropertiesFactory({
    id: imageFile.value.id,
    nativeWidth: imageFile.value.imageMediaMetadata.width,
    nativeHeight: imageFile.value.imageMediaMetadata.height,
  });

  return assetProperties;
};

const saveDisabled = computed(() => !file.value || isDisabled.value
  || (ready.value && source.value === undefined) || props.window.status === ModalWindowStatus.SYNCED);

const submit = async () => {
  if (!file.value || saveDisabled.value) {
    return;
  }

  if (!validate()) {
    expanded.value = false;
    const notificationStore = useNotificationStore();
    notificationStore.error('Please fix the errors in the form');
    return;
  }

  try {
    saving.value = true;
    windowStore.setWindowStatus(props.window, ModalWindowStatus.LOADING);

    const appProperties = structuredClone(toRaw(file.value.appProperties)) as AssetProperties;

    appProperties.title = title.value;
    appProperties.showTitle = appProperties.title ? showTitle.value : false;

    // save image if available
    if (file.value.appProperties.kind !== AssetPropertiesKinds.TEXT) {
      updatePreviewProperties(appProperties);
    }

    // file needs to be sent only if the body has changed
    let blob: File | undefined;
    // check if the editor is dirty
    if (source.value !== undefined && body.value !== source.value) {
      blob = new File(
        [body.value],
        fileName.value,
        {
          type: DriveMimeTypes.MARKDOWN,
        },
      );
    }

    const driveFileStore = useDriveFileStore();
    await driveFileStore.saveFile(
      file.value.id,
      appProperties,
      blob ?? fileName.value,
    );

    // ^ media will be updated automatically when md5checksum changes

    windowStore.setWindowStatus(props.window, ModalWindowStatus.SYNCED);
  } catch (e) {
    console.error(e);
    const notificationStore = useNotificationStore();
    notificationStore.error(extractErrorMessage(e));

    windowStore.setWindowStatus(props.window, ModalWindowStatus.ERROR);
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <div class="markdown-form-container" :class="{ 'asset-writing': expanded }">
    <va-form
      ref="windowForm"
      tag="form"
      class="vertical-form window-form markdown-form"
      @invalid.capture="expanded = false"
      @submit.prevent="submit"
    >
      <div v-show="!expanded" class="horizontal-control">
        <va-input
          v-model="fileName"
          name="title"
          label="Title"
          :min-length="1"
          :max-length="100"
          :rules="nameValidationsRules"
          counter
          required
          :disabled="isDisabled"
          @update:dirty="setDirty"
        />

        <AppPropertiesTitleForm
          v-if="file?.appProperties?.kind !== AssetPropertiesKinds.TEXT"
          v-model:show-title="showTitle"
          v-model:title="title"
          :disabled="isDisabled"
          @update:dirty="setDirty"
        />
      </div>

      <div
        v-if="file?.appProperties?.kind !== AssetPropertiesKinds.TEXT"
        v-show="!expanded"
        class="vertical-form__image"
      >
        <DriveThumbnail
          :file="imageFile"
          :error="imageError"
          :file-is-loading="imageLoading"
          :upload-parent-id="file?.parents?.[0]"
          width="200"
          height="200"
          :allow-upload="!!file && !isDisabled"
          :removable="!isDisabled"
          @remove="onImageUpdate"
          @upload="onImageUpdate"
          @error="console.error"
        />
      </div>

      <MarkdownEditor
        v-if="ready"
        :key="window.id"
        v-model="body"
        v-model:expanded="expanded"
        class="asset-editor"
        :label="expanded ? fileName || label : undefined"
        placeholder="Enter markdown here"
        :disabled="isDisabled || source === undefined"
        @dirty="setDirty"
      />

      <div class="vertical-form__actions">
        <va-button
          preset="outlined"
          type="submit"
          :disabled="saveDisabled"
          :loading="isLoading"
        >
          Save
        </va-button>
      </div>
    </va-form>
  </div>
</template>

<style scoped lang="scss">
.markdown-form {
  overflow: auto;
}
.asset-editor {
  flex: 1 0 15rem;
  resize: none;
}
.asset-writing {
  position: fixed;
  inset: 0;
  z-index: 3;
  background: var(--window-container-background);
}
</style>
