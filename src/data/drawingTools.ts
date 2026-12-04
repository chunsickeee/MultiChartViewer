import { DrawingCategoryId, DrawingToolId } from '../types/drawings';

export interface ToolMenuItem {
  id: DrawingToolId;
  label: string;
  shortcut?: string;
  section: string;
  /** Number of clicks/anchors needed. 'freehand' = drag stroke, 'polyline' = multi-click until double-click/Enter */
  points: number | 'freehand' | 'polyline';
}

export interface ToolCategoryGroup {
  categoryId: DrawingCategoryId;
  label: string;
  defaultTool: DrawingToolId;
  items: ToolMenuItem[];
}

export const TOOL_CATEGORIES: ToolCategoryGroup[] = [
  {
    categoryId: 'cursors',
    label: 'Cursors',
    defaultTool: 'cursor_cross',
    items: [
      { id: 'cursor_cross', label: 'Cross', section: 'CURSORS', points: 0 },
      { id: 'cursor_dot', label: 'Dot', section: 'CURSORS', points: 0 },
      { id: 'cursor_arrow', label: 'Arrow', section: 'CURSORS', points: 0 },
      { id: 'cursor_demo', label: 'Demonstration', section: 'CURSORS', points: 0 },
      { id: 'cursor_magic', label: 'Magic', section: 'CURSORS', points: 0 },
      { id: 'cursor_eraser', label: 'Eraser', section: 'ACTIONS', points: 0 },
    ],
  },
  {
    categoryId: 'lines',
    label: 'Trend Line Tools',
    defaultTool: 'trendline',
    items: [
      { id: 'trendline', label: 'Trendline', shortcut: 'Alt + T', section: 'LINES', points: 2 },
      { id: 'ray', label: 'Ray', section: 'LINES', points: 2 },
      { id: 'info_line', label: 'Info line', section: 'LINES', points: 2 },
      { id: 'extended_line', label: 'Extended line', section: 'LINES', points: 2 },
      { id: 'trend_angle', label: 'Trend angle', section: 'LINES', points: 2 },
      { id: 'horizontal_line', label: 'Horizontal line', shortcut: 'Alt + H', section: 'LINES', points: 1 },
      { id: 'horizontal_ray', label: 'Horizontal ray', shortcut: 'Alt + J', section: 'LINES', points: 1 },
      { id: 'vertical_line', label: 'Vertical line', shortcut: 'Alt + V', section: 'LINES', points: 1 },
      { id: 'crossline', label: 'Crossline', shortcut: 'Alt + C', section: 'LINES', points: 1 },
      { id: 'parallel_channel', label: 'Parallel channel', section: 'CHANNELS', points: 3 },
      { id: 'regression_trend', label: 'Regression trend', section: 'CHANNELS', points: 2 },
      { id: 'flat_top_bottom', label: 'Flat top/bottom', section: 'CHANNELS', points: 3 },
      { id: 'disjoint_channel', label: 'Disjoint channel', section: 'CHANNELS', points: 3 },
      { id: 'pitchfork', label: 'Pitchfork', section: 'PITCHFORKS', points: 3 },
      { id: 'schiff_pitchfork', label: 'Schiff pitchfork', section: 'PITCHFORKS', points: 3 },
      { id: 'mod_schiff_pitchfork', label: 'Modified Schiff pitchfork', section: 'PITCHFORKS', points: 3 },
    ],
  },
  {
    categoryId: 'fib_gann',
    label: 'Gann and Fibonacci Tools',
    defaultTool: 'fib_retracement',
    items: [
      { id: 'fib_retracement', label: 'Fib retracement', shortcut: 'Alt + F', section: 'FIBONACCI', points: 2 },
      { id: 'fib_extension', label: 'Trend-based fib extension', section: 'FIBONACCI', points: 3 },
      { id: 'fib_channel', label: 'Fib channel', section: 'FIBONACCI', points: 3 },
      { id: 'fib_time_zone', label: 'Fib time zone', section: 'FIBONACCI', points: 2 },
      { id: 'fib_fan', label: 'Fib speed resistance fan', section: 'FIBONACCI', points: 2 },
      { id: 'fib_trend_time', label: 'Trend-based fib time', section: 'FIBONACCI', points: 3 },
      { id: 'fib_circles', label: 'Fib circles', section: 'FIBONACCI', points: 2 },
      { id: 'fib_spiral', label: 'Fib spiral', section: 'FIBONACCI', points: 2 },
      { id: 'fib_arcs', label: 'Fib speed resistance arcs', section: 'FIBONACCI', points: 2 },
      { id: 'fib_wedge', label: 'Fib wedge', section: 'FIBONACCI', points: 3 },
      { id: 'pitchfan', label: 'Pitchfan', section: 'FIBONACCI', points: 3 },
      { id: 'gann_box', label: 'Gann box', section: 'GANN', points: 2 },
      { id: 'gann_square_fixed', label: 'Gann square fixed', section: 'GANN', points: 2 },
      { id: 'gann_square', label: 'Gann square', section: 'GANN', points: 2 },
      { id: 'gann_fan', label: 'Gann fan', section: 'GANN', points: 2 },
    ],
  },
  {
    categoryId: 'patterns',
    label: 'Patterns',
    defaultTool: 'xabcd_pattern',
    items: [
      { id: 'xabcd_pattern', label: 'XABCD pattern', section: 'CHART PATTERNS', points: 5 },
      { id: 'cypher_pattern', label: 'Cypher pattern', section: 'CHART PATTERNS', points: 5 },
      { id: 'head_shoulders', label: 'Head and shoulders', section: 'CHART PATTERNS', points: 7 },
      { id: 'abcd_pattern', label: 'ABCD pattern', section: 'CHART PATTERNS', points: 4 },
      { id: 'triangle_pattern', label: 'Triangle pattern', section: 'CHART PATTERNS', points: 4 },
      { id: 'three_drives', label: 'Three drives pattern', section: 'CHART PATTERNS', points: 7 },
      { id: 'elliott_impulse', label: 'Elliott impulse wave (1·2·3·4·5)', section: 'ELLIOTT WAVES', points: 6 },
      { id: 'elliott_correction', label: 'Elliott correction wave (A·B·C)', section: 'ELLIOTT WAVES', points: 4 },
      { id: 'elliott_triangle', label: 'Elliott triangle wave (A·B·C·D·E)', section: 'ELLIOTT WAVES', points: 6 },
      { id: 'elliott_double', label: 'Elliott double combo wave (W·X·Y)', section: 'ELLIOTT WAVES', points: 4 },
      { id: 'elliott_triple', label: 'Elliott triple combo wave (W·X·Y·X·Z)', section: 'ELLIOTT WAVES', points: 6 },
      { id: 'cyclic_lines', label: 'Cyclic lines', section: 'CYCLES', points: 2 },
      { id: 'time_cycles', label: 'Time cycles', section: 'CYCLES', points: 2 },
      { id: 'sine_line', label: 'Sine line', section: 'CYCLES', points: 2 },
    ],
  },
  {
    categoryId: 'forecasting',
    label: 'Prediction and Measurement Tools',
    defaultTool: 'long_position',
    items: [
      { id: 'long_position', label: 'Long position', section: 'FORECASTING', points: 1 },
      { id: 'short_position', label: 'Short position', section: 'FORECASTING', points: 1 },
      { id: 'position_forecast', label: 'Position forecast', section: 'FORECASTING', points: 2 },
      { id: 'bars_pattern', label: 'Bars pattern', section: 'FORECASTING', points: 3 },
      { id: 'ghost_feed', label: 'Ghost feed', section: 'FORECASTING', points: 2 },
      { id: 'sector', label: 'Sector', section: 'FORECASTING', points: 3 },
      { id: 'anchored_vwap', label: 'Anchored VWAP', section: 'VOLUME-BASED', points: 1 },
      { id: 'fixed_volume_profile', label: 'Fixed range volume profile', section: 'VOLUME-BASED', points: 2 },
      { id: 'anchored_volume_profile', label: 'Anchored volume profile', section: 'VOLUME-BASED', points: 1 },
      { id: 'price_range', label: 'Price range', section: 'MEASURERS', points: 2 },
      { id: 'date_range', label: 'Date range', section: 'MEASURERS', points: 2 },
      { id: 'date_price_range', label: 'Date and price range', section: 'MEASURERS', points: 2 },
    ],
  },
  {
    categoryId: 'shapes',
    label: 'Geometric Shapes',
    defaultTool: 'brush',
    items: [
      { id: 'brush', label: 'Brush', section: 'BRUSHES', points: 'freehand' },
      { id: 'highlighter', label: 'Highlighter', section: 'BRUSHES', points: 'freehand' },
      { id: 'arrow_marker', label: 'Arrow marker', section: 'ARROWS', points: 2 },
      { id: 'arrow', label: 'Arrow', section: 'ARROWS', points: 2 },
      { id: 'arrow_up', label: 'Arrow mark up', section: 'ARROWS', points: 1 },
      { id: 'arrow_down', label: 'Arrow mark down', section: 'ARROWS', points: 1 },
      { id: 'rectangle', label: 'Rectangle', shortcut: 'Alt + Shift + R', section: 'SHAPES', points: 2 },
      { id: 'rotated_rectangle', label: 'Rotated rectangle', section: 'SHAPES', points: 3 },
      { id: 'path', label: 'Path', section: 'SHAPES', points: 'polyline' },
      { id: 'circle', label: 'Circle', section: 'SHAPES', points: 2 },
      { id: 'ellipse', label: 'Ellipse', section: 'SHAPES', points: 3 },
      { id: 'polyline', label: 'Polyline', section: 'SHAPES', points: 'polyline' },
      { id: 'triangle', label: 'Triangle', section: 'SHAPES', points: 3 },
      { id: 'arc', label: 'Arc', section: 'SHAPES', points: 3 },
      { id: 'curve', label: 'Curve', section: 'SHAPES', points: 3 },
      { id: 'double_curve', label: 'Double curve', section: 'SHAPES', points: 4 },
    ],
  },
  {
    categoryId: 'annotations',
    label: 'Annotation Tools',
    defaultTool: 'text',
    items: [
      { id: 'text', label: 'Text', section: 'TEXT AND NOTES', points: 1 },
      { id: 'note', label: 'Note', section: 'TEXT AND NOTES', points: 1 },
      { id: 'price_note', label: 'Price note', section: 'TEXT AND NOTES', points: 2 },
      { id: 'pin', label: 'Pin', section: 'TEXT AND NOTES', points: 1 },
      { id: 'table', label: 'Table', section: 'TEXT AND NOTES', points: 1 },
      { id: 'callout', label: 'Callout', section: 'TEXT AND NOTES', points: 2 },
      { id: 'comment', label: 'Comment', section: 'TEXT AND NOTES', points: 1 },
      { id: 'price_label', label: 'Price label', section: 'TEXT AND NOTES', points: 1 },
      { id: 'signpost', label: 'Signpost', section: 'TEXT AND NOTES', points: 1 },
      { id: 'flag_mark', label: 'Flag mark', section: 'TEXT AND NOTES', points: 1 },
      { id: 'content_image', label: 'Image', section: 'CONTENT', points: 1 },
      { id: 'content_post', label: 'Post', section: 'CONTENT', points: 1 },
      { id: 'content_idea', label: 'Idea', section: 'CONTENT', points: 1 },
    ],
  },
];

export const STICKER_EMOJIS = [
  '🚀', '🔥', '💎', '📈', '📉', '✅', '⚠️', '🎯',
  '💰', '🐂', '🐻', '👀', '⭐', '⚡', '🛑', '👍',
];

export function findToolMeta(toolId: DrawingToolId): ToolMenuItem | undefined {
  if (toolId === 'measure_ruler') {
    return { id: 'measure_ruler', label: 'Measure', section: 'MEASURERS', points: 2 };
  }
  if (toolId === 'zoom_in') {
    return { id: 'zoom_in', label: 'Zoom In', section: 'ZOOM', points: 2 };
  }
  if (toolId === 'sticker_icon') {
    return { id: 'sticker_icon', label: 'Icons', section: 'ICONS', points: 1 };
  }
  for (const cat of TOOL_CATEGORIES) {
    const found = cat.items.find((i) => i.id === toolId);
    if (found) return found;
  }
  return undefined;
}
