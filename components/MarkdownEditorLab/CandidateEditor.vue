<script setup lang="ts">
import type { ViewUpdate } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { livePreview, source } from './presentation';

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{
  'update:modelValue': [value: string];
  'dirty': [];
}>();
const host = ref<HTMLElement>();
const modes = ['Live preview', 'Markdown source'] as const;
const mode = ref<typeof modes[number]>('Live preview');
const presentation = new Compartment();
const currentExtension = () => mode.value === 'Live preview' ? livePreview : source;
let view: EditorView | undefined;
let draft = props.modelValue;

const formats = [
  { label: 'Bold', icon: 'format_bold', marker: '**' },
  { label: 'Italic', icon: 'format_italic', marker: '*' },
  { label: 'Strikethrough', icon: 'strikethrough_s', marker: '~~' },
  { label: 'Inline code', icon: 'code', marker: '`' },
  { label: 'Heading', icon: 'title', marker: '## ', block: true },
  { label: 'Bullet list', icon: 'format_list_bulleted', marker: '- ', block: true },
  { label: 'Numbered list', icon: 'format_list_numbered', marker: '1. ', block: true },
  { label: 'Blockquote', icon: 'format_quote', marker: '> ', block: true },
];

function applyFormat(marker: string, block = false) {
  if (!view)
    return;
  view.focus();
  const { from, to, anchor, head } = view.state.selection.main;
  view.dispatch({
    changes: block
      ? { from: view.state.doc.lineAt(from).from, insert: marker }
      : [{ from, insert: marker }, { from: to, insert: marker }],
    selection: { anchor: anchor + marker.length, head: head + marker.length },
    scrollIntoView: true,
    userEvent: 'input.format',
  });
}

function changeMode(next: typeof modes[number]) {
  if (!view || next === mode.value)
    return;
  mode.value = next;
  view.dispatch({ effects: [presentation.reconfigure(currentExtension()), view.scrollSnapshot()] });
}

// CodeMirror counts every line break as one position. Keep the original
// separators for untouched lines, including documents with mixed endings.
function createState(value: string) {
  draft = value;
  const endings: string[] = value.match(/\r\n?|\n/g) ?? [];
  const preferred = endings[0] ?? '\n';
  function updateDraft(update: ViewUpdate) {
    if (!update.docChanged)
      return;
    update.changes.iterChanges((from, to, start, _end, inserted) => {
      const removed = update.startState.doc.lineAt(to).number - update.startState.doc.lineAt(from).number;
      if (removed || inserted.lines > 1)
        endings.splice(update.state.doc.lineAt(start).number - 1, removed, ...Array.from({ length: inserted.lines - 1 }, () => preferred));
    });
    let line = 0;
    const next = update.state.doc.toString().replaceAll('\n', () => endings[line++] ?? preferred);
    if (draft !== next) {
      draft = next;
      emit('update:modelValue', next);
      emit('dirty');
    }
  }
  return EditorState.create({
    doc: value,
    extensions: [
      markdown({ base: markdownLanguage, addKeymap: false }),
      history(),
      keymap.of([...historyKeymap, ...defaultKeymap]),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'Markdown editor' }),
      EditorView.updateListener.of(updateDraft),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet || update.docChanged || update.transactions.some(transaction => transaction.reconfigured))
          rememberCaret(update.view);
      }),
      EditorView.domEventObservers({ scroll: (_, editor) => rememberCaret(editor) }),
      presentation.of(currentExtension()),
    ],
  });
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
  <div class="candidate-editor">
    <div class="editor-tools" role="group" aria-label="Markdown formatting and view">
      <VaButton
        v-for="format in formats"
        :key="format.label"
        preset="plain"
        size="small"
        :icon="format.icon"
        :aria-label="format.label"
        :title="format.label"
        @mousedown.prevent
        @click="applyFormat(format.marker, format.block)"
      />
      <VaButton
        v-for="option in modes"
        :key="option"
        :preset="mode === option ? 'outlined' : 'plain'"
        size="small"
        :aria-pressed="mode === option"
        @mousedown.prevent
        @click="changeMode(option)"
      >
        {{ option }}
      </VaButton>
    </div>
    <div ref="host" class="editor-host" />
  </div>
</template>

<style scoped lang="scss">
.candidate-editor {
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
.editor-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  padding: 0.5rem;
  border-bottom: 1px solid var(--va-tertiary);
  button {
    min-width: 24px;
  }
  button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 1px;
  }
  @media (pointer: coarse) {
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
