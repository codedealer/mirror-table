import type Konva from 'konva';
import type { ElementContainerConfig, KonvaComponent } from '~/models/types';
import type { WithIdPlaceholders } from '~/utils/replaceIdPlaceholder';

export const CANVAS_ZOOM_MIN = 0.5;
export const CANVAS_ZOOM_MAX = 2;
export const CANVAS_ZOOM_STEP = 0.1;

export const useCanvasStageStore = defineStore('canvas-stage', () => {
  const _stageNode = ref<KonvaComponent<Konva.Node> | null>(null);
  const stage = computed(() => _stageNode.value?.getStage());
  const _stage = ref<Partial<Konva.StageConfig>>({
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    width: 0,
    height: 0,
    draggable: false,
  });

  const _imageTransformerNode = ref<
    KonvaComponent<Konva.Transformer> | null
  >(null);
  const imageTransformer = computed(() => _imageTransformerNode.value?.getNode());

  const _selectionRectNode = ref<
    KonvaComponent<Konva.Rect> | null
  >(null);
  const selectionRect = computed(() => _selectionRectNode.value?.getNode());

  const _offset = ref({ x: 0, y: 0 });
  const _scroll = ref({ x: 0, y: 0 });

  const fieldWidth = ref(3000);
  const fieldHeight = ref(3000);
  const fieldPadding = ref(500);
  const zoom = ref(1);

  const stageConfig = computed(() => {
    return {
      ..._stage.value,
      x: _offset.value.x - _scroll.value.x,
      y: _offset.value.y - _scroll.value.y,
      scaleX: zoom.value,
      scaleY: zoom.value,
    };
  });

  const applyConfig = (config: Partial<Konva.StageConfig>) => {
    const { scaleX: _scaleX, scaleY: _scaleY, ...logicalConfig } = config;
    Object.assign(_stage.value, logicalConfig);
  };

  const setZoom = (value: number) => {
    const normalizedValue = Number.isFinite(value) ? value : 1;
    const nextZoom = Math.min(CANVAS_ZOOM_MAX, Math.max(CANVAS_ZOOM_MIN, normalizedValue));

    zoom.value = nextZoom;
  };

  const zoomIn = () => setZoom(zoom.value + CANVAS_ZOOM_STEP);
  const zoomOut = () => setZoom(zoom.value - CANVAS_ZOOM_STEP);
  const resetZoom = () => setZoom(1);

  const fitToStage = <T extends ElementContainerConfig>(
    container: WithIdPlaceholders<T> | T,
    options: { labelPadding?: number } = {},
  ): T => {
    if (
      !stageConfig.value
      || !stageConfig.value.width
      || !stageConfig.value.height
      || typeof container.width !== 'number'
      || container.width <= 0
      || typeof container.height !== 'number'
      || container.height <= 0
    ) {
      return container as T;
    }

    const labelPadding = options.labelPadding ?? 100;

    const realStageWidth = stageConfig.value.width - fieldPadding.value * 2;
    const realStageHeight = stageConfig.value.height - fieldPadding.value * 2;

    if (realStageWidth <= 0 || realStageHeight <= 0) {
      return container as T;
    }

    const stageCenter = {
      x: -stageConfig.value.x + fieldPadding.value + realStageWidth / 2,
      y: -stageConfig.value.y + fieldPadding.value + realStageHeight / 2,
    };

    // Get the existing scale (from stored asset transforms)
    const existingScaleX = typeof container.scaleX === 'number' ? container.scaleX : 1;
    const existingScaleY = typeof container.scaleY === 'number' ? container.scaleY : 1;
    const containerWidth = typeof container.width === 'number' ? container.width : 0;
    const containerHeight = typeof container.height === 'number' ? container.height : 0;

    // Calculate the visual size with existing scale
    const visualWidth = containerWidth * existingScaleX;
    const visualHeight = containerHeight * existingScaleY;

    // Calculate fit scale based on visual size
    // scale it down if it's too big
    const fitScale = Math.min(
      realStageWidth / visualWidth,
      realStageHeight / (visualHeight + labelPadding * existingScaleY),
      1,
    );

    // Combine existing scale with fit scale
    const finalScaleX = existingScaleX * fitScale;
    const finalScaleY = existingScaleY * fitScale;

    // Calculate position based on final visual size
    const finalVisualWidth = containerWidth * finalScaleX;
    const finalVisualHeight = containerHeight * finalScaleY;

    const scaledContainer = {
      ...container,
      scaleX: finalScaleX,
      scaleY: finalScaleY,
      x: stageCenter.x - finalVisualWidth / 2,
      y: stageCenter.y - (finalVisualHeight + labelPadding * finalScaleY) / 2,
    } as T;

    return scaledContainer;
  };

  /**
   * Convert browser coordinates (from drop event) to stage coordinates,
   * accounting for scroll offset, stage transform, and scale.
   * Clamps the position to keep the full asset within canvas bounds.
   *
   * @param clientX Browser x coordinate
   * @param clientY Browser y coordinate
   * @param assetWidth Asset width (unscaled)
   * @param assetHeight Asset height (unscaled)
   * @param assetScaleX Asset scale X (default 1)
   * @param assetScaleY Asset scale Y (default 1)
   * @returns Stage coordinates (x, y) or null if stage not available
   */
  const browserCoordsToStageCoords = (
    clientX: number,
    clientY: number,
    assetWidth: number,
    assetHeight: number,
    assetScaleX: number = 1,
    assetScaleY: number = 1,
  ): { x: number; y: number } | null => {
    if (!stage.value) {
      return null;
    }

    // Sync Konva pointer state with the browser drop event coordinates.
    stage.value.setPointersPositions({ clientX, clientY });

    // Use getRelativePointerPosition which accounts for stage transform
    const relativePos = stage.value.getRelativePointerPosition();
    if (!relativePos) {
      return null;
    }

    // Calculate visual dimensions with scale
    const visualWidth = assetWidth * assetScaleX;
    const visualHeight = assetHeight * assetScaleY;

    // Calculate field bounds (stage has field padding)
    const minX = 0;
    const minY = 0;
    const maxX = fieldWidth.value;
    const maxY = fieldHeight.value;

    // Clamp position so asset stays fully within bounds
    // Position is the center of the asset, so we need to account for half the visual size
    let x = relativePos.x;
    let y = relativePos.y;

    // Clamp to keep full asset in bounds
    x = Math.max(minX + visualWidth / 2, Math.min(maxX - visualWidth / 2, x));
    y = Math.max(minY + visualHeight / 2, Math.min(maxY - visualHeight / 2, y));

    return { x, y };
  };

  return {
    _stageNode,
    _stage,
    _imageTransformerNode,
    _selectionRectNode,
    _offset,
    _scroll,
    stage,
    imageTransformer,
    selectionRect,
    fieldWidth,
    fieldHeight,
    fieldPadding,
    zoom,
    stageConfig,
    applyConfig,
    setZoom,
    zoomIn,
    zoomOut,
    resetZoom,
    fitToStage,
    browserCoordsToStageCoords,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useCanvasStageStore, import.meta.hot));
}
