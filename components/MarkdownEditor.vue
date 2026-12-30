<script setup lang="ts">
import type { ViewUpdate } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, invertedEffects } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { Compartment, EditorState, StateEffect } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { activeFormats, applyFormat, blockFormats, emptyFormat, formattingShortcut, inlineFormats } from './MarkdownEditor/formatting';
import { listEditing } from './MarkdownEditor/listEditing';
import { livePreview, source } from './MarkdownEditor/presentation';

const props = withDefaults(defineProps<{
  modelValue: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}>(), { placeholder: 'Enter markdown here' });
const emit = defineEmits<{
  'update:modelValue': [value: string];
  'dirty': [];
}>();
const expanded = defineModel<boolean>('expanded', { default: false });
const wordCount = computed(() => props.modelValue.match(/\S+/g)?.length ?? 0);
// IMEs can send confirmation keys before CodeMirror sees the first DOM edit.
function guardComposition(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229)
    event.stopPropagation();
}
const host = ref<HTMLElement>();
const modes = { 'Live preview': 'visibility', 'Markdown source': 'integration_instructions' };
const mode = ref<keyof typeof modes>('Live preview');
let view: EditorView | undefined;
const controls = new Compartment();
function controlExtensions() {
  return [
    EditorState.readOnly.of(props.disabled),
    EditorView.editable.of(!props.disabled),
    EditorView.contentAttributes.of({
      'aria-label': props.label || 'Markdown editor',
      'aria-description': 'Tab to indent. Esc then Tab to leave the editor.',
      'aria-disabled': String(props.disabled),
    }),
    placeholder(props.placeholder),
    ...(props.disabled
      ? []
      : [
          EditorView.domEventHandlers({ keydown: formattingShortcut }),
          keymap.of([...historyKeymap, ...listEditing, ...defaultKeymap]),
        ]),
  ];
}
watch(() => [props.disabled, props.label, props.placeholder], () => {
  view?.dispatch({ effects: controls.reconfigure(controlExtensions()) });
});
const presentation = new Compartment();
const currentExtension = () => mode.value === 'Live preview' ? livePreview : source;
let draft = props.modelValue;

const active = ref<ReturnType<typeof activeFormats>>({ heading: 0, labels: [] });
const formatGroups = { 'Inline formatting': inlineFormats, 'Block formatting': blockFormats };
const toolbar = ref<HTMLElement>();
const currentTool = ref('Bold');
const nativeNavigation = ref(false);
function tabIndex(label: string) {
  return nativeNavigation.value || currentTool.value === label ? 0 : -1;
}
function navigateTools(event: KeyboardEvent) {
  if (nativeNavigation.value || !toolbar.value || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
    return;
  const buttons = Array.from(toolbar.value.querySelectorAll('button'));
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  const step = getComputedStyle(toolbar.value).direction === 'rtl' ? -1 : 1;
  const destinations: Record<string, number> = {
    ArrowRight: index + step,
    ArrowLeft: index - step,
    Home: 0,
    End: buttons.length - 1,
  };
  const next = destinations[event.key];
  if (next !== undefined) {
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length]?.focus();
  }
}

function formatSelection(format: Parameters<typeof applyFormat>[1]) {
  if (view && !props.disabled)
    applyFormat(view, format);
}

function changeMode(next: keyof typeof modes) {
  if (!view || next === mode.value)
    return;
  mode.value = next;
  view.dispatch({ effects: [presentation.reconfigure(currentExtension()), view.scrollSnapshot()] });
}

function readingAnchor(editor: EditorView) {
  const { scrollDOM, contentDOM, state } = editor;
  const { top, bottom } = scrollDOM.getBoundingClientRect();
  const head = state.selection.main.head;
  const caret = editor.coordsAtPos(head);
  if (caret && caret.bottom > top && caret.top < bottom)
    return EditorView.scrollIntoView(head);

  // When reading away from the caret, anchor the visible wrapped row, not
  // a pixel offset into a paragraph that may reflow to half its height.
  const x = contentDOM.getBoundingClientRect().left + 16;
  const pos = scrollDOM.scrollTop ? editor.posAtCoords({ x, y: top + 8 }) : null;
  return pos === null
    ? editor.scrollSnapshot()
    : EditorView.scrollIntoView(pos, { y: 'start', yMargin: (editor.coordsAtPos(pos)?.top ?? top) - top });
}

async function toggleLayout() {
  if (!view)
    return;
  const anchor = readingAnchor(view);
  expanded.value = !expanded.value;
  await nextTick();
  view?.focus();
  view?.dispatch({ effects: anchor });
}

// CodeMirror counts every line break as one position. Keep the original
// separators for untouched lines, including documents with mixed endings.
function createState(value: string) {
  draft = value;
  let endings: string[] = value.match(/\r\n?|\n/g) ?? [];
  const preferred = endings[0] ?? '\n';
  const mixed = endings.some(ending => ending !== preferred);
  const restore = StateEffect.define<string[]>();
  function updateDraft(update: ViewUpdate) {
    if (!update.docChanged)
      return;
    update.changes.iterChanges((from, to, start, _end, inserted) => {
      const removed = update.startState.doc.lineAt(to).number - update.startState.doc.lineAt(from).number;
      if (removed || inserted.lines > 1) {
        const index = update.state.doc.lineAt(start).number - 1;
        endings = endings.toSpliced(index, removed, ...Array.from({ length: inserted.lines - 1 }, () => preferred));
      }
    });
    // Undo of a deletion must restore the exact separators, not just the
    // document's preferred one. Grouped undos restore the oldest snapshot last.
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (effect.is(restore))
          endings = effect.value;
      }
    }
    let line = 0;
    const next = update.state.doc.toString().replaceAll('\n', () => endings[line++] ?? preferred);
    if (draft !== next) {
      draft = next;
      emit('update:modelValue', next);
      emit('dirty');
    }
  }
  const state = EditorState.create({
    doc: value,
    extensions: [
      markdown({ base: markdownLanguage, addKeymap: false }),
      history(),
      invertedEffects.of(transaction => mixed && transaction.docChanged ? [restore.of(endings)] : []),
      emptyFormat,
      controls.of(controlExtensions()),
      EditorView.lineWrapping,
      EditorView.updateListener.of(updateDraft),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet || update.docChanged || syntaxTree(update.startState) !== syntaxTree(update.state))
          active.value = activeFormats(update.state);
        if (update.selectionSet || update.docChanged || update.transactions.some(transaction => transaction.reconfigured))
          rememberCaret(update.view);
      }),
      EditorView.domEventObservers({ scroll: (_, editor) => rememberCaret(editor) }),
      presentation.of(currentExtension()),
    ],
  });
  active.value = activeFormats(state);
  return state;
}

// Cache visibility while navigating, not in ResizeObserver: by then the DOM
// may already have wrapped and pushed a previously visible caret off screen.
let caretVisible = false;
let width = 0;
let height = 0;
function rememberCaret(editor: EditorView) {
  editor.requestMeasure({
    key: rememberCaret,
    read({ scrollDOM, state }) {
      if (scrollDOM.clientWidth !== width || scrollDOM.clientHeight !== height)
        return;
      const caret = editor.coordsAtPos(state.selection.main.head);
      const bounds = scrollDOM.getBoundingClientRect();
      caretVisible = !!caret && caret.bottom > bounds.top && caret.top < bounds.bottom;
    },
  });
}

let resize: ResizeObserver | undefined;
onMounted(() => {
  const editor = new EditorView({ parent: host.value, state: createState(props.modelValue) });
  view = editor;
  nativeNavigation.value = 'focusGroup' in HTMLElement.prototype;
  if (typeof ResizeObserver === 'undefined')
    return;
  resize = new ResizeObserver(() => {
    width = editor.scrollDOM.clientWidth;
    height = editor.scrollDOM.clientHeight;
    // CodeMirror applies scroll targets after measuring the new viewport.
    // Leave its reading anchor alone if the user scrolled away from the caret.
    if (caretVisible)
      editor.dispatch({ effects: EditorView.scrollIntoView(editor.state.selection.main.head) });
    else
      editor.requestMeasure();
  });
  resize.observe(editor.scrollDOM);
});
watch(() => props.modelValue, (value) => {
  if (value !== draft)
    view?.setState(createState(value));
});
onBeforeUnmount(() => {
  resize?.disconnect();
  view?.destroy();
});
</script>

<template>
  <div class="live-markdown-editor" :class="{ expanded }">
    <div v-if="expanded || label" class="writing-info">
      <span>{{ label || 'Markdown editor' }}</span>
      <span v-if="expanded">{{ wordCount }} {{ wordCount === 1 ? 'word' : 'words' }}</span>
    </div>
    <div class="editor-tools" role="group" aria-label="Markdown formatting and view">
      <select
        :disabled="disabled"
        aria-label="Heading"
        title="Heading"
        :value="active.heading"
        @change="formatSelection(Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-if="active.heading < 0" disabled value="-1">
          Mixed
        </option>
        <option value="0">
          Paragraph
        </option>
        <option v-for="level in 4" :key="level" :value="level">
          Heading {{ level }}
        </option>
        <option v-if="active.heading > 4" disabled :value="active.heading">
          Heading {{ active.heading }}
        </option>
      </select>
      <div ref="toolbar" role="toolbar" aria-label="Formatting" focusgroup="toolbar wrap" @keydown="navigateTools">
        <VaButtonGroup v-for="(formats, group) in formatGroups" :key="group" role="group" :aria-label="group">
          <VaButton
            v-for="format in formats"
            :key="format.label"
            type="button"
            :disabled="disabled"
            :preset="active.labels.includes(format.label) ? 'primary' : 'secondary'"
            :icon="format.icon"
            :aria-label="format.label"
            :title="format.label"
            :aria-pressed="active.labels.includes(format.label)"
            :tabindex="tabIndex(format.label)"
            @focus="currentTool = format.label"
            @mousedown.prevent
            @click="formatSelection(format)"
          />
        </VaButtonGroup>
      </div>
      <VaButtonGroup role="group" aria-label="Editor view">
        <VaButton
          v-for="(icon, option) in modes"
          :key="option"
          type="button"
          :preset="mode === option ? 'primary' : 'secondary'"
          :icon="icon"
          :aria-label="option"
          :title="option"
          :aria-pressed="mode === option"
          @mousedown.prevent
          @click="changeMode(option)"
        />
      </VaButtonGroup>
      <VaButton
        type="button"
        preset="plain"
        :icon="expanded ? 'fullscreen_exit' : 'fullscreen'"
        :title="expanded ? 'Return to compact editor' : 'Expand editor'"
        :aria-label="expanded ? 'Return to compact editor' : 'Expand editor'"
        :aria-expanded="expanded"
        @mousedown.prevent
        @click="toggleLayout"
      />
    </div>
    <div ref="host" class="editor-host" @keydown.capture="guardComposition" />
  </div>
</template>

<style scoped lang="scss">
.live-markdown-editor {
  display: flex;
  flex-direction: column;
  resize: both;
  overflow: auto;
  max-width: 100%;
  min-width: min(18rem, 100%);
  height: 62vh;
  min-height: 15rem;
  border: 1px solid var(--va-tertiary);
  border-radius: 0.5rem;
}
// User resizing sets inline dimensions in compact mode. Keep them for return.
.live-markdown-editor.expanded {
  resize: none;
  width: 100% !important;
  height: 100% !important;
  .editor-tools {
    justify-content: center;
  }
  :deep(.cm-content) {
    // Keep the side gutters inside CodeMirror's editable hit area.
    padding-inline: max(0.75rem, 50% - 37ch);
  }
}
.writing-info {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 1rem 0;
  font: 400 0.875rem system-ui;
  span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  span + span {
    flex-shrink: 0;
  }
}
.editor-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.5rem;
  border-bottom: 1px solid var(--va-tertiary);
  align-items: center;
  [role='toolbar'] {
    display: contents;
  }
  select {
    background: var(--va-background-primary);
    color: inherit;
    border: 1px solid var(--va-tertiary);
    border-radius: 0.25rem;
    font: 400 0.875rem system-ui;
    padding: 0.25rem;
  }
  @media (forced-colors: active) {
    [aria-pressed='true'] {
      border-bottom: 3px solid Highlight;
    }
  }
  select:focus-visible,
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 1px;
  }
  @media (pointer: coarse) {
    select,
    button {
      min-width: 44px;
      min-height: 44px;
    }
  }
}
.editor-host {
  flex: 1;
  min-height: 0;
  background: var(--va-background-primary);
  :deep(.cm-editor) {
    height: 100%;
  }
  :deep(.cm-focused) {
    outline: 2px solid var(--va-secondary-dark);
    outline-offset: -2px;
  }
  :deep(.cm-scroller) {
    font:
      1rem/1.55 system-ui,
      sans-serif;
  }
  :deep(.cm-content) {
    padding: 0.75rem;
    caret-color: currentColor;
  }
  :deep(.md-heading) {
    font-size: 1.1em;
    font-weight: 600;
  }
  :deep(.md-h1) {
    font-size: 1.75em;
  }
  :deep(.md-h2) {
    font-size: 1.45em;
  }
  :deep(.md-h3) {
    font-size: 1.25em;
  }
  :deep(.md-quote) {
    --quote-inset: 0.65em;
    padding-inline-start: calc(4px + var(--quote-inset));
    box-shadow: inset 0.15em 0 var(--va-secondary);
    background: var(--va-background-secondary);
  }
  :deep(.md-list) {
    // Hang wrapped rows under the item, retaining the source indentation.
    padding-inline-start: calc(4px + var(--quote-inset, 0px) + var(--item-indent));
    text-indent: calc(-1 * var(--item-indent));
  }
  :deep(.md-bullet),
  :deep(.md-number) {
    color: var(--va-secondary);
  }
  :deep(.md-bold) {
    font-weight: 700;
    color: var(--md-bold-color, inherit);
  }
  :deep(.md-italic) {
    font-style: italic;
    color: var(--md-italic-color, inherit);
  }
  :deep(.md-strike) {
    text-decoration: line-through;
  }
  :deep(.md-link) {
    text-decoration: underline;
    color: var(--va-secondary);
  }
  :deep(.md-fence),
  :deep(.md-code) {
    font-family: monospace;
    background: var(--va-background-secondary);
  }
  :deep(.md-delimiter),
  :deep(.md-prefix) {
    color: var(--va-secondary);
  }
}
</style>
