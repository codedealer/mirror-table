<script setup lang="ts">
import type { TableCard } from '~/models/types';

const props = defineProps<{ table: TableCard }>();
const { recordLaunch, remove } = useFirestoreTable();
const notifications = useNotificationStore();
const dialog = ref<HTMLDialogElement>();
const titleId = useId();
const busy = ref(false);

async function deleteTable() {
  dialog.value?.close();
  if (busy.value || props.table.role !== 'owner')
    return;

  busy.value = true;
  try {
    await remove(props.table.id);
    notifications.success('Table deleted');
  } catch {
    notifications.error('Could not finish deleting the table. Please try again.');
  } finally {
    busy.value = false;
  }
}

// Creation seeds both timestamps in one batch so new cards sort first.
const lastLaunch = computed(() => {
  const { lastAccess, createdAt } = props.table;
  return lastAccess && !lastAccess.isEqual(createdAt) ? lastAccess : null;
});

function launch() {
  if (props.table.deleted || busy.value)
    return;
  recordLaunch(props.table.id).catch(error => console.warn('Could not record table launch', error));
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
</script>

<template>
  <VaCard tag="article" class="table-card">
    <div class="content">
      <DriveThumbnail
        v-if="table.thumbnail"
        class="cover"
        :file="table.thumbnail"
        width="300"
        height="150"
        aria-hidden="true"
      />
      <div v-else class="cover placeholder" aria-hidden="true" />
      <h2>
        <span v-if="table.deleted || busy">{{ table.title }}</span>
        <NuxtLink
          v-else
          class="table-link"
          :to="`/g/${table.slug}`"
          :aria-label="`Launch ${table.title}`"
          @click="launch"
          @auxclick.middle="launch"
        >
          {{ table.title }}
        </NuxtLink>
        <VaIcon v-if="!table.deleted && !busy" name="arrow_forward" color="secondary" />
      </h2>
      <div class="details">
        <span v-if="busy">Deleting…</span>
        <span v-else-if="table.deleted">Deletion incomplete</span>
        <span v-else-if="lastLaunch">Last launch: {{ dateFormat.format(lastLaunch.toDate()) }}</span>
        <span v-else-if="table.createdAt">Created: {{ dateFormat.format(table.createdAt.toDate()) }}</span>
        <span v-else>Not launched yet</span>
        <span class="visibility">
          <VaIcon :name="table.type === 'public' ? 'public' : 'lock'" size="14px" />
          {{ table.type === 'public' ? 'Public' : 'Private' }}
        </span>
      </div>
    </div>
    <template v-if="table.role === 'owner'">
      <VaButton
        class="delete"
        preset="plain"
        color="tertiary"
        :icon="table.deleted ? 'refresh' : 'delete_outline'"
        :title="table.deleted ? 'Retry deletion' : 'Delete table'"
        :aria-label="`${table.deleted ? 'Retry deletion of' : 'Delete'} ${table.title}`"
        :loading="busy"
        @click="dialog?.showModal()"
      />
      <dialog ref="dialog" :aria-labelledby="titleId">
        <h1 :id="titleId">
          Delete “{{ table.title }}”?
        </h1>
        <p>This permanently deletes all scenes, elements and categories for everyone. Drive files and widgets are kept.</p>
        <div class="buttons">
          <VaButton autofocus color="secondary-dark" preset="plain" @click="dialog?.close()">
            Cancel
          </VaButton>
          <VaButton color="danger-dark" @click="deleteTable">
            Delete table
          </VaButton>
        </div>
      </dialog>
    </template>
  </VaCard>
</template>

<style scoped>
.table-card {
  block-size: 100%;
}
.table-card:has(a:hover),
.table-card:has(a:focus-visible) {
  outline: 2px solid var(--va-secondary);
  outline-offset: 3px;
}
.table-link {
  color: inherit;
}
.table-link::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
}
.content {
  border-radius: inherit;
  display: grid;
  grid-template-rows: auto 1fr auto;
  block-size: 100%;
  overflow: clip;
}
.cover {
  inline-size: 100%;
  block-size: auto;
  aspect-ratio: 2;
  background-color: var(--va-background-element);
}
.placeholder {
  background:
    url('/logo.svg') center / 22% no-repeat,
    linear-gradient(135deg, #13363e, #231d34 55%, #411f38);
}
h2 {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 1rem 1rem 0.5rem;
  font-size: 1.2rem;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.details,
.visibility {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.details {
  flex-wrap: wrap;
  justify-content: space-between;
  padding: 0 1rem 1rem;
  font-size: 0.8125rem;
  color: #b9c3cf;
}
.table-card:has(.delete) .details {
  padding-inline-end: 3.25rem;
}
.table-card .delete {
  position: absolute;
  z-index: 2;
  inset-block-end: 0.4rem;
  inset-inline-end: 0.35rem;
  min-inline-size: 2.25rem;
  min-block-size: 2.25rem;
}
dialog {
  box-sizing: border-box;
  margin: auto;
  max-inline-size: min(26rem, 90vw);
  padding: 1.5rem;
  border: none;
  border-radius: var(--va-block-border-radius);
  background: var(--va-background-secondary);
  color: inherit;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: rgb(0 0 0 / 65%);
  overflow: hidden;
  overscroll-behavior: contain;
}
dialog h1 {
  font-size: 1.25rem;
  font-weight: 600;
  overflow-wrap: anywhere;
  margin-block-end: 1rem;
}
.buttons {
  display: flex;
  justify-content: flex-end;
  gap: 1.5rem;
  margin-block-start: 1.5rem;
}
</style>
