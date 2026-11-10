<script setup lang="ts">
import type { MarkdownStyles } from '~/models/types';

// Value-driven Markdown styling editor (no store dependency): the parent owns
// the value and persistence. Picker updates are emitted continuously so the
// live sample re-renders immediately; the parent decides when to persist.
const props = defineProps<{
  modelValue: MarkdownStyles;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: MarkdownStyles];
}>();

const treatments = [
  { key: 'text', label: 'Text' },
  { key: 'bold', label: 'Bold' },
  { key: 'italic', label: 'Italic' },
  { key: 'quote', label: 'Quote' },
] as const;

type TreatmentKey = (typeof treatments)[number]['key'];

const setColor = (key: TreatmentKey, value: string | null) => {
  const next = { ...props.modelValue };
  if (value && value.length > 0)
    next[key] = value;
  else
    delete next[key];
  emit('update:modelValue', next);
};

const resetAll = () => {
  emit('update:modelValue', {});
};

// Compact sample exercising all four treatments (including bold and italic
// inside a quote) so the live preview shows every affected element.
const sampleSource = `Body text with **bold** and *italic* inline.

> A quote with **bold inside** and *italic*.
`;
</script>

<template>
  <div class="settings-markdown-styling">
    <div class="settings-markdown-styling__controls">
      <div class="settings-markdown-styling__rows">
        <VaColorInput
          v-for="treatment in treatments"
          :key="treatment.key"
          :model-value="modelValue[treatment.key]"
          :label="treatment.label"
          clearable
          @update:model-value="(value) => setColor(treatment.key, value)"
        />
      </div>
      <va-button
        preset="plain"
        icon="restart_alt"
        size="small"
        color="secondary"
        title="Reset all colors"
        aria-label="Reset all colors"
        @click="resetAll"
      />
    </div>

    <div class="settings-markdown-styling__sample">
      <MarkdownRenderer :source="sampleSource" :styles="modelValue" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-markdown-styling {
  align-items: start;
  display: grid;
  gap: 1rem;
  grid-template-columns: minmax(11rem, 14rem) minmax(0, 1fr);
}

.settings-markdown-styling__controls {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;

  > .va-button {
    align-self: flex-end;
  }
}

.settings-markdown-styling__rows {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.settings-markdown-styling__sample {
  background: var(--va-background-element);
  border-radius: 0.5rem;
  min-width: 0;
  padding: 0.75rem 1rem;
}

@media (max-width: 640px) {
  .settings-markdown-styling {
    grid-template-columns: 1fr;
  }
}
</style>
