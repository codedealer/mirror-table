<script setup lang="ts">
import MarkdownEditor from './MarkdownEditor.vue';
import { sessionPlan } from './MarkdownEditorLab/sessionPlan';

const expanded = ref(false);
const draft = ref(sessionPlan);
</script>

<template>
  <div :class="{ 'markdown-writing': expanded }">
    <div v-if="!expanded" class="sample-controls">
      <span>{{ draft === sessionPlan ? 'Original sample' : 'Edited locally' }} · {{ draft.match(/\S+/g)?.length ?? 0 }} words</span>
      <VaButton preset="plain" size="small" @click="draft = ''">
        Clear
      </VaButton>
      <VaButton preset="secondary" size="small" @click="draft = sessionPlan">
        Reset
      </VaButton>
    </div>
    <MarkdownEditor v-model="draft" v-model:expanded="expanded" label="Private Content" />
  </div>
</template>

<style scoped>
:global(.dev-layout:has(.markdown-writing) .dev-layout__sidebar) {
  display: none;
}
.markdown-writing {
  position: fixed;
  inset: 0;
  z-index: 1;
  background: var(--va-background-primary);
}
.sample-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
  font-size: 0.875rem;
}
.sample-controls span {
  margin-right: auto;
}
@media (pointer: coarse) {
  .sample-controls button {
    min-height: 44px;
  }
}
</style>
