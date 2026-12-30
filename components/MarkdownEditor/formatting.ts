import type { ChangeSet, ChangeSpec, EditorState, Line } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { invertedEffects, isolateHistory } from '@codemirror/commands';
import { forceParsing, syntaxTree } from '@codemirror/language';
import { EditorSelection, StateEffect, StateField } from '@codemirror/state';

export const inlineFormats = [
  { label: 'Bold', icon: 'format_bold', marker: '**', node: 'StrongEmphasis', code: 'KeyB' },
  { label: 'Italic', icon: 'format_italic', marker: '*', node: 'Emphasis', code: 'KeyI' },
  { label: 'Strikethrough', icon: 'strikethrough_s', marker: '~~', node: 'Strikethrough', code: 'KeyX' },
  { label: 'Inline code', icon: 'code', marker: '`', node: 'InlineCode', code: 'KeyE' },
] as const;
export const blockFormats = [
  { label: 'Bullet list', icon: 'format_list_bulleted' },
  { label: 'Numbered list', icon: 'format_list_numbered' },
  { label: 'Blockquote', icon: 'format_quote' },
] as const;
type Inline = typeof inlineFormats[number];
type Block = typeof blockFormats[number];

// Empty pairs have no syntax node (**** even parses as a horizontal rule).
// Remember only the pair we inserted, never infer it from literal punctuation.
const pending = StateEffect.define<Inline>();
export const emptyFormat = StateField.define<Inline | undefined>({
  create: () => undefined,
  provide: field => invertedEffects.of((transaction) => {
    const previous = transaction.startState.field(field);
    return previous && transaction.docChanged ? [pending.of(previous)] : [];
  }),
  update(value, transaction) {
    if (transaction.docChanged || !transaction.startState.selection.eq(transaction.newSelection))
      return transaction.effects.find(effect => effect.is(pending))?.value;
    return value;
  },
});

interface Marker { from: number; to: number }
interface InlineRange extends Marker { text: string }

// A double-click often selects a trailing space. Whitespace between spans
// likewise needs no markers and should not turn off the pressed state.
function trimmedRange(state: EditorState, from: number, to: number) {
  if (from >= to)
    return;
  const selected = state.sliceDoc(from, to);
  const text = selected.trim();
  const left = from + (selected.length - selected.trimStart().length);
  if (text)
    return { from: left, to: left + text.length, text };
}

// Paragraphs (including those inside lists and quotes) and headings can each
// hold an inline span. Never wrap the blank lines or block syntax between them.
function inlineRanges(state: EditorState) {
  const { from, to, empty } = state.selection.main;
  if (empty)
    return [{ from, to, text: '' }];
  const ranges: InlineRange[] = [];
  syntaxTree(state).iterate({
    from,
    to,
    enter(node) {
      if (node.name !== 'Paragraph' && node.name !== 'Task' && !node.name.includes('Heading'))
        return;
      const { firstChild, lastChild } = node.node;
      const prefix = firstChild?.name === 'HeaderMark' || firstChild?.name === 'TaskMarker';
      const start = Math.max(from, prefix ? firstChild.to : node.from);
      const end = Math.min(to, lastChild?.name === 'HeaderMark' ? lastChild.from : node.to);
      const range = trimmedRange(state, start, end);
      if (range)
        ranges.push(range);
      return false;
    },
  });
  return ranges;
}

function delimiters(format: Inline, text: string) {
  if (format.node !== 'InlineCode')
    return { open: format.marker, close: format.marker };
  let width = 1;
  for (const [run] of text.matchAll(/`+/g))
    width = Math.max(width, run.length + 1);
  const marker = '`'.repeat(width);
  // CommonMark removes symmetric padding; it keeps edge runs distinct.
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return { open: marker + pad, close: pad + marker };
}

// Collect both sides of the toggle in source order. Only remove existing
// pairs if every selected block is covered; otherwise fill just the gaps.
function inlineCoverage(state: EditorState, format: Inline, ranges: InlineRange[]) {
  const uncovered: InlineRange[] = [];
  const pairs: { open: Marker; close: Marker }[] = [];
  const tree = syntaxTree(state);
  for (const range of ranges) {
    const { from, to } = range;
    const empty = from === to;
    if (empty && state.field(emptyFormat) === format) {
      const width = format.marker.length;
      if (from >= width && state.sliceDoc(from - width, from + width) === format.marker.repeat(2)) {
        pairs.push({ open: { from: from - width, to: from }, close: { from, to: from + width } });
        continue;
      }
    }
    let next = from;
    tree.iterate({
      from,
      to,
      enter(node) {
        if (node.name !== format.node || node.to <= from || node.from >= to)
          return;
        const { firstChild: open, lastChild: close } = node.node;
        if (!open || !close || open.to >= close.from)
          return;
        // An enclosing style that wraps exactly this span contributes no
        // uncovered text (e.g. the outer italic stars in ***bay***).
        let span = node.node;
        while (span.parent && inlineFormats.some(item => item.node === span.parent?.name)
          && span.parent.firstChild?.to === span.from && span.parent.lastChild?.from === span.to) {
          span = span.parent;
        }
        const gap = trimmedRange(state, next, span.from);
        if (gap)
          uncovered.push(gap);
        let pad = 0;
        if (format.node === 'InlineCode') {
          const content = state.sliceDoc(open.to, close.from);
          if (content.startsWith(' ') && content.endsWith(' ') && (content[1] === '`' || content.at(-2) === '`'))
            pad = 1;
        }
        pairs.push({ open: { from: open.from, to: open.to + pad }, close: { from: close.from - pad, to: close.to } });
        next = span.to;
        return false;
      },
    });
    const tail = empty && next === from ? range : trimmedRange(state, next, to);
    if (tail)
      uncovered.push(tail);
  }
  return { uncovered, pairs, active: pairs.length > 0 && !uncovered.length };
}

function selectedLines(state: EditorState) {
  const { doc } = state;
  const { from, to } = state.selection.main;
  const first = doc.lineAt(from).number;
  const last = doc.lineAt(Math.max(from, to - 1)).number;
  return Array.from({ length: last - first + 1 }, (_, index) => prefixes(doc.line(first + index)));
}

function prefixes(line: Line) {
  const indent = line.text.match(/^[ \t]*/)![0].length;
  const quote = line.text.slice(indent).match(/^>[ \t]?/)?.[0] ?? '';
  const rest = line.text.slice(indent + quote.length);
  const list = rest.match(/^(?:[-+*]|\d{1,9}[.)])(?:[ \t]+|$)/)?.[0] ?? '';
  const heading = rest.slice(list.length).match(/^#{1,6}(?:[ \t]+|$)/)?.[0] ?? '';
  const start = line.from + indent;
  const listStart = start + quote.length;
  return { start, quote, listStart, list, headingStart: listStart + list.length, heading };
}

function matches(line: ReturnType<typeof prefixes>, format: Block) {
  if (format.label === 'Blockquote')
    return !!line.quote;
  return !!line.list && (/^\d/.test(line.list) === (format.label === 'Numbered list'));
}

export function activeFormats(state: EditorState) {
  const lines = selectedLines(state);
  const ranges = inlineRanges(state);
  const levels = lines.map(line => line.heading.trim().length);
  return {
    heading: levels.every(level => level === levels[0]) ? levels[0]! : -1,
    labels: [
      ...inlineFormats.filter(format => inlineCoverage(state, format, ranges).active),
      ...blockFormats.filter(format => lines.every(line => matches(line, format))),
    ].map(format => format.label),
  };
}

function blockChanges(state: EditorState, format: Block | number): ChangeSpec {
  const lines = selectedLines(state);
  const remove = typeof format !== 'number' && lines.every(line => matches(line, format));
  return lines.flatMap((line, index) => {
    if (typeof format === 'number') {
      if (line.heading.trim().length === format)
        return [];
      return [{ from: line.headingStart, to: line.headingStart + line.heading.length, insert: format ? `${'#'.repeat(format)} ` : '' }];
    }
    if (!remove && matches(line, format))
      return [];
    if (format.label === 'Blockquote')
      return [{ from: line.start, to: line.start + line.quote.length, insert: remove ? '' : '> ' }];
    const prefix = format.label === 'Bullet list' ? '- ' : `${index + 1}. `;
    return [{ from: line.listStart, to: line.listStart + line.list.length, insert: remove ? '' : prefix }];
  });
}

export function applyFormat(view: EditorView, format: Inline | Block | number) {
  const block = typeof format === 'number' || !('marker' in format);
  const selectionEnd = view.state.selection.main.to;
  if (!block && syntaxTree(view.state).length < selectionEnd && !forceParsing(view, selectionEnd))
    return; // Do not partially format a selection beyond the parsed viewport.
  const { state } = view;
  const { anchor, head } = state.selection.main;
  let edit: ChangeSet;
  let selection: EditorSelection | undefined;
  let placeholder: Inline | undefined;
  if (block) {
    edit = state.changes(blockChanges(state, format));
  } else {
    const ranges = inlineRanges(state);
    const { uncovered, pairs, active } = inlineCoverage(state, format, ranges);
    const changes: ChangeSpec[] = [];
    // When a gap touches an identical delimiter, extend the existing span
    // rather than joining two delimiter runs into literal punctuation.
    const adjacent = new Map<number, Marker>();
    for (const { open, close } of pairs) {
      if (active) {
        changes.push(open, close);
      } else {
        adjacent.set(open.from, open);
        adjacent.set(close.to, close);
      }
    }
    function boundary(from: number, insert: string) {
      const marker = adjacent.get(from);
      return marker && state.sliceDoc(marker.from, marker.to) === insert ? marker : { from, insert };
    }
    for (const range of uncovered) {
      const { open, close } = delimiters(format, range.text);
      changes.push(boundary(range.from, open), boundary(range.to, close));
      if (range.from === range.to) {
        placeholder = format;
        selection = EditorSelection.single(range.from + open.length);
      }
    }
    edit = state.changes(changes);
    if (uncovered.length && !placeholder) {
      const start = edit.mapPos(ranges[0]!.from, 1);
      const end = edit.mapPos(ranges.at(-1)!.to, -1);
      selection = anchor > head ? EditorSelection.single(end, start) : EditorSelection.single(start, end);
    }
  }
  view.focus();
  if (edit.empty)
    return;
  view.dispatch({
    changes: edit,
    selection: selection ?? EditorSelection.single(edit.mapPos(anchor, 1), edit.mapPos(head, 1)),
    effects: placeholder ? pending.of(placeholder) : [],
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
    scrollIntoView: true,
  });
  // Record the interior selection for redo. Otherwise history maps the old
  // caret past both markers. This selection-only event does not edit the draft.
  if (selection)
    view.dispatch({ selection });
}

export function formattingShortcut(event: KeyboardEvent, view: EditorView) {
  if (event.isComposing || view.composing || event.altKey || event.ctrlKey === event.metaKey)
    return false;
  const format = inlineFormats.find(item => event.code === item.code && event.shiftKey === (item.code === 'KeyX'));
  if (!format)
    return false;
  applyFormat(view, format);
  return true;
}
