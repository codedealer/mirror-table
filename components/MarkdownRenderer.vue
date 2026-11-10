<script setup lang="ts">
import type { MarkdownStyles } from '~/models/types';
import MarkDownItSpoiler from '@traptitech/markdown-it-spoiler';
import MarkdownIt from 'markdown-it';
import MarkdownItAbbr from 'markdown-it-abbr';
import MarkdownItAnchor from 'markdown-it-anchor';
import MarkDownItAttribution from 'markdown-it-attribution';
import MarkdownItFootnote from 'markdown-it-footnote';
import MarkdownItSub from 'markdown-it-sub';
import MarkdownItSup from 'markdown-it-sup';
import MarkdownItTaskLists from 'markdown-it-task-lists';

const props = defineProps<{
  source: string;
  styles?: MarkdownStyles;
}>();

// Applies the user's Markdown styling (if any) to the root element as CSS custom
// properties. With no styles set this is an empty object, so rendering is
// byte-for-byte unchanged.
const styleVariables = useMarkdownStyles(() => props.styles);

const md = new MarkdownIt({ breaks: true })
  .use(MarkdownItAbbr)
  .use(MarkdownItFootnote)
  .use(MarkdownItSub)
  .use(MarkdownItSup)
  .use(MarkdownItAnchor)
  .use(MarkdownItTaskLists, { enabled: true, label: true })
  .use(MarkDownItAttribution)
  .use(MarkDownItSpoiler)
;
</script>

<template>
  <div class="window-container-markdown-renderer" :style="styleVariables">
    <div v-html="md.render(source)" />
  </div>
</template>

<style scoped lang="scss">

</style>
