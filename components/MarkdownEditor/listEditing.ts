import type { EditorState, Line } from '@codemirror/state';
import type { EditorView, KeyBinding } from '@codemirror/view';
import { isolateHistory } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { countColumn } from '@codemirror/state';

// Only continue actual Markdown markers, not list-like lines in a code fence.
// Keep the author's quote depth, indentation, delimiter and separator intact.
function prefix(state: EditorState, line: Line) {
  const tree = syntaxTree(state);
  let start = line.from;
  let quoteStart = start;
  while (start < line.to) {
    const offset = state.sliceDoc(start, line.to).search(/\S/);
    if (offset < 0)
      break;
    const mark = tree.resolve(start + offset, 1);
    if (mark.name === 'ListMark')
      return { start, mark, quoteStart };
    if (mark.name !== 'QuoteMark')
      break;
    quoteStart = start;
    start = mark.to + Number(/[ \t]/.test(state.sliceDoc(mark.to, mark.to + 1)));
  }
  return { start, quoteStart };
}

function continueItem({ state, dispatch }: EditorView) {
  const { from, empty } = state.selection.main;
  const line = state.doc.lineAt(from);
  const { start, mark, quoteStart } = prefix(state, line);
  const end = mark?.to ?? start;
  if (!empty || from < end || end === line.from)
    return false;

  const exit = !state.sliceDoc(end, line.to).trim();
  const left = exit ? (mark ? start : quoteStart) : from;
  let insert = '';
  if (exit) {
    // Without a blank line Markdown treats the following paragraph as a
    // lazy continuation. Keep any outer quote on both sides of the break.
    if (line.number > 1) {
      const previous = state.doc.line(line.number - 1);
      const prior = prefix(state, previous);
      if (state.sliceDoc(prior.mark?.to ?? prior.start, previous.to).trim())
        insert = `\n${state.sliceDoc(line.from, left)}`;
    }
  } else {
    insert = `\n${state.sliceDoc(line.from, start)}`;
    if (mark) {
      const marker = state.sliceDoc(start, end).replace(/\d+/, n => String(Number(n) + 1));
      const separator = state.sliceDoc(end, from).match(/^[ \t]+/)?.[0] ?? ' ';
      insert += marker + separator;
    }
  }
  dispatch(state.update({
    changes: { from: left, to: exit ? line.to : from, insert },
    selection: { anchor: left + insert.length },
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  }));
  return true;
}

function indentItem({ state, dispatch }: EditorView, outdent = false) {
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const { start, mark } = prefix(state, line);
  if (!mark && outdent)
    return false;
  let edit = state.replaceSelection('  ');
  if (mark) {
    const item = mark.parent;
    let relative = outdent ? item?.parent?.parent : item?.prevSibling;
    while (relative?.name === 'QuoteMark')
      relative = relative.prevSibling;
    const parentMark = relative?.name === 'ListItem' ? relative.firstChild : null;
    const indent = state.sliceDoc(start, mark.from);
    let insert = outdent ? indent.slice(0, -2) : `${indent}  `;
    if (parentMark) {
      const parent = state.doc.lineAt(parentMark.from);
      const base = prefix(state, parent).start - parent.from;
      const column = (offset: number) => countColumn(parent.text, 4, offset);
      insert = ' '.repeat(column(parentMark.from - parent.from) - column(base));
      if (!outdent) {
        // Markdown uses four-column tab stops. Empty items and code blocks
        // (five or more separator columns) use a single padding column.
        const end = parentMark.to - parent.from;
        const content = parent.text.slice(end).search(/[^ \t]/);
        const padding = content < 0 ? 1 : column(end + content) - column(end);
        insert += ' '.repeat(parentMark.to - parentMark.from + (padding > 4 ? 1 : padding));
      }
    }
    if (insert === indent)
      return false;
    const changes = state.changes({ from: start, to: mark.from, insert });
    edit = { changes, selection: state.selection.map(changes, 1) };
  }
  dispatch(state.update({ ...edit, annotations: isolateHistory.of('full'), scrollIntoView: true }));
  return true;
}

export const listEditing: KeyBinding[] = [
  { key: 'Enter', run: continueItem },
  { key: 'Tab', run: indentItem, shift: view => indentItem(view, true) },
];
