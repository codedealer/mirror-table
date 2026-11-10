import type { MarkdownStyles } from '~/models/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMarkdownStyles } from './useMarkdownStyles';

const TEXT = '#112233';
const BOLD = '#ff0000';
const ITALIC = '#00ff00';
const QUOTE = '#0000ff';

beforeEach(() => {
  vi.stubGlobal('computed', <T>(getter: () => T) => ({
    get value() {
      return getter();
    },
  }));
  vi.stubGlobal('toValue', (value: unknown) => {
    if (typeof value === 'function')
      return (value as () => unknown)();
    if (value && typeof value === 'object' && 'value' in value)
      return (value as { value: unknown }).value;
    return value;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useMarkdownStyles', () => {
  describe('all-unset inputs', () => {
    it('emits no variables for an empty styles object', () => {
      expect(useMarkdownStyles({}).value).toEqual({});
    });

    it('emits no variables when the source is undefined', () => {
      expect(useMarkdownStyles(undefined).value).toEqual({});
    });

    it('emits no variables when every field is undefined', () => {
      const styles: MarkdownStyles = { text: undefined, bold: undefined, italic: undefined, quote: undefined };
      expect(useMarkdownStyles(styles).value).toEqual({});
    });
  });

  describe('single treatment set', () => {
    it('emits only the text variable', () => {
      expect(useMarkdownStyles({ text: TEXT }).value).toEqual({
        '--md-text-color': TEXT,
      });
    });

    it('emits only the bold variable', () => {
      expect(useMarkdownStyles({ bold: BOLD }).value).toEqual({
        '--md-bold-color': BOLD,
      });
    });

    it('emits only the italic variable', () => {
      expect(useMarkdownStyles({ italic: ITALIC }).value).toEqual({
        '--md-italic-color': ITALIC,
      });
    });

    it('emits the quote variable and flips quote opacity to 1 (rendered as-is)', () => {
      expect(useMarkdownStyles({ quote: QUOTE }).value).toEqual({
        '--md-quote-color': QUOTE,
        '--md-quote-opacity': '1',
      });
    });
  });

  describe('mixed set', () => {
    it('emits exactly the set variables and omits the unset ones', () => {
      expect(useMarkdownStyles({ text: TEXT, quote: QUOTE }).value).toEqual({
        '--md-text-color': TEXT,
        '--md-quote-color': QUOTE,
        '--md-quote-opacity': '1',
      });
    });

    it('emits all color variables (and quote opacity) when everything is set', () => {
      expect(useMarkdownStyles({ text: TEXT, bold: BOLD, italic: ITALIC, quote: QUOTE }).value).toEqual({
        '--md-text-color': TEXT,
        '--md-bold-color': BOLD,
        '--md-italic-color': ITALIC,
        '--md-quote-color': QUOTE,
        '--md-quote-opacity': '1',
      });
    });

    it('omits the quote opacity variable when no quote color is set', () => {
      expect(useMarkdownStyles({ text: TEXT, bold: BOLD, italic: ITALIC }).value).toEqual({
        '--md-text-color': TEXT,
        '--md-bold-color': BOLD,
        '--md-italic-color': ITALIC,
      });
    });
  });

  describe('invalid and empty inputs', () => {
    it('drops empty strings', () => {
      expect(useMarkdownStyles({ text: '', bold: '' }).value).toEqual({});
    });

    it('drops whitespace-only values', () => {
      expect(useMarkdownStyles({ text: '   ', quote: '\t' }).value).toEqual({});
    });

    it('drops non-hex garbage', () => {
      expect(useMarkdownStyles({ text: 'not-a-color', bold: '#zzz', italic: 'rgb(0,0,0)', quote: '123456' }).value).toEqual({});
    });

    it('drops a missing hash prefix', () => {
      expect(useMarkdownStyles({ text: 'ff0000' }).value).toEqual({});
    });

    it('keeps valid values and drops invalid ones in the same object', () => {
      expect(useMarkdownStyles({ text: TEXT, bold: 'garbage', quote: '   ' }).value).toEqual({
        '--md-text-color': TEXT,
      });
    });

    it('trims surrounding whitespace from a valid hex color', () => {
      expect(useMarkdownStyles({ text: ` ${TEXT} ` }).value).toEqual({
        '--md-text-color': TEXT,
      });
    });

    it('accepts 3, 4, 6, and 8 digit hex colors', () => {
      expect(useMarkdownStyles({ text: '#abc', bold: '#abcd', italic: '#aabbcc', quote: '#aabbccff' }).value).toEqual({
        '--md-text-color': '#abc',
        '--md-bold-color': '#abcd',
        '--md-italic-color': '#aabbcc',
        '--md-quote-color': '#aabbccff',
        '--md-quote-opacity': '1',
      });
    });
  });

  describe('reactive sources', () => {
    it('reads a getter source (as MarkdownRenderer passes its prop)', () => {
      let current: MarkdownStyles | undefined = { quote: QUOTE };
      const result = useMarkdownStyles(() => current);
      expect(result.value).toEqual({
        '--md-quote-color': QUOTE,
        '--md-quote-opacity': '1',
      });
      current = { text: TEXT };
      expect(result.value).toEqual({
        '--md-text-color': TEXT,
      });
    });
  });
});
