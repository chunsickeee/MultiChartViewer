export type CursorMode =
  | 'cross'
  | 'dot'
  | 'arrow'
  | 'demonstration'
  | 'magic'
  | 'eraser';

export type DrawingCategoryId =
  | 'cursors'
  | 'lines'
  | 'fib_gann'
  | 'patterns'
  | 'forecasting'
  | 'shapes'
  | 'annotations'
  | 'icons'
  | 'measure'
  | 'zoom';

export type DrawingToolId =
  // Cursors
  | 'cursor_cross'
  | 'cursor_dot'
  | 'cursor_arrow'
  | 'cursor_demo'
  | 'cursor_magic'
  | 'cursor_eraser'
  // Lines / Channels / Pitchforks
  | 'trendline'
  | 'ray'
  | 'info_line'
  | 'extended_line'
  | 'trend_angle'
  | 'horizontal_line'
  | 'horizontal_ray'
  | 'vertical_line'
  | 'crossline'
  | 'parallel_channel'
  | 'regression_trend'
  | 'flat_top_bottom'
  | 'disjoint_channel'
  | 'pitchfork'
  | 'schiff_pitchfork'
  | 'mod_schiff_pitchfork'
  // Fibonacci & Gann
  | 'fib_retracement'
  | 'fib_extension'
  | 'fib_channel'
  | 'fib_time_zone'
  | 'fib_fan'
  | 'fib_trend_time'
  | 'fib_circles'
  | 'fib_spiral'
  | 'fib_arcs'
  | 'fib_wedge'
  | 'pitchfan'
  | 'gann_box'
  | 'gann_square_fixed'
  | 'gann_square'
  | 'gann_fan'
  // Patterns / Elliott / Cycles
  | 'xabcd_pattern'
  | 'cypher_pattern'
  | 'head_shoulders'
  | 'abcd_pattern'
  | 'triangle_pattern'
  | 'three_drives'
  | 'elliott_impulse'
  | 'elliott_correction'
  | 'elliott_triangle'
  | 'elliott_double'
  | 'elliott_triple'
  | 'cyclic_lines'
  | 'time_cycles'
  | 'sine_line'
  // Forecasting / Volume-based / Measurers
  | 'long_position'
  | 'short_position'
  | 'position_forecast'
  | 'bars_pattern'
  | 'ghost_feed'
  | 'sector'
  | 'anchored_vwap'
  | 'fixed_volume_profile'
  | 'anchored_volume_profile'
  | 'price_range'
  | 'date_range'
  | 'date_price_range'
  // Brushes / Arrows / Shapes
  | 'brush'
  | 'highlighter'
  | 'arrow_marker'
  | 'arrow'
  | 'arrow_up'
  | 'arrow_down'
  | 'rectangle'
  | 'rotated_rectangle'
  | 'path'
  | 'circle'
  | 'ellipse'
  | 'polyline'
  | 'triangle'
  | 'arc'
  | 'curve'
  | 'double_curve'
  // Text & Annotations & Content
  | 'text'
  | 'note'
  | 'price_note'
  | 'pin'
  | 'table'
  | 'callout'
  | 'comment'
  | 'price_label'
  | 'signpost'
  | 'flag_mark'
  | 'content_image'
  | 'content_post'
  | 'content_idea'
  // Icons / Stickers
  | 'sticker_icon'
  // Standalone bottom tools
  | 'measure_ruler'
  | 'zoom_in';

export interface DrawingAnchor {
  /** Logical bar index from lightweight-charts (works even in future empty space) */
  logical: number;
  /** Price coordinate */
  price: number;
}

export interface DrawingObject {
  id: string;
  tool: DrawingToolId;
  anchors: DrawingAnchor[];
  color: string;
  lineWidth: number;
  text?: string;
  /** Optional TP/SL price overrides & bar width for Long/Short position tools */
  tpPrice?: number;
  slPrice?: number;
  endLogicalOffset?: number;
  /** Optional sticker emoji */
  emoji?: string;
  locked?: boolean;
}

export interface ToolbarControlState {
  activeTool: DrawingToolId;
  cursorMode: CursorMode;
  longPressTooltip: boolean;
  magnet: boolean;
  stayInDrawingMode: boolean;
  lockAll: boolean;
  hideAll: boolean;
}
