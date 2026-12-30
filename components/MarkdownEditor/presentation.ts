import type { Range } from '@codemirror/state';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, ViewPlugin, WidgetType } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt();

// Match the saved renderer's decoding of angle brackets, escapes and entities
// before deciding whether the destination can be hidden behind its label.
function acceptsDestination(raw: string): boolean {
  const destination = markdown.helpers.parseLinkDestination(raw, 0, raw.length);
  return destination.ok && destination.pos === raw.length
    && markdown.validateLink(markdown.normalizeLink(destination.str));
}

export const source = syntaxHighlighting(HighlightStyle.define([
  { tag: tags.heading, color: '#80e9ef', fontWeight: 'bold' },
  { tag: tags.strong, color: '#ffc0dc', fontWeight: 'bold' },
  { tag: tags.emphasis, color: '#ffc0dc', fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.monospace, tags.url], color: '#ffda91' },
  { tag: [tags.processingInstruction, tags.quote, tags.list], color: '#b7c8ff' },
]));

const inlineStyles = new Map([
  ['StrongEmphasis', 'md-bold'],
  ['Emphasis', 'md-italic'],
  ['Strikethrough', 'md-strike'],
  ['InlineCode', 'md-code'],
]);

const concealed = Decoration.replace({});
const bullet = Decoration.replace({
  widget: new class extends WidgetType {
    toDOM() {
      const marker = document.createElement('span');
      marker.className = 'md-bullet';
      marker.textContent = '•';
      return marker;
    }
  }(),
});

function renderPreview(view: EditorView) {
  const { state } = view;
  const selection = state.selection.main;
  const decorations: Range<Decoration>[] = [];
  const tree = syntaxTree(state);
  // The parser can split a broken **pair* into a literal star and italic.
  // Rejected outer marks are literal too, but escapes never join a run.
  const rejectedMarks = new Set<number>();
  function unmatchedNeighbor(pos: number, side: -1 | 1, marker: string) {
    const index = side < 0 ? pos - 1 : pos;
    if (index < 0 || state.sliceDoc(index, index + 1) !== marker)
      return false;
    const neighbor = tree.resolveInner(pos, side);
    return neighbor.name !== 'Escape' && (neighbor.name !== 'EmphasisMark' || rejectedMarks.has(neighbor.from));
  }

  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from,
      to,
      enter(node) {
        if (node.name === 'FencedCode') {
          decorations.push(Decoration.mark({ class: 'md-fence' }).range(node.from, node.to));
          return false;
        }
        if (node.name === 'Link') {
          // Only collapse complete, single-line inline links. References,
          // potentially unsafe destinations and images stay literal.
          const close = node.node.getChildren('LinkMark')[1];
          const url = node.node.getChild('URL');
          if (!close || close.from <= node.from + 1 || !url || state.doc.lineAt(node.from).to < node.to
            || !/^\]\(/.test(state.sliceDoc(close.from, url.from))
            || !acceptsDestination(state.sliceDoc(url.from, url.to))) {
            return;
          }
          const active = view.hasFocus && selection.from < node.to && selection.to > node.from;
          const delimiter = active ? Decoration.mark({ class: 'md-delimiter' }) : concealed;
          decorations.push(
            delimiter.range(node.from, node.from + 1),
            Decoration.mark({ class: 'md-link' }).range(node.from + 1, close.from),
            delimiter.range(close.from, node.to),
          );
          return;
        }
        const style = inlineStyles.get(node.name);
        if (style) {
          const { firstChild: open, lastChild: close } = node.node;
          if (!open || !close || open.to >= close.from)
            return;

          if (open.name === 'EmphasisMark') {
            const marker = state.sliceDoc(open.from, open.from + 1);
            if (unmatchedNeighbor(node.from, -1, marker) || unmatchedNeighbor(node.to, 1, marker)) {
              rejectedMarks.add(open.from);
              rejectedMarks.add(close.from);
              return; // Still visit independent formatting inside the broken pair.
            }
          }

          const active = view.hasFocus && selection.from < node.to && selection.to > node.from;
          const delimiter = active ? Decoration.mark({ class: 'md-delimiter' }) : concealed;
          decorations.push(
            delimiter.range(open.from, open.to),
            Decoration.mark({ class: style }).range(open.to, close.from),
            delimiter.range(close.from, close.to),
          );
          return;
        }
        if (node.name.startsWith('ATXHeading')) {
          const line = state.doc.lineAt(node.from);
          decorations.push(Decoration.line({ class: `md-heading md-h${node.name.at(-1)}` }).range(line.from));
          return;
        }
        if (node.name !== 'HeaderMark' && node.name !== 'ListMark' && node.name !== 'QuoteMark')
          return;

        const line = state.doc.lineAt(node.from);
        const active = view.hasFocus && (selection.empty
          ? selection.from >= line.from && selection.from <= line.to
          : selection.from < node.to && selection.to > node.from);
        let hidden = concealed;
        let end = node.to;
        if (node.name === 'HeaderMark') {
          if (!node.node.parent?.name.startsWith('ATXHeading'))
            return;
          // The parser excludes the separator after the hashes from HeaderMark.
          end += line.text.slice(node.to - line.from).match(/^[ \t]*/)![0].length;
        }
        if (node.name === 'QuoteMark') {
          decorations.push(Decoration.line({ class: 'md-quote' }).range(line.from));
          if (/[ \t]/.test(line.text.charAt(node.to - line.from)))
            end++;
        }
        if (node.name === 'ListMark') {
          // Approximate the leading spaces in the proportional editor font.
          const indent = Math.min(8, (node.from - line.from) * 0.3 + (node.to - node.from) * 0.6 + 0.3);
          decorations.push(Decoration.line({
            class: 'md-list',
            attributes: { style: `--item-indent: ${indent}em` },
          }).range(line.from));
          if (node.to - node.from === 1) {
            hidden = bullet;
          } else if (!active) {
            decorations.push(Decoration.mark({ class: 'md-number' }).range(node.from, node.to - 1));
            decorations.push(concealed.range(node.to - 1, node.to));
            return;
          }
        }
        decorations.push(active
          ? Decoration.mark({ class: 'md-prefix' }).range(node.from, node.to)
          : hidden.range(node.from, end));
      },
    });
  }
  return Decoration.set(decorations, true);
}

export const livePreview = ViewPlugin.fromClass(class {
  decorations;

  constructor(view: EditorView) {
    this.decorations = renderPreview(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged
      || syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.decorations = renderPreview(update.view);
    }
  }
}, { decorations: plugin => plugin.decorations });
