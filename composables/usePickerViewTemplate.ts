import type { BuildPickerOptions, PickerViewTemplate } from '~/models/types';

const notImplementedTemplate = () => {
  throw new Error('Not implemented');
};

const imageTemplate = (
  builder: google.picker.PickerBuilder,
  options: Required<BuildPickerOptions>,
) => {
  const view = new google.picker.DocsView(google.picker.ViewId.DOCS_IMAGES)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(false);
  view.setParent(options.parentId);
  return builder.addView(view);
};

const allTemplate = (
  builder: google.picker.PickerBuilder,
  options: Required<BuildPickerOptions>,
) => {
  const view = new google.picker.DocsView(google.picker.ViewId.DOCS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(true);
  view.setParent(options.parentId);
  return builder.addView(view);
};

const TemplateMap: Record<
  PickerViewTemplate,
  (
    builder: google.picker.PickerBuilder,
    options: Required<BuildPickerOptions>
  ) => google.picker.PickerBuilder
> = {
  all: allTemplate,
  images: imageTemplate,
  media: notImplementedTemplate,
};

export const usePickerViewTemplate = (builder: google.picker.PickerBuilder, options: Required<BuildPickerOptions>) => {
  return TemplateMap[options.template](builder, options);
};
