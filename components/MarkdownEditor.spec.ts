// @vitest-environment jsdom
import { enableAutoUnmount, mount } from '@vue/test-utils';
import MarkdownIt from 'markdown-it';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import MarkdownEditor from './MarkdownEditor.vue';

enableAutoUnmount(afterEach);

// jsdom lacks the Range layout APIs CodeMirror calls after navigation.
// Real wrapping and scroll positions are checked in the browser lab.
Object.assign(Range.prototype, {
  getClientRects: () => [],
  getBoundingClientRect: () => new DOMRect(),
});

function mountEditor(initial: string) {
  const draft = ref(initial);
  const disabled = ref(false);
  const dirty = vi.fn();
  const updates = vi.fn((value: string) => {
    draft.value = value;
  });
  const parent = defineComponent(() => () => h(MarkdownEditor, {
    'modelValue': draft.value,
    'disabled': disabled.value,
    'label': 'Private Content',
    'onUpdate:modelValue': updates,
    'onDirty': dirty,
  }));
  const wrapper = mount(parent, {
    attachTo: document.body,
    global: { stubs: {
      VaButton: { template: '<button><slot /></button>' },
      VaButtonGroup: { template: '<div><slot /></div>' },
    } },
  });
  const editor = wrapper.get<HTMLElement>('[role="textbox"]');
  const selectMode = (label: string) => wrapper.get(`button[aria-label="${label}"]`).trigger('click');
  async function paste(text: string) {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    editor.element.dispatchEvent(event);
    await nextTick();
  }
  return { wrapper, editor, selectMode, paste, draft, updates, dirty, disabled };
}

describe('markdown editor', () => {
  it('disables editing and shortcuts without resetting the previous history', async () => {
    const { editor, wrapper, disabled, draft, updates, dirty, paste } = mountEditor('original');
    editor.element.focus();
    await paste('new ');
    disabled.value = true;
    await nextTick();
    expect(editor.attributes('contenteditable')).toBe('false');
    expect(wrapper.get('select').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[aria-label="Bold"]').attributes('disabled')).toBeDefined();
    for (const code of ['KeyB', 'KeyI', 'KeyE', 'KeyX', 'KeyZ']) {
      const event = new KeyboardEvent('keydown', { key: code.at(-1), code, ctrlKey: true, shiftKey: code === 'KeyX', bubbles: true, cancelable: true });
      expect(editor.element.dispatchEvent(event)).toBe(true);
    }
    await paste('ignored');
    expect(draft.value).toBe('new original');
    expect(updates).toHaveBeenCalledTimes(1);
    expect(dirty).toHaveBeenCalledTimes(1);
    disabled.value = false;
    await nextTick();
    editor.element.focus();
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe('original');
  });

  it('restores legacy line separators exactly when undoing a multiline replacement', async () => {
    const original = 'one  \r\ntwo\nthree\rfour';
    const { editor, paste, draft } = mountEditor(original);
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    await paste('replacement');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe(original);
    await editor.trigger('keydown', { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(draft.value).toBe('replacement');
  });

  it('cannot undo into a replaced document', async () => {
    const { editor, paste, draft, updates, dirty } = mountEditor('first');
    editor.element.focus();
    await paste('edited ');
    draft.value = 'second';
    await nextTick();
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(editor.text()).toBe('second');
    expect(updates).toHaveBeenCalledTimes(1);
    expect(dirty).toHaveBeenCalledTimes(1);
  });

  it.each([
    '<javascript:alert(1)>',
    'javascript&#58;alert(1)',
    'javascript\\:alert(1)',
    'j&#x61;vascript:alert(1)',
  ])('keeps a renderer-rejected destination literal in both layouts: %s', async (destination) => {
    const text = `[unsafe](${destination}) beside`;
    expect(new MarkdownIt({ breaks: true }).render(text)).not.toContain('<a ');
    const { editor, wrapper, draft, updates, dirty } = mountEditor(text);
    expect(editor.text()).toBe(text);
    await wrapper.get('[title="Expand editor"]').trigger('click');
    expect(editor.text()).toBe(text);
    expect(editor.find('a, .md-link').exists()).toBe(false);
    expect(draft.value).toBe(text);
    expect(updates).not.toHaveBeenCalled();
    expect(dirty).not.toHaveBeenCalled();
  });

  it('reveals link source without navigation or embedding and leaves fenced punctuation literal', async () => {
    const text = '[Port](https://example.org)\n\n```md\n**literal**\n```\n\n![image](https://example.org/i) [ref][id]';
    const rendered = new MarkdownIt({ breaks: true }).render(text);
    expect(rendered).toContain('<a href="https://example.org">Port</a>');
    expect(rendered).toContain('<code class="language-md">**literal**');
    const { editor, updates, draft, paste } = mountEditor(text);
    expect(editor.get('.md-link').text()).toBe('Port');
    expect(editor.get('.cm-line').text()).toBe('Port');
    expect(editor.find('a, img[src], iframe, .md-bold').exists()).toBe(false);
    expect(editor.findAll('.md-fence').map(span => span.text())).toContain('**literal**');
    expect(editor.text()).toContain('![image](https://example.org/i) [ref][id]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'ArrowRight', code: 'ArrowRight' });
    expect(editor.get('.cm-line').text()).toBe('[Port](https://example.org)');
    expect(updates).not.toHaveBeenCalled();
    await paste('Old ');
    expect(draft.value).toBe(`[Old ${text.slice(1)}`);
  });

  it('groups the icon-only views separately from fullscreen and marks the active mode', async () => {
    const { wrapper, selectMode } = mountEditor('');
    const group = wrapper.get('[role="group"][aria-label="Editor view"]');
    expect(group.findAll('button')).toHaveLength(2);
    for (const label of ['Live preview', 'Markdown source']) {
      await selectMode(label);
      const button = group.get(`button[aria-label="${label}"]`);
      expect(group.get('[aria-pressed="true"]').element).toBe(button.element);
      expect(button.attributes('preset')).toBe('primary');
      expect(group.get('[aria-pressed="false"]').attributes('preset')).toBe('secondary');
      expect(button.attributes('title')).toBe(label);
      expect(button.attributes('icon')).toBeTruthy();
      expect(button.text()).toBe('');
    }
    expect(wrapper.text()).not.toContain('Esc then Tab');
  });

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

  it('keeps focus, selection, source mode and earlier undo history through a writing session', async () => {
    const { editor, wrapper, selectMode, paste, draft, updates, dirty } = mountEditor('tide');
    const toggle = async (label: string) => {
      const button = wrapper.get<HTMLButtonElement>(`button[aria-label="${label}"]`);
      button.element.focus();
      await button.trigger('click');
      expect(document.activeElement).toBe(editor.element);
      expect(wrapper.get('[role="textbox"]').element).toBe(editor.element);
      expect(wrapper.get('[title="Markdown source"]').attributes('aria-pressed')).toBe('true');
    };
    editor.element.focus();
    await paste('Rising ');
    await selectMode('Markdown source');
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    await toggle('Expand editor');
    expect(wrapper.text()).toContain('Private Content');
    expect(wrapper.text()).toContain('2 words');
    await paste('Harbor');
    expect(draft.value).toBe('Harbor');
    expect(wrapper.text()).toContain('1 word');
    await toggle('Return to compact editor');
    expect(wrapper.text()).not.toContain('1 word');
    expect(updates).toHaveBeenCalledTimes(2);
    expect(dirty).toHaveBeenCalledTimes(2);
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe('Rising tide');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe('tide');
  });

  it('accepts clear and reset from the parent without echoing either replacement', async () => {
    const { editor, draft, updates, dirty } = mountEditor('## Old');
    draft.value = '';
    await nextTick();
    expect(editor.text()).toBe('Enter markdown here');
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

describe('formatting commands', () => {
  it.each([
    ['Bold', 'KeyB', '**', false],
    ['Italic', 'KeyI', '*', true],
    ['Inline code', 'KeyE', '`', false],
    ['Strikethrough', 'KeyX', '~~', true],
  ] as const)('uses the physical shortcut and toggles %s at the caret and across a selection', async (label, code, marker, metaKey) => {
    const { editor, wrapper, draft, paste, updates } = mountEditor('');
    const button = wrapper.get(`button[aria-label="${label}"]`);
    editor.element.focus();
    const shortcut = async () => {
      const event = new KeyboardEvent('keydown', {
        key: 'ж',
        code,
        ctrlKey: !metaKey,
        metaKey,
        shiftKey: code === 'KeyX',
        bubbles: true,
        cancelable: true,
      });
      editor.element.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await nextTick();
    };
    await shortcut();
    expect(button.attributes('aria-pressed')).toBe('true');
    await button.trigger('click');
    expect(draft.value).toBe('');
    await shortcut();
    await paste('bay');
    expect(draft.value).toBe(`${marker}bay${marker}`);
    await shortcut();
    expect(button.attributes('aria-pressed')).toBe('false');
    expect(draft.value).toBe('bay');
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    await button.trigger('click');
    expect(button.attributes('aria-pressed')).toBe('true');
    await shortcut();
    expect(draft.value).toBe('bay');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe(`${marker}bay${marker}`);
    await editor.trigger('keydown', { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(draft.value).toBe('bay');
    expect(updates).toHaveBeenCalledTimes(9);
  });

  it('restores a pending pair on redo and leaves selected edge spaces outside the markers', async () => {
    const { editor, wrapper, draft, paste } = mountEditor('');
    const bold = wrapper.get('button[aria-label="Bold"]');
    await bold.trigger('click');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    await editor.trigger('keydown', { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(bold.attributes('aria-pressed')).toBe('true');
    await bold.trigger('click');
    expect(draft.value).toBe('');
    await paste('  bay ');
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    await bold.trigger('click');
    expect(draft.value).toBe('  **bay** ');
    await bold.trigger('click');
    expect(draft.value).toBe('  bay ');
  });

  it('recognizes a bold span selected with peripheral whitespace and undoes its removal', async () => {
    const { editor, wrapper, draft, updates } = mountEditor(' **bay** ');
    const bold = wrapper.get('button[aria-label="Bold"]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    expect(bold.attributes('aria-pressed')).toBe('true');
    await editor.trigger('keydown', { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(draft.value).toBe(' bay ');
    expect(bold.attributes('aria-pressed')).toBe('false');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe(' **bay** ');
    expect(bold.attributes('aria-pressed')).toBe('true');
    expect(updates).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a`b', '``a`b``'],
    ['a``b`c', '```a``b`c```'],
    ['`bay', '`` `bay ``'],
    ['bay``', '``` bay`` ```'],
    ['`bay``', '``` `bay`` ```'],
    ['`', '`` ` ``'],
  ])('toggles the whole inline code selection %s with a distinct delimiter', async (text, wrapped) => {
    const { editor, wrapper, draft, paste } = mountEditor(text);
    const code = wrapper.get('button[aria-label="Inline code"]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    await editor.trigger('keydown', { key: 'e', code: 'KeyE', ctrlKey: true });
    expect(draft.value).toBe(wrapped);
    expect(editor.findAll('.md-code').map(span => span.text())).toEqual([text]);
    expect(code.attributes('aria-pressed')).toBe('true');
    await code.trigger('click');
    expect(draft.value).toBe(text);
    expect(code.attributes('aria-pressed')).toBe('false');
    await paste('pier');
    expect(draft.value).toBe('pier');
  });

  it.each([
    ['**bay** **pier**', true, 'bay pier'],
    ['**bay** pier', false, '**bay** **pier**'],
    ['bay **pier**', false, '**bay** **pier**'],
    ['**bay** and __pier__', false, '**bay** **and** __pier__'],
    ['**bay**  __pier__', true, 'bay  pier'],
    ['**bay**, **pier**', false, '**bay,** **pier**'],
    ['***bay*** **pier**', true, '*bay* pier'],
  ] as const)('toggles bold by coverage within one paragraph: %s', async (original, active, expected) => {
    const { editor, wrapper, draft, updates } = mountEditor(original);
    const bold = wrapper.get('button[aria-label="Bold"]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    expect(bold.attributes('aria-pressed')).toBe(String(active));
    await editor.trigger('keydown', { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(draft.value).toBe(expected);
    expect(bold.attributes('aria-pressed')).toBe(String(!active));
    expect(editor.find('.md-bold .md-bold').exists()).toBe(false);
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(updates.mock.calls).toEqual([[expected], [original]]);
    expect(bold.attributes('aria-pressed')).toBe(String(active));
  });

  it('toggles bold across paragraphs as one edit without formatting the blank line', async () => {
    const original = 'bay\n\npier';
    const formatted = '**bay**\n\n**pier**';
    const { editor, wrapper, draft, updates } = mountEditor(original);
    const bold = wrapper.get('button[aria-label="Bold"]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    const toggle = () => editor.trigger('keydown', { key: 'b', code: 'KeyB', ctrlKey: true });
    await toggle();
    expect(draft.value).toBe(formatted);
    expect(editor.findAll('.md-bold').map(span => span.text())).toEqual(['bay', 'pier']);
    expect(bold.attributes('aria-pressed')).toBe('true');
    await toggle();
    expect(draft.value).toBe(original);
    expect(bold.attributes('aria-pressed')).toBe('false');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe(formatted);
    expect(bold.attributes('aria-pressed')).toBe('true');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(updates.mock.calls).toEqual([[formatted], [original], [formatted], [original]]);
  });

  it('keeps block prefixes and existing spans intact when applying a mixed selection', async () => {
    const { editor, wrapper, draft } = mountEditor('## **Bay**\r\n- pier\n  - rope  \n\n> tide\n\n```\nraw\n```');
    const bold = wrapper.get('button[aria-label="Bold"]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    expect(bold.attributes('aria-pressed')).toBe('false');
    await bold.trigger('click');
    expect(draft.value).toBe('## **Bay**\r\n- **pier**\n  - **rope**  \n\n> **tide**\n\n```\nraw\n```');
    expect(bold.attributes('aria-pressed')).toBe('true');
    await bold.trigger('click');
    expect(draft.value).toBe('## Bay\r\n- pier\n  - rope  \n\n> tide\n\n```\nraw\n```');
  });

  it('maps a backward selection across code spans with different delimiter widths', async () => {
    const { editor, wrapper, draft, paste } = mountEditor('a`b\n\n> pier');
    const code = wrapper.get('button[aria-label="Inline code"]');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'End', code: 'End', ctrlKey: true });
    await editor.trigger('keydown', { key: 'Home', code: 'Home', ctrlKey: true, shiftKey: true });
    await code.trigger('click');
    expect(draft.value).toBe('``a`b``\n\n> `pier`');
    expect(code.attributes('aria-pressed')).toBe('true');
    await code.trigger('click');
    expect(draft.value).toBe('a`b\n\n> pier');
    await paste('bay');
    expect(draft.value).toBe('bay');
  });

  it('ignores composition, extra modifiers and unrelated physical keys', () => {
    const { editor, updates } = mountEditor('plain');
    editor.element.focus();
    for (const extra of [{ isComposing: true }, { altKey: true }, { shiftKey: true }, { ctrlKey: false }, { metaKey: true }, { code: 'KeyX' }, { code: 'KeyQ' }]) {
      const event = new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, bubbles: true, cancelable: true, ...extra });
      editor.element.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(updates).not.toHaveBeenCalled();
  });

  it('removes just the enclosing emphasis pair and keeps the selected text and nested styles', async () => {
    const { editor, wrapper, draft, paste } = mountEditor('__*bay*__');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    const bold = wrapper.get('button[aria-label="Bold"]');
    expect(bold.attributes('aria-pressed')).toBe('true');
    await bold.trigger('click');
    expect(draft.value).toBe('*bay*');
    expect(editor.get('.md-italic').text()).toBe('bay');
    await paste('pier');
    expect(draft.value).toBe('pier');
  });

  it('replaces heading levels or returns to paragraph, leaving deeper headings elsewhere intact', async () => {
    const { editor, wrapper, draft, selectMode, paste } = mountEditor('## map\r\n###### Deep');
    const heading = wrapper.get<HTMLSelectElement>('select[aria-label="Heading"]');
    await nextTick();
    expect(heading.element.value).toBe('2');
    for (const level of [1, 2, 3, 4]) {
      await heading.setValue(String(level));
      expect(draft.value).toBe(`${'#'.repeat(level)} map\r\n###### Deep`);
      expect(editor.get(`.md-h${level}`).text()).toBe(`${'#'.repeat(level)} map`);
    }
    await selectMode('Markdown source');
    await heading.setValue('0');
    await paste('!');
    expect(draft.value).toBe('!map\r\n###### Deep');
    await editor.trigger('keydown', { key: 'End', code: 'End', ctrlKey: true });
    expect(heading.element.value).toBe('6');
    expect(heading.get('option[value="6"]').attributes('disabled')).toBeDefined();
  });

  it('toggles and switches selected block prefixes as single edits with mixed line endings', async () => {
    const { wrapper, editor, updates, draft } = mountEditor('+ map\r\n  pier\nbay\n');
    editor.element.focus();
    await editor.trigger('keydown', { key: 'a', code: 'KeyA', ctrlKey: true });
    const bullet = wrapper.get('button[aria-label="Bullet list"]');
    const numbered = wrapper.get('button[aria-label="Numbered list"]');
    const quote = wrapper.get('button[aria-label="Blockquote"]');
    const group = wrapper.get('[role="group"][aria-label="Block formatting"]');
    expect(group.element.contains(bullet.element)).toBe(true);
    expect(group.element.contains(numbered.element)).toBe(true);
    await bullet.trigger('click');
    expect(draft.value).toBe('+ map\r\n  - pier\n- bay\n');
    expect(bullet.attributes('aria-pressed')).toBe('true');
    await numbered.trigger('click');
    expect(bullet.attributes('aria-pressed')).toBe('false');
    expect(bullet.attributes('preset')).toBe('secondary');
    expect(numbered.attributes('aria-pressed')).toBe('true');
    expect(numbered.attributes('preset')).toBe('primary');
    const ordered = '1. map\r\n  2. pier\n3. bay\n';
    expect(draft.value).toBe(ordered);
    await quote.trigger('click');
    expect(draft.value).toBe('> 1. map\r\n  > 2. pier\n> 3. bay\n');
    await quote.trigger('click');
    expect(draft.value).toBe(ordered);
    await numbered.trigger('click');
    expect(draft.value).toBe('map\r\n  pier\nbay\n');
    await editor.trigger('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe(ordered);
    expect(updates).toHaveBeenCalledTimes(6);
  });
});

describe('structured writing', () => {
  function writing(initial: string) {
    const result = mountEditor(initial);
    const field = result.editor.element;
    field.focus();
    function press(key: string, extra: KeyboardEventInit = {}) {
      const event = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true, ...extra });
      field.dispatchEvent(event);
      return event.defaultPrevented;
    }
    press('End', { ctrlKey: true });
    return { ...result, press };
  }

  it.each([
    ['* scout', '* '],
    ['+ flank', '+ '],
    ['9. guard', '10. '],
    ['> 12) retreat', '> 13) '],
    ['> > hush', '> > '],
    ['## Ambush', ''],
    ['```\n- literal', ''],
    ['\\- escaped', ''],
  ])('continues only parsed markup after %s', async (initial, prefix) => {
    const { press, paste, updates } = writing(initial);
    press('Enter');
    await paste('next');
    expect(updates.mock.calls).toEqual([[`${initial}\n${prefix}`], [`${initial}\n${prefix}next`]]);
  });

  it.each(['- ambush', '> alert', '4. wait'])('exits the empty item after %s', async (initial) => {
    const { press, paste, draft } = writing(initial);
    press('Enter');
    press('Enter');
    await paste('plain');
    expect(draft.value).toBe(`${initial}\n\nplain`);
    expect(new MarkdownIt().render(draft.value)).toMatch(/<\/(?:ul|ol|blockquote)>\n<p>plain<\/p>\n$/);
  });

  it.each(['- ', '1. ', '> '])('removes a standalone %s without a leading blank', async (initial) => {
    const { press, paste, draft } = writing(initial);
    press('Enter');
    await paste('After');
    expect(draft.value).toBe('After');
  });

  it.each(['> - Ambush', '> > Ambush'])('exits only the inner block of %s', async (initial) => {
    const { press, paste, draft } = writing(initial);
    press('Enter');
    press('Enter');
    await paste('After');
    expect(draft.value).toBe(`${initial}\n> \n> After`);
    expect(new MarkdownIt().render(draft.value)).toMatch(/<\/(?:ul|blockquote)>\n<p>After<\/p>\n<\/blockquote>\n$/);
  });

  it('starts a new paragraph outside a nested encounter list after undo and redo', async () => {
    const { press, paste, draft } = writing('-  Ambush');
    press('Enter');
    press('Tab');
    await paste('Scouts');
    press('Tab', { shiftKey: true });
    press('Tab');
    press('Enter');
    press('Enter');
    press('z', { code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe('-  Ambush\n   -  Scouts\n   -  ');
    press('y', { code: 'KeyY', ctrlKey: true });
    await paste('After');
    expect(draft.value).toBe('-  Ambush\n   -  Scouts\n\nAfter');
    expect(new MarkdownIt().render(draft.value)).toContain('</ul>\n</li>\n</ul>\n<p>After</p>');
  });

  it('nests, continues, outdents and restores caret positions through undo and redo', async () => {
    const { press, paste, draft, selectMode } = writing('- ambush');
    press('Enter');
    press('Tab');
    await paste('scout');
    press('Enter');
    expect(draft.value).toBe('- ambush\n  - scout\n  - ');
    press('Tab', { shiftKey: true });
    expect(draft.value).toBe('- ambush\n  - scout\n- ');
    await selectMode('Markdown source');
    press('z', { code: 'KeyZ', ctrlKey: true });
    expect(draft.value).toBe('- ambush\n  - scout\n  - ');
    press('y', { code: 'KeyY', ctrlKey: true });
    await paste('charge');
    expect(draft.value).toBe('- ambush\n  - scout\n- charge');
  });

  it('aligns nested items under numbered content and keeps the caret in the text', async () => {
    const { press, draft, paste } = writing('10. wait\r\n11. go');
    press('ArrowLeft');
    press('Tab');
    expect(draft.value).toBe('10. wait\r\n    11. go');
    press('Tab', { shiftKey: true });
    await paste('!');
    expect(draft.value).toBe('10. wait\r\n11. g!o');
  });

  it.each([
    ['-  Ambush', '-  ', '   -  '],
    ['> 10.   Ambush', '> 11.   ', '>       11.   '],
    ['-\tAmbush', '-\t', '    -\t'],
  ])('aligns Tab with the content of %s and Shift+Tab with its marker', async (initial, sibling, nested) => {
    const { press, paste, draft, selectMode } = writing(initial);
    await selectMode('Markdown source');
    press('Enter');
    expect(draft.value).toBe(`${initial}\n${sibling}`);
    press('Tab');
    await paste('Scouts');
    expect(draft.value).toBe(`${initial}\n${nested}Scouts`);
    press('ArrowLeft');
    press('Tab', { shiftKey: true });
    await paste('!');
    expect(draft.value).toBe(`${initial}\n${sibling}Scout!s`);
  });

  it('outdents extra child indentation back to the parent marker', async () => {
    const { press, draft, paste } = writing(' -  Ambush\n     - Scouts');
    press('Tab', { shiftKey: true });
    await paste('!');
    expect(draft.value).toBe(' -  Ambush\n - Scouts!');
  });

  it('leaves prefixes editable character by character', () => {
    const { press, updates } = writing('- go');
    press('ArrowLeft');
    press('ArrowLeft');
    press('Backspace');
    press('Backspace');
    expect(updates.mock.calls).toEqual([['-go'], ['go']]);
  });

  it('describes the escape, yields focus navigation and ignores IME keys', () => {
    const { editor, press, draft, updates } = writing('plain');
    expect(editor.attributes('aria-description')).toContain('Esc then Tab');
    for (const key of ['Enter', 'Tab', 'Backspace'])
      expect(press(key, { isComposing: true })).toBe(false);
    expect(press('Tab', { shiftKey: true })).toBe(false);
    press('Escape', { keyCode: 27 });
    expect(press('Tab', { keyCode: 9 })).toBe(false);
    expect(updates).not.toHaveBeenCalled();
    press('ArrowLeft', { keyCode: 37 });
    press('Tab', { keyCode: 9 });
    expect(draft.value).toBe('plai  n');
  });
});
