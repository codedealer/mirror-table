import type { ComputedRef, MaybeRefOrGetter } from 'vue';
import type { MarkdownStyles } from '~/models/types';

/**
 * CSS custom properties consumed by the Markdown renderer. A variable is only
 * present when its treatment is set to a valid, non-empty hex color. With
 * nothing set, the object is empty and the renderer falls back to its default
 * (unchanged) styling.
 */
export type MarkdownStyleVariables = Record<string, string>;

const MD_TEXT_COLOR = '--md-text-color';
const MD_BOLD_COLOR = '--md-bold-color';
const MD_ITALIC_COLOR = '--md-italic-color';
const MD_QUOTE_COLOR = '--md-quote-color';
// A custom quote color is rendered as-is (full opacity). The default quote
// treatment is primary text at reduced opacity, so we flip opacity to 1 only
// while a quote color is set.
const MD_QUOTE_OPACITY = '--md-quote-opacity';

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const normalizedHexColor = (value: unknown): string | undefined => {
  if (typeof value !== 'string')
    return undefined;
  const trimmed = value.trim();
  if (!HEX_COLOR_PATTERN.test(trimmed))
    return undefined;
  return trimmed;
};

/**
 * The single decision point mapping a `MarkdownStyles` value to the CSS custom
 * properties object the `MarkdownRenderer` applies to its root element.
 *
 * Pure mapping: no store, auth, or DOM dependencies. A variable is emitted only
 * for treatments set to a valid, non-empty hex color; empty strings,
 * whitespace, and non-hex values are dropped. With nothing set, no variables
 * are emitted, so default rendering is unchanged.
 */
export const useMarkdownStyles = (
  styles: MaybeRefOrGetter<MarkdownStyles | undefined>,
): ComputedRef<MarkdownStyleVariables> => {
  return computed(() => {
    const source: MarkdownStyles = toValue(styles) ?? {};
    const variables: MarkdownStyleVariables = {};

    const text = normalizedHexColor(source.text);
    if (text !== undefined)
      variables[MD_TEXT_COLOR] = text;

    const bold = normalizedHexColor(source.bold);
    if (bold !== undefined)
      variables[MD_BOLD_COLOR] = bold;

    const italic = normalizedHexColor(source.italic);
    if (italic !== undefined)
      variables[MD_ITALIC_COLOR] = italic;

    const quote = normalizedHexColor(source.quote);
    if (quote !== undefined) {
      variables[MD_QUOTE_COLOR] = quote;
      variables[MD_QUOTE_OPACITY] = '1';
    }

    return variables;
  });
};
