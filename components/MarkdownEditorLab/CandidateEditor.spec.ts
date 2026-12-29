// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import CandidateEditor from './CandidateEditor.vue';

enableAutoUnmount(afterEach);

// jsdom lacks the Range layout APIs CodeMirror calls after navigation.
// Real wrapping and scroll positions are checked in the browser lab.
Object.assign(Range.prototype, {
  getClientRects: () => [],
  getBoundingClientRect: () => new DOMRect(),
});

function mountEditor(initial: string) {
  const draft = ref(initial);
  const dirty = vi.fn();
  const updates = vi.fn((value: string) => {
    draft.value = value;
  });
  const parent = defineComponent(() => () => h(CandidateEditor, {
    'modelValue': draft.value,
    'onUpdate:modelValue': updates,
    'onDirty': dirty,
  }));
  const wrapper = mount(parent, {
    attachTo: document.body,
    global: { stubs: { VaButton: { template: '<button><slot /></button>' } } },
  });
  const editor = wrapper.get<HTMLElement>('[role="textbox"]');
  const selectMode = (label: string) => wrapper.findAll('button').find(button => button.text() === label)!.trigger('click');
  async function paste(text: string) {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    editor.element.dispatchEvent(event);
    await nextTick();
  }
  return { wrapper, editor, selectMode, paste, draft, updates, dirty };
}

describe('session plan editor', () => {
  it('reveals only the focused heading and leaves the parent untouched across view changes', async () => {
    const { editor, selectMode, updates, dirty } = mountEditor('# One\n## Two');
    const headings = () => editor.findAll('.md-heading').map(line => line.element.textContent);
    expect(headings()).toEqual(['One', 'Two']);
    editor.element.focus();
    await vi.waitFor(() => expect(editor.get('.md-prefix').text()).toBe('#'));
    expect(headings()).toEqual(['# One', 'Two']);
    await editor.trigger('keydown', { key: 'End', code: 'End', ctrlKey: true });
    expect(editor.get('.md-prefix').text()).toBe('##');
    expect(headings()).toEqual(['One', '## Two']);
    editor.element.blur();
    await vi.waitFor(() => expect(headings()).toEqual(['One', 'Two']));
    await selectMode('Markdown source');
    expect(editor.findAll('.cm-line').map(line => line.text())).toEqual(['# One', '## Two']);
    await selectMode('Live preview');
    expect(headings()).toEqual(['One', 'Two']);
    expect(updates).not.toHaveBeenCalled();
    expect(dirty).not.toHaveBeenCalled();
  });

  it('preserves the insertion point, mixed source and undo history through model echoes and mode changes', async () => {
    const initial = '  ||secret||\r\n\\*literal*\n[map](#dock)  ';
    const { editor, selectMode, draft, updates, dirty, paste } = mountEditor(initial);
    editor.element.focus();
    await paste('## Gate\n');
    expect(editor.get('.md-heading').element.textContent).toBe('Gate');
    expect(draft.value).toBe(`## Gate\r\n${initial}`);
    await selectMode('Markdown source');
    await paste('Note');
    expect(draft.value).toBe(`## Gate\r\nNote${initial}`);
    await selectMode('Live preview');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe(`## Gate\r\n${initial}`);
    expect(updates).toHaveBeenCalledTimes(3);
    expect(dirty).toHaveBeenCalledTimes(3);
  });

  it('accepts clear and reset from the parent without echoing either replacement', async () => {
    const { editor, draft, updates, dirty } = mountEditor('## Old');
    draft.value = '';
    await nextTick();
    expect(editor.text()).toBe('');
    draft.value = '# New';
    await nextTick();
    expect(editor.get('.md-heading').element.textContent).toBe('New');
    expect(updates).not.toHaveBeenCalled();
    expect(dirty).not.toHaveBeenCalled();
  });
});

describe('inline formatting', () => {
  it('collapses heading separators and inline punctuation without removing authored spaces', async () => {
    const heading = '### Evidence from **Rin**';
    const paragraph = 'A **bold**_italic_ word, ~~gone~~ and `code`.';
    const { editor, selectMode, updates } = mountEditor(`${heading}\n${paragraph}`);
    const lines = () => editor.findAll('.cm-line').map(line => line.element.textContent);
    expect(lines()).toEqual(['Evidence from Rin', 'A bolditalic word, gone and code.']);
    editor.element.focus();
    await vi.waitFor(() => expect(lines()[0]).toBe('### Evidence from Rin'));
    await editor.trigger('keydown', { key: 'End', code: 'End' });
    await editor.trigger('keydown', { key: 'ArrowLeft', code: 'ArrowLeft' });
    expect(lines()[0]).toBe(heading);
    await selectMode('Markdown source');
    expect(lines()).toEqual([heading, paragraph]);
    expect(updates).not.toHaveBeenCalled();
  });

  it.each([
    ['Bold', '**', '.md-bold'],
    ['Italic', '*', '.md-italic'],
    ['Strikethrough', '~~', '.md-strike'],
    ['Inline code', '`', '.md-code'],
  ])('applies %s to the saved selection and keeps the text selected', async (label, marker, style) => {
    const { editor, wrapper, updates, dirty, paste } = mountEditor('tide');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    const button = wrapper.get<HTMLButtonElement>(`button[aria-label="${label}"]`);
    button.element.focus();
    await button.trigger('click');
    expect(editor.get(style).text()).toBe('tide');
    expect(document.activeElement).toBe(editor.element);
    await paste('wave');
    expect(updates.mock.calls).toEqual([[`${marker}tide${marker}`], [`${marker}wave${marker}`]]);
    expect(dirty).toHaveBeenCalledTimes(2);
  });

  it('reveals only enclosing pairs, then hides them at the shared boundary', async () => {
    const { editor, updates, paste } = mountEditor('**a *b* c**_d_');
    editor.element.focus();
    async function right(count: number) {
      for (let i = 0; i < count; i++)
        await editor.trigger('keydown', { key: 'ArrowRight', code: 'ArrowRight' });
    }
    const visible = () => editor.findAll('.md-delimiter').map(mark => mark.text());
    await right(5);
    expect(visible()).toEqual(['**', '*', '*', '**']);
    expect(editor.get('.md-bold .md-italic').text()).toBe('b');
    expect(editor.text()).toBe('**a *b* c**d');
    await right(2);
    expect(visible()).toEqual(['**', '**']);
    await right(4);
    expect(visible()).toEqual([]);
    await paste('!');
    expect(updates.mock.calls).toEqual([['**a *b* c**!_d_']]);
    await right(1);
    expect(visible()).toEqual(['_', '_']);
    editor.element.blur();
    await vi.waitFor(() => expect(visible()).toEqual([]));
  });

  it('copies selected Markdown and reveals the intersecting pairs only while focused', async () => {
    const { editor, updates, selectMode } = mountEditor('**a**_b_ `c`');
    editor.element.focus();
    for (let i = 0; i < 7; i++)
      await editor.trigger('keydown', { key: 'ArrowRight', code: 'ArrowRight', shiftKey: true });
    expect(editor.findAll('.md-delimiter').map(mark => mark.text())).toEqual(['**', '**', '_', '_']);
    const setData = vi.fn();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData, clearData: vi.fn() } });
    editor.element.dispatchEvent(event);
    expect(setData).toHaveBeenCalledWith('text/plain', '**a**_b');
    await selectMode('Markdown source');
    editor.element.blur();
    expect(editor.text()).toBe('**a**_b_ `c`');
    expect(updates).not.toHaveBeenCalled();
  });

  it('keeps an escaped star literal without suppressing adjacent bold', async () => {
    const { editor, updates, paste } = mountEditor('');
    editor.element.focus();
    const text = '\\***bold** then **bold**';
    await paste(text);
    expect(editor.findAll('.md-bold').map(span => span.text())).toEqual(['bold', 'bold']);
    expect(editor.text()).toBe('\\*bold then bold');
    expect(updates.mock.calls).toEqual([[text]]);
  });

  it('keeps inline code styled when deleting a surrounding bold delimiter', async () => {
    const { editor, updates, paste } = mountEditor('');
    editor.element.focus();
    await paste('**bad `x`**');
    expect(editor.get('.md-bold .md-code').text()).toBe('x');
    await editor.trigger('keydown', { key: 'Backspace', code: 'Backspace' });
    expect(editor.find('.md-bold, .md-italic').exists()).toBe(false);
    expect(editor.get('.md-code').text()).toBe('x');
    expect(editor.text()).toBe('**bad x*');
    expect(updates.mock.calls).toEqual([['**bad `x`**'], ['**bad `x`*']]);
  });

  it('distinguishes nested marks from an unmatched run after deleting a delimiter', async () => {
    const { editor, updates, paste } = mountEditor('');
    editor.element.focus();
    const text = '***both***\n\n**small silver* compass**';
    await paste(text);
    expect(editor.get('.md-italic .md-bold').text()).toBe('both');
    expect(editor.findAll('.cm-line').map(line => line.text())).toEqual(['both', '', '**small silver* compass**']);
    expect(updates.mock.calls).toEqual([[text]]);
  });

  it('renders completed markup, leaves broken runs editable and respects escapes and code', async () => {
    const { editor, updates, paste } = mountEditor('');
    editor.element.focus();
    const text = '\\*literal\\* `**raw**` ~~gone~~\n\n**end';
    await paste(text);
    expect(editor.get('.md-code').text()).toBe('**raw**');
    expect(editor.get('.md-strike').text()).toBe('gone');
    expect(editor.get('.cm-line').text()).toBe('\\*literal\\* **raw** gone');
    await paste('**');
    expect(editor.get('.md-bold').text()).toBe('end');
    await editor.trigger('keydown', { key: 'Backspace', code: 'Backspace' });
    expect(editor.find('.md-bold, .md-italic').exists()).toBe(false);
    expect(editor.get('.cm-line').text()).toBe('\\*literal\\* **raw** gone');
    await paste('*');
    expect(editor.get('.md-bold').text()).toBe('end');
    expect(updates.mock.calls).toEqual([[text], [`${text}**`], [`${text}*`], [`${text}**`]]);
  });
});

describe('block formatting', () => {
  it.each([
    ['Heading', '## ', '.md-h2'],
    ['Bullet list', '- ', '.md-list'],
    ['Numbered list', '1. ', '.md-list'],
    ['Blockquote', '> ', '.md-quote'],
  ])('inserts %s at the line start and restores the original on undo', async (label, prefix, style) => {
    const before = '  ||secret||  \r\n\n';
    const { editor, wrapper, updates, selectMode, paste } = mountEditor(`${before}note`);
    editor.element.focus();
    await editor.trigger('keydown', { key: 'End', code: 'End', ctrlKey: true });
    const button = wrapper.get<HTMLButtonElement>(`button[aria-label="${label}"]`);
    button.element.focus();
    await button.trigger('click');
    expect(editor.get(style).text()).toBe(`${prefix}note`);
    expect(editor.get('.md-prefix').text()).toBe(prefix.trim());
    await selectMode('Markdown source');
    expect(editor.findAll('.cm-line').at(-1)?.text()).toBe(`${prefix}note`);
    await paste('!');
    await selectMode('Live preview');
    for (let i = 0; i < 2; i++)
      await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(updates.mock.calls).toEqual([[`${before}${prefix}note`], [`${before}${prefix}note!`], [`${before}${prefix}note`], [`${before}note`]]);
  });

  it('reveals only the current prefix or selected syntax across nested items and quotes', async () => {
    const { editor, paste, updates } = mountEditor('');
    editor.element.focus();
    const text = '# **Port**\n- a\n  + b\n\n12) c\n> d';
    await paste(text);
    const prefixes = () => editor.findAll('.md-prefix').map(mark => mark.text());
    expect(prefixes()).toEqual(['>']);
    expect(editor.findAll('.md-bullet')).toHaveLength(2);
    expect(editor.get('.md-number').text()).toBe('12');
    await editor.trigger('keydown', { key: 'Home', code: 'Home', ctrlKey: true });
    expect(prefixes()).toEqual(['#']);
    expect(editor.find('.md-delimiter').exists()).toBe(false);
    await editor.trigger('keydown', { key: 'ArrowRight', code: 'ArrowRight' });
    await editor.trigger('keydown', { key: 'End', code: 'End', ctrlKey: true, shiftKey: true });
    expect(prefixes()).toEqual(['-', '+', '12)', '>']);
    expect(editor.findAll('.md-delimiter')).toHaveLength(2);
    editor.element.blur();
    await vi.waitFor(() => expect(prefixes()).toEqual([]));
    expect(editor.findAll('.cm-line').map(line => line.element.textContent)).toEqual(['Port', '• a', '  • b', '', '12 c', 'd']);
    expect(updates.mock.calls).toEqual([[text]]);
  });

  it('reparses a deleted prefix and leaves quoted code and unsupported text alone', async () => {
    const tail = ' clue  \n\n> `- raw`\n\n||unknown||';
    const { editor, updates } = mountEditor(`-${tail}`);
    editor.element.focus();
    await editor.trigger('keydown', { key: 'Delete', code: 'Delete' });
    expect(editor.find('.md-list').exists()).toBe(false);
    expect(editor.get('.md-code').text()).toBe('- raw');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(editor.get('.md-list').text()).toBe('- clue');
    expect(updates.mock.calls).toEqual([[tail], [`-${tail}`]]);
  });
});
