<script setup lang="ts">
import type { MarkdownStyles } from '~/models/types';

const treatments = [
  { key: 'text', label: 'Text' },
  { key: 'bold', label: 'Bold' },
  { key: 'italic', label: 'Italic' },
  { key: 'quote', label: 'Quote' },
] as const;

type TreatmentKey = (typeof treatments)[number]['key'];

// Entirely local mock state — no authenticated stores, Firebase, or table data.
const styles = ref<MarkdownStyles>({});

const setColor = (key: TreatmentKey, value: string | null) => {
  styles.value[key] = value && value.length > 0 ? value : undefined;
};

const resetAll = () => {
  styles.value = {};
};

// Exercises all four treatments plus nested cases, and the elements that are
// intentionally left untouched (links, code, spoilers, tables, lists).
const sampleSource = `# Markdown styling sample

Body text with **bold** and *italic* inline.

## Nested emphasis

**Bold with *italic* inside** — the innermost (italic) color wins.

*Italic with **bold** inside* — the innermost (bold) color wins.

## Headings

### Subheading

#### Smaller heading

Visit [the Vuestic docs](https://vuestic.dev) and see \`inline code\` here.

## Code

\`\`\`js
function greet(name) {
  return "Hello, " + name + "!";
}
\`\`\`

## Lists

- Unordered one
- Unordered two
  - Nested item

1. Ordered one
2. Ordered two

- [ ] Unchecked task
- [x] Checked task

## Table

| Alpha | Beta |
| ----- | ---- |
| One   | Two  |
| Three | Four |

## Quotes and spoilers

> A quote with **bold inside** and *italic*.

> A nested quote:
>
> > Inner quote with **bold inside a nested quote**.

The ending is a spoiler: !!hidden surprise!!
`;
</script>

<template>
  <div class="md-styling-lab">
    <div class="md-styling-lab__panel md-styling-lab__panel--controls">
      <p class="md-styling-lab__hint">
        Pick a color per treatment. Unset treatments keep the default look;
        links, code, and spoilers always keep their own styling.
      </p>
      <div class="md-styling-lab__rows">
        <VaColorInput
          v-for="treatment in treatments"
          :key="treatment.key"
          :model-value="styles[treatment.key]"
          :label="treatment.label"
          indicator="square"
          clearable
          @update:model-value="(value) => setColor(treatment.key, value)"
        />
      </div>
      <VaButton preset="outlined" icon="restart_alt" @click="resetAll">
        Reset all
      </VaButton>
    </div>

    <div class="md-styling-lab__panel md-styling-lab__panel--sample">
      <MarkdownRenderer :source="sampleSource" :styles="styles" />
    </div>
  </div>
</template>

<style scoped lang="scss">
.md-styling-lab {
  align-items: start;
  display: grid;
  gap: 1.5rem;
  grid-template-columns: minmax(14rem, 20rem) minmax(0, 1fr);
}

.md-styling-lab__panel--controls {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  position: sticky;
  top: 1rem;
}

.md-styling-lab__hint {
  color: var(--va-secondary);
  font-size: 0.8rem;
  line-height: 1.4;
  margin: 0;
}

.md-styling-lab__rows {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.md-styling-lab__panel--sample {
  background: var(--va-background-element);
  border-radius: 0.5rem;
  min-width: 0;
  padding: 1.5rem;
}

@media (max-width: 900px) {
  .md-styling-lab {
    grid-template-columns: 1fr;
  }

  .md-styling-lab__panel--controls {
    position: static;
  }
}
</style>
