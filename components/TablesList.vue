<script setup lang="ts">
import type { TableCard } from '~/models/types';
import { useFirestore } from '@vueuse/firebase/useFirestore';
import { collection, orderBy, query } from 'firebase/firestore';

const userStore = useUserStore();
const { $db } = useNuxtApp();

const q = computed(() => {
  if (!userStore.isAuthenticated || !userStore.user) {
    return false;
  }
  return query(
    collection($db, 'users', userStore.user.uid, 'tables')
      .withConverter(firestoreDataConverter<TableCard>()),
    orderBy('lastAccess', 'desc'),
  );
});

const failed = ref(false);
const tables = useFirestore(q, undefined, {
  errorHandler: () => { failed.value = true; },
}) as Ref<TableCard[] | undefined>;

const pageSize = 12;
const page = ref(1);
const search = ref('');
const heading = ref<HTMLHeadingElement>();
const matches = computed(() => {
  const term = search.value.trim().toLocaleLowerCase();
  const all = tables.value ?? [];
  return term ? all.filter(table => table.title.toLocaleLowerCase().includes(term)) : all;
});
const pages = computed(() => Math.ceil(matches.value.length / pageSize));
const start = computed(() => (page.value - 1) * pageSize);
const visible = computed(() => matches.value.slice(start.value, start.value + pageSize));

watch(search, () => {
  page.value = 1;
});
watch(pages, (count) => {
  page.value = Math.min(page.value, count || 1);
});

function reset() {
  search.value = '';
  page.value = 1;
}

async function goToPage(value: number) {
  page.value = value;
  // Wait for VaPagination to finish focusing the selected button.
  await nextTick();
  heading.value?.focus({ preventScroll: true });
  heading.value?.scrollIntoView({ block: 'start' });
}
</script>

<template>
  <div class="library">
    <div class="toolbar">
      <h1 ref="heading" tabindex="-1">
        My tables
      </h1>
      <div class="actions">
        <VaInput
          v-model="search"
          class="search"
          placeholder="Search tables"
          input-aria-label="Search tables"
          aria-reset-label="Clear search"
          clearable
          clear-value=""
        >
          <template #prependInner>
            <VaIcon name="search" />
          </template>
        </VaInput>
        <TablesListElementNew @created="reset" />
      </div>
    </div>
    <p v-if="failed" class="message" role="alert">
      Couldn’t load your tables. Refresh the page to try again.
    </p>
    <div v-else-if="!tables" class="grid" aria-busy="true">
      <VaSkeleton v-for="n in 3" :key="n" variant="rounded" height="16rem" />
    </div>
    <div v-else-if="!tables.length" class="message">
      <h2>No tables yet</h2>
      <p>Create a table to organize scenes for a campaign or presentation.</p>
    </div>
    <div v-else-if="!matches.length" class="message">
      <p role="status">
        No tables match your search.
      </p>
      <VaButton preset="plain" color="secondary" @click="reset">
        Clear search
      </VaButton>
    </div>
    <template v-else>
      <ul class="grid" role="list">
        <li v-for="table in visible" :key="table.id">
          <TablesListElementTable :table="table" />
        </li>
      </ul>
      <div class="footer">
        <span role="status">
          <template v-if="pages > 1">{{ start + 1 }}–{{ start + visible.length }} of </template>
          {{ matches.length }} {{ matches.length === 1 ? 'table' : 'tables' }}
        </span>
        <VaPagination
          v-if="pages > 1"
          :model-value="page"
          :pages="pages"
          :visible-pages="3"
          :boundary-links="false"
          color="secondary"
          aria-label="Table pages"
          @update:model-value="goToPage"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.library {
  max-inline-size: 90rem;
  margin-inline: auto;
  padding: 0 clamp(1rem, 4vw, 4rem) 3rem;
}
.toolbar,
.actions,
.footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 1rem;
}
.toolbar {
  margin-block-end: 1.5rem;
}
h1 {
  font-size: 2rem;
  font-weight: 700;
  scroll-margin-block-start: 2rem;
}
.actions {
  flex: 1 1 22rem;
  justify-content: flex-end;
}
.search {
  flex: 1 1 8rem;
  min-inline-size: 0;
  max-inline-size: 19rem;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
  gap: 1.5rem;
  list-style: none;
  padding: 0;
  margin: 0;
}
.footer {
  margin-block-start: 1.5rem;
  color: #b9c3cf;
  font-size: 0.875rem;
}
.message {
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: 4rem 1rem;
  text-align: center;
  border: 1px dashed var(--va-background-border);
  border-radius: var(--va-block-border-radius);
}
.message h2 {
  font-size: 1.25rem;
  font-weight: 600;
}
@media (max-width: 36rem) {
  .actions {
    justify-content: space-between;
  }
  .search {
    max-inline-size: none;
  }
}
</style>
