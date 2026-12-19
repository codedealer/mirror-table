<script setup lang="ts">
import type { TableCard } from '~/models/types';

const props = defineProps<{ table: TableCard }>();
const { recordLaunch } = useFirestoreTable();

// Creation seeds both timestamps in one batch so new cards sort first.
const lastLaunch = computed(() => {
  const { lastAccess, createdAt } = props.table;
  return lastAccess && !lastAccess.isEqual(createdAt) ? lastAccess : null;
});

function launch() {
  recordLaunch(props.table.id).catch(error => console.warn('Could not record table launch', error));
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
</script>

<template>
  <NuxtLink
    class="table-link"
    :to="`/g/${table.slug}`"
    :aria-label="`Launch ${table.title}`"
    @click="launch"
    @auxclick.middle="launch"
  >
    <VaCard tag="article" class="table-card">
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
        {{ table.title }}
        <VaIcon name="arrow_forward" color="secondary" />
      </h2>
      <div class="details">
        <span v-if="lastLaunch">Last launch: {{ dateFormat.format(lastLaunch.toDate()) }}</span>
        <span v-else-if="table.createdAt">Created: {{ dateFormat.format(table.createdAt.toDate()) }}</span>
        <span v-else>Not launched yet</span>
        <span class="visibility">
          <VaIcon :name="table.type === 'public' ? 'public' : 'lock'" size="14px" />
          {{ table.type === 'public' ? 'Public' : 'Private' }}
        </span>
      </div>
    </VaCard>
  </NuxtLink>
</template>

<style scoped>
.table-link {
  display: block;
  block-size: 100%;
  border-radius: var(--va-block-border-radius);
}
.table-link:hover,
.table-link:focus-visible {
  outline: 2px solid var(--va-secondary);
  outline-offset: 3px;
}
.table-card {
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
</style>
