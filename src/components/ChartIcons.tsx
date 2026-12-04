import React from 'react';
import { ChartType } from '../types/chart';
import { DrawingToolId } from '../types/drawings';

interface IconProps {
  tool: DrawingToolId;
  size?: number;
}

/**
 * 좌측 드로잉 툴바 및 서브메뉴용 커스텀 SVG 아이콘 세트
 */
export const ChartToolIcon: React.FC<IconProps> = ({ tool, size = 18 }) => {
  const s = {
    width: size,
    height: size,
    flexShrink: 0,
    display: 'inline-block',
  } as const;

  const svgProps = {
    width: size,
    height: size,
    viewBox: '0 0 28 28',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    style: s,
  };

  switch (tool) {
    // ── CURSORS ─────────────────────────────────────────────
    case 'cursor_cross':
      return (
        <svg {...svgProps}>
          <path d="M14 4v6M14 18v6M4 14h6M18 14h6" />
        </svg>
      );
    case 'cursor_dot':
      return (
        <svg {...svgProps}>
          <circle cx="14" cy="14" r="2.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'cursor_arrow':
      return (
        <svg {...svgProps}>
          <path d="M9 6l10 8-4.5 1 2.2 5-2 .9-2.2-5L9 19V6z" />
        </svg>
      );
    case 'cursor_demo':
      return (
        <svg {...svgProps}>
          <circle cx="14" cy="14" r="9" />
          <path d="M11 10l8 4-5 1.5L12.5 20 11 10z" />
        </svg>
      );
    case 'cursor_magic':
      return (
        <svg {...svgProps}>
          <path d="M6 22L18 10" strokeWidth={1.8} />
          <path d="M19 5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="#f59e0b" stroke="#f59e0b" strokeWidth={0.8} />
        </svg>
      );
    case 'cursor_eraser':
      return (
        <svg {...svgProps}>
          <path d="M7 20l9-9 5 5-6 6H9l-2-2z" />
          <path d="M12 15l5 5M14 22h8" />
        </svg>
      );

    // ── LINES / CHANNELS / PITCHFORKS ──────────────────────
    case 'trendline':
      return (
        <svg {...svgProps}>
          <path d="M7.5 20.5L20.5 7.5" />
          <circle cx="6.5" cy="21.5" r="2" />
          <circle cx="21.5" cy="6.5" r="2" />
        </svg>
      );
    case 'ray':
      return (
        <svg {...svgProps}>
          <path d="M8.5 19.5L22 6" />
          <circle cx="7" cy="21" r="2" />
          <circle cx="15" cy="13" r="1.8" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'info_line':
      return (
        <svg {...svgProps}>
          <path d="M6.5 19.5L18.5 7.5" />
          <circle cx="5.5" cy="20.5" r="1.8" />
          <circle cx="19.5" cy="6.5" r="1.8" />
          <rect x="14" y="15" width="9" height="7" rx="1.5" />
        </svg>
      );
    case 'extended_line':
      return (
        <svg {...svgProps}>
          <path d="M4 24L24 4" />
          <circle cx="10.5" cy="17.5" r="2" fill="var(--mcv-bg)" />
          <circle cx="17.5" cy="10.5" r="2" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'trend_angle':
      return (
        <svg {...svgProps}>
          <path d="M6 21h17M6 21L20 8" />
          <circle cx="6" cy="21" r="1.8" fill="var(--mcv-bg)" />
          <circle cx="20" cy="8" r="1.8" fill="var(--mcv-bg)" />
          <path d="M14 21a8 8 0 0 0-2.5-5.6" />
        </svg>
      );
    case 'horizontal_line':
      return (
        <svg {...svgProps}>
          <path d="M4 14h8M16 14h8" />
          <circle cx="14" cy="14" r="2" />
        </svg>
      );
    case 'horizontal_ray':
      return (
        <svg {...svgProps}>
          <path d="M8 14h16" />
          <circle cx="6" cy="14" r="2" />
        </svg>
      );
    case 'vertical_line':
      return (
        <svg {...svgProps}>
          <path d="M14 4v8M14 16v8" />
          <circle cx="14" cy="14" r="2" />
        </svg>
      );
    case 'crossline':
      return (
        <svg {...svgProps}>
          <path d="M4 14h8M16 14h8M14 4v8M14 16v8" />
          <circle cx="14" cy="14" r="2" />
        </svg>
      );
    case 'parallel_channel':
      return (
        <svg {...svgProps}>
          <path d="M5 17L17 5M11 23L23 11" />
          <circle cx="11" cy="11" r="1.7" fill="var(--mcv-bg)" />
          <circle cx="17" cy="17" r="1.7" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'regression_trend':
      return (
        <svg {...svgProps}>
          <path d="M5 18l16-8v6L5 24v-6z" opacity="0.2" fill="currentColor" stroke="none" />
          <path d="M5 16l17-8M5 22l17-8" />
          <path d="M5 19l17-8" strokeDasharray="2 2" />
        </svg>
      );
    case 'flat_top_bottom':
      return (
        <svg {...svgProps}>
          <path d="M5 9h18M5 22l18-7" />
          <circle cx="9" cy="9" r="1.7" fill="var(--mcv-bg)" />
          <circle cx="19" cy="16.5" r="1.7" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'disjoint_channel':
      return (
        <svg {...svgProps}>
          <path d="M5 10l18-3M5 18l18 4" />
          <circle cx="8" cy="9.5" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="8" cy="18.6" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'pitchfork':
      return (
        <svg {...svgProps}>
          <path d="M6 22L22 6M8 10l10-4M18 20l4-10M8 10l10 10" />
          <circle cx="6" cy="22" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="8" cy="10" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="18" cy="20" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'schiff_pitchfork':
      return (
        <svg {...svgProps}>
          <path d="M6 22V14l14-8M8 11l10-5M15 21l7-10" />
          <circle cx="6" cy="22" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="15" cy="21" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'mod_schiff_pitchfork':
      return (
        <svg {...svgProps}>
          <path d="M6 22l4-8 12-8M7 12l12-6M16 21l6-10" />
          <circle cx="10" cy="14" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="16" cy="21" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );

    // ── FIBONACCI & GANN ────────────────────────────────────
    case 'fib_retracement':
      return (
        <svg {...svgProps}>
          <path d="M4 7h20M4 11.5h20M4 16.5h20M4 21h20" />
          <circle cx="9" cy="7" r="1.7" fill="var(--mcv-bg)" />
          <circle cx="19" cy="21" r="1.7" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_extension':
      return (
        <svg {...svgProps}>
          <path d="M5 19l6-10 5 6h8M11 9h13M11 22h13" />
          <circle cx="5" cy="19" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="11" cy="9" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_channel':
      return (
        <svg {...svgProps}>
          <path d="M4 15L15 4M7 20L20 7M12 23L24 11" />
          <circle cx="9" cy="10" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="15" cy="16" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_time_zone':
      return (
        <svg {...svgProps}>
          <path d="M6 5v18M10 5v18M15 5v18M22 5v18" />
          <circle cx="6" cy="18" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="10" cy="10" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_fan':
      return (
        <svg {...svgProps}>
          <path d="M5 22L22 6M5 22l18-8M5 22l18-2M5 22h18" />
          <circle cx="5" cy="22" r="1.8" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_trend_time':
      return (
        <svg {...svgProps}>
          <path d="M5 18l5-8 5 6M15 5v18M19 5v18M23 5v18" />
          <circle cx="5" cy="18" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="10" cy="10" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_circles':
      return (
        <svg {...svgProps}>
          <circle cx="14" cy="14" r="9" />
          <circle cx="14" cy="14" r="5.5" />
          <circle cx="14" cy="14" r="2" />
        </svg>
      );
    case 'fib_spiral':
      return (
        <svg {...svgProps}>
          <path d="M14 14a1.5 1.5 0 0 1 1.5 1.5A3 3 0 0 1 12.5 18 4.5 4.5 0 0 1 8 13.5 6.5 6.5 0 0 1 14.5 7 9 9 0 0 1 23 16" />
        </svg>
      );
    case 'fib_arcs':
      return (
        <svg {...svgProps}>
          <path d="M5 20a9 9 0 0 1 18 0M8.5 20a5.5 5.5 0 0 1 11 0" />
          <path d="M14 8v12" strokeDasharray="2 2" />
          <circle cx="14" cy="20" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fib_wedge':
      return (
        <svg {...svgProps}>
          <path d="M6 21L21 7M6 21h17M13 14.5a9.5 9.5 0 0 1 2.8 6.5M17 10.5a14.5 14.5 0 0 1 4.2 10.5" />
          <circle cx="6" cy="21" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'pitchfan':
      return (
        <svg {...svgProps}>
          <path d="M6 21L20 7M6 21L23 14M6 21L13 5" />
          <circle cx="6" cy="21" r="1.7" fill="var(--mcv-bg)" />
          <circle cx="16" cy="11" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'gann_box':
    case 'gann_square':
      return (
        <svg {...svgProps}>
          <rect x="5" y="5" width="18" height="18" />
          <path d="M11 5v18M17 5v18M5 11h18M5 17h18M5 5l18 18M23 5L5 23" />
        </svg>
      );
    case 'gann_square_fixed':
      return (
        <svg {...svgProps}>
          <rect x="6" y="6" width="16" height="16" />
          <path d="M14 6v16M6 14h16M6 6l16 16M22 6L6 22" />
          <circle cx="6" cy="22" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="22" cy="6" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'gann_fan':
      return (
        <svg {...svgProps}>
          <path d="M5 23V6M5 23h17M5 23L22 6M5 23l10-17M5 23l17-10" />
          <circle cx="5" cy="23" r="1.7" fill="var(--mcv-bg)" />
        </svg>
      );

    // ── PATTERNS / ELLIOTT / CYCLES ─────────────────────────
    case 'xabcd_pattern':
    case 'cypher_pattern':
      return (
        <svg {...svgProps}>
          <path d="M5 19L10 8l4 9 5-11 4 12" />
          <path d="M5 19l9-2 5-11" strokeDasharray="2 2" opacity="0.6" />
          <circle cx="5" cy="19" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="10" cy="8" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="14" cy="17" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="19" cy="6" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="23" cy="18" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'head_shoulders':
      return (
        <svg {...svgProps}>
          <path d="M4 20l4-6 3 4 3-11 3 11 3-4 4 6" />
          <path d="M6 18h16" strokeDasharray="2 2" />
          <circle cx="14" cy="7" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'abcd_pattern':
      return (
        <svg {...svgProps}>
          <path d="M5 19l5-10 7 9 5-10" />
          <circle cx="5" cy="19" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="10" cy="9" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="17" cy="18" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="22" cy="8" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'triangle_pattern':
      return (
        <svg {...svgProps}>
          <path d="M6 8l16 6-16 6V8z" />
          <path d="M6 20l6-9 4 6 6-3" />
        </svg>
      );
    case 'three_drives':
      return (
        <svg {...svgProps}>
          <path d="M4 20l4-6 3 3 4-7 3 3 5-7" />
        </svg>
      );
    case 'elliott_impulse':
    case 'elliott_correction':
    case 'elliott_triangle':
    case 'elliott_double':
    case 'elliott_triple':
      return (
        <svg {...svgProps}>
          <path d="M4 20l5-7 3 4 5-9 3 4 4-6" />
          <text x="5" y="9" fontSize="6" fill="currentColor" stroke="none" fontWeight="700">
            {tool === 'elliott_correction' ? 'A·C' : tool === 'elliott_double' ? 'W·Y' : '1·5'}
          </text>
        </svg>
      );
    case 'cyclic_lines':
      return (
        <svg {...svgProps}>
          <path d="M6 5v18M14 5v18M22 5v18" />
          <circle cx="6" cy="14" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="14" cy="14" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'time_cycles':
      return (
        <svg {...svgProps}>
          <path d="M4 20a5 5 0 0 1 10 0 5 5 0 0 1 10 0" />
          <circle cx="9" cy="20" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="19" cy="20" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'sine_line':
      return (
        <svg {...svgProps}>
          <path d="M4 14c2.5-8 5.5-8 8 0s5.5 8 8 0 2.5-5 4-5" />
        </svg>
      );

    // ── FORECASTING / VOLUME / MEASURERS ────────────────────
    case 'long_position':
      return (
        <svg {...svgProps}>
          <path d="M5 15h18" />
          <rect x="6" y="7" width="16" height="8" fill="#089981" fillOpacity="0.25" stroke="none" />
          <rect x="6" y="15" width="16" height="6" fill="#f23645" fillOpacity="0.25" stroke="none" />
          <text x="11" y="13" fontSize="7" fill="currentColor" stroke="none" fontWeight="700">L</text>
          <circle cx="5" cy="15" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="22" cy="7" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'short_position':
      return (
        <svg {...svgProps}>
          <path d="M5 13h18" />
          <rect x="6" y="7" width="16" height="6" fill="#f23645" fillOpacity="0.25" stroke="none" />
          <rect x="6" y="13" width="16" height="8" fill="#089981" fillOpacity="0.25" stroke="none" />
          <text x="11" y="19" fontSize="7" fill="currentColor" stroke="none" fontWeight="700">S</text>
          <circle cx="5" cy="13" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="22" cy="21" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'position_forecast':
      return (
        <svg {...svgProps}>
          <path d="M7 7v14M13 10v9M19 6v15" />
          <circle cx="7" cy="14" r="1.8" fill="var(--mcv-bg)" />
          <path d="M19 6l2.5 2.5M19 6l-2.5 2.5" />
        </svg>
      );
    case 'bars_pattern':
      return (
        <svg {...svgProps}>
          <path d="M6 10v8M10 8v12M14 11v7M18 7v11M22 9v9" />
          <path d="M4 14h20" strokeDasharray="2 2" opacity="0.5" />
        </svg>
      );
    case 'ghost_feed':
      return (
        <svg {...svgProps}>
          <path d="M5 20l4-4 3 2 5-6 3 2 4-7" />
          <circle cx="9" cy="16" r="1.3" />
          <circle cx="17" cy="12" r="1.3" />
          <circle cx="24" cy="7" r="1.3" />
        </svg>
      );
    case 'sector':
      return (
        <svg {...svgProps}>
          <path d="M7 21V7a14 14 0 0 1 14 14H7z" />
          <circle cx="7" cy="7" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="21" cy="21" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'anchored_vwap':
      return (
        <svg {...svgProps}>
          <path d="M8 6v16M14 9v10M20 7v12" opacity="0.45" />
          <path d="M5 19c4-1 8-6 18-8" strokeWidth={1.8} />
          <circle cx="8" cy="18" r="1.7" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'fixed_volume_profile':
      return (
        <svg {...svgProps}>
          <path d="M6 7h7v3H6zM6 12h11v3H6zM6 17h5v3H6z" fill="currentColor" fillOpacity="0.25" />
          <path d="M21 5v18" />
          <circle cx="21" cy="8" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="21" cy="20" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'anchored_volume_profile':
      return (
        <svg {...svgProps}>
          <path d="M9 7h8v3H9zM9 12h12v3H9zM9 17h6v3H9z" fill="currentColor" fillOpacity="0.25" />
          <path d="M6 5v18" />
          <circle cx="6" cy="14" r="1.7" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'price_range':
      return (
        <svg {...svgProps}>
          <path d="M6 7h16M6 21h16M14 7v14" />
          <path d="M11 10l3-3 3 3M11 18l3 3 3-3" />
        </svg>
      );
    case 'date_range':
      return (
        <svg {...svgProps}>
          <path d="M7 6v16M21 6v16M7 14h14" />
          <path d="M10 11l-3 3 3 3M18 11l3 3-3 3" />
        </svg>
      );
    case 'date_price_range':
      return (
        <svg {...svgProps}>
          <rect x="6" y="6" width="16" height="16" strokeDasharray="2 2" />
          <path d="M14 9v10M9 14h10" />
          <path d="M12 11l2-2 2 2M17 12l2 2-2 2" />
        </svg>
      );

    // ── BRUSHES / ARROWS / SHAPES ───────────────────────────
    case 'brush':
      return (
        <svg {...svgProps}>
          <path d="M18 5l5 5-9 9c-1.5 1.5-4 2-6 1 0-2 .5-4.5 2-6l8-9z" />
        </svg>
      );
    case 'highlighter':
      return (
        <svg {...svgProps}>
          <path d="M15 5l8 8-8 8H8l-3-3 10-13z" />
          <path d="M5 23h16" strokeWidth={2.4} opacity="0.5" />
        </svg>
      );
    case 'arrow_marker':
      return (
        <svg {...svgProps}>
          <path d="M7 21L20 8" strokeWidth={2.2} />
          <path d="M13 7l8 1-1 8-7-9z" fill="currentColor" />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...svgProps}>
          <path d="M7 21L21 7M14 7h7v7" />
          <circle cx="7" cy="21" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'arrow_up':
      return (
        <svg {...svgProps}>
          <path d="M14 6l6 7h-4v9h-4v-9H8l6-7z" fill="#089981" stroke="#089981" />
        </svg>
      );
    case 'arrow_down':
      return (
        <svg {...svgProps}>
          <path d="M14 22l6-7h-4V6h-4v9H8l6 7z" fill="#f23645" stroke="#f23645" />
        </svg>
      );
    case 'rectangle':
      return (
        <svg {...svgProps}>
          <rect x="6" y="8" width="16" height="12" />
          <circle cx="6" cy="8" r="1.6" fill="var(--mcv-bg)" />
          <circle cx="22" cy="20" r="1.6" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'rotated_rectangle':
      return (
        <svg {...svgProps}>
          <path d="M6 14l8-8 8 8-8 8-8-8z" />
          <circle cx="6" cy="14" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="14" cy="6" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'path':
      return (
        <svg {...svgProps}>
          <path d="M5 20l5-8 5 4 7-9" />
          <path d="M18 7h4v4" />
        </svg>
      );
    case 'circle':
      return (
        <svg {...svgProps}>
          <circle cx="14" cy="14" r="8" />
          <circle cx="14" cy="14" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'ellipse':
      return (
        <svg {...svgProps}>
          <ellipse cx="14" cy="14" rx="9.5" ry="6" />
          <circle cx="4.5" cy="14" r="1.4" fill="var(--mcv-bg)" />
          <circle cx="23.5" cy="14" r="1.4" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'polyline':
      return (
        <svg {...svgProps}>
          <path d="M5 18l5-9 6 6 6-9" />
          <circle cx="5" cy="18" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="10" cy="9" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="16" cy="15" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="22" cy="6" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'triangle':
      return (
        <svg {...svgProps}>
          <path d="M14 6L5 21h18L14 6z" />
          <circle cx="14" cy="6" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'arc':
      return (
        <svg {...svgProps}>
          <path d="M5 20A12 12 0 0 1 23 20" />
          <circle cx="5" cy="20" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="14" cy="11" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="23" cy="20" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'curve':
      return (
        <svg {...svgProps}>
          <path d="M5 20Q14 4 23 20" />
          <circle cx="5" cy="20" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="23" cy="20" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'double_curve':
      return (
        <svg {...svgProps}>
          <path d="M5 19C9 6 19 22 23 9" />
          <circle cx="5" cy="19" r="1.5" fill="var(--mcv-bg)" />
          <circle cx="23" cy="9" r="1.5" fill="var(--mcv-bg)" />
        </svg>
      );

    // ── ANNOTATIONS / CONTENT ───────────────────────────────
    case 'text':
      return (
        <svg {...svgProps}>
          <path d="M7 8V6h14v2M14 6v16M11 22h6" strokeWidth={1.6} />
        </svg>
      );
    case 'note':
      return (
        <svg {...svgProps}>
          <rect x="6" y="5" width="16" height="13" rx="2" />
          <path d="M10 9h8M14 9v6M14 18v5" />
          <circle cx="14" cy="23" r="1.4" fill="var(--mcv-bg)" />
        </svg>
      );
    case 'price_note':
      return (
        <svg {...svgProps}>
          <rect x="6" y="5" width="16" height="13" rx="2" />
          <text x="11" y="15" fontSize="9" fill="currentColor" stroke="none" fontWeight="700">$</text>
          <path d="M14 18v4" />
        </svg>
      );
    case 'pin':
      return (
        <svg {...svgProps}>
          <path d="M14 23s6-6 6-11a6 6 0 1 0-12 0c0 5 6 11 6 11z" />
          <circle cx="14" cy="12" r="2" />
        </svg>
      );
    case 'table':
      return (
        <svg {...svgProps}>
          <rect x="5" y="6" width="18" height="16" rx="1.5" />
          <path d="M5 11h18M5 16h18M11 6v16M17 6v16" />
        </svg>
      );
    case 'callout':
      return (
        <svg {...svgProps}>
          <path d="M6 6h16v12H12l-5 4v-4H6V6z" />
        </svg>
      );
    case 'comment':
      return (
        <svg {...svgProps}>
          <path d="M6 12a7 6 0 1 1 3 5.2L6 20v-4a6 6 0 0 1 0-4z" />
        </svg>
      );
    case 'price_label':
      return (
        <svg {...svgProps}>
          <path d="M7 9h10l5 4-5 4H7V9z" />
          <path d="M7 17l-2 4" />
        </svg>
      );
    case 'signpost':
      return (
        <svg {...svgProps}>
          <circle cx="14" cy="11" r="6" />
          <path d="M14 17v6M14 8l1 2.2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z" />
        </svg>
      );
    case 'flag_mark':
      return (
        <svg {...svgProps}>
          <path d="M8 23V6h12l-3 4.5 3 4.5H8" />
        </svg>
      );
    case 'content_image':
      return (
        <svg {...svgProps}>
          <rect x="5" y="6" width="18" height="16" rx="2" />
          <circle cx="10.5" cy="11" r="1.5" />
          <path d="M6 19l5-5 3 3 4-4 4 6" />
        </svg>
      );
    case 'content_post':
      return (
        <svg {...svgProps}>
          <path d="M6 6l16 16M22 6L6 22" strokeWidth={1.8} />
        </svg>
      );
    case 'content_idea':
      return (
        <svg {...svgProps}>
          <path d="M10 18h8M11 21h6M9.5 14.5a5.5 5.5 0 1 1 9 0c-.8.9-1.5 2-1.5 3.5h-6c0-1.5-.7-2.6-1.5-3.5z" />
        </svg>
      );

    // ── STICKER / MEASURE / ZOOM ────────────────────────────
    case 'sticker_icon':
      return (
        <svg {...svgProps}>
          <circle cx="14" cy="14" r="9" />
          <circle cx="11" cy="12" r="1" fill="currentColor" />
          <circle cx="17" cy="12" r="1" fill="currentColor" />
          <path d="M10.5 16.5c1 1.5 6 1.5 7 0" />
        </svg>
      );
    case 'measure_ruler':
      return (
        <svg {...svgProps}>
          <path d="M5 19L19 5l4 4L9 23 5 19z" />
          <path d="M10 14l2 2M13 11l2 2M16 8l2 2" />
        </svg>
      );
    case 'zoom_in':
      return (
        <svg {...svgProps}>
          <circle cx="12.5" cy="12.5" r="6.5" />
          <path d="M17.5 17.5L23 23M12.5 9.5v6M9.5 12.5h6" />
        </svg>
      );
  }
};

/**
 * 차트 유형(Bars, Candles, Hollow candles 등) 드롭다운 및 툴바 버튼용 SVG 아이콘
 */
export const ChartTypeIcon: React.FC<{ type: ChartType; size?: number }> = ({
  type,
  size = 18,
}) => {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    style: { flexShrink: 0, display: 'inline-block' as const },
  };

  switch (type) {
    case 'bars':
      return (
        <svg {...props}>
          <path d="M8 5v14M5 10h3M8 14h3" />
          <path d="M16 4v15M13 13h3M16 8h3" />
        </svg>
      );
    case 'candles':
      return (
        <svg {...props}>
          <path d="M8 4v3M8 15v5M16 3v4M16 17v4" />
          <rect x="6" y="7" width="4" height="8" rx="0.6" />
          <rect x="14" y="7" width="4" height="10" rx="0.6" fill="currentColor" fillOpacity="0.25" />
        </svg>
      );
    case 'hollow_candles':
      return (
        <svg {...props}>
          <path d="M8 4v3M8 15v5M16 4v3M16 16v4" />
          <rect x="6" y="7" width="4" height="8" rx="0.6" />
          <rect x="14" y="7" width="4" height="9" rx="0.6" strokeDasharray="1.6 1.2" />
        </svg>
      );
    case 'line':
      return (
        <svg {...props}>
          <path d="M3 16l5-6 4 3 5-6 4 3" />
        </svg>
      );
    case 'line_markers':
      return (
        <svg {...props}>
          <path d="M3 16l5-6 4 3 5-6 4 3" />
          <circle cx="8" cy="10" r="1.5" fill="var(--mcv-bg, #fff)" />
          <circle cx="12" cy="13" r="1.5" fill="var(--mcv-bg, #fff)" />
          <circle cx="17" cy="7" r="1.5" fill="var(--mcv-bg, #fff)" />
        </svg>
      );
    case 'step_line':
      return (
        <svg {...props}>
          <path d="M3 16h4v-5h5v-4h5v7h4" />
        </svg>
      );
    case 'area':
      return (
        <svg {...props}>
          <path
            d="M3 16l5-6 4 3 5-6 4 3v8H3z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="none"
          />
          <path d="M3 16l5-6 4 3 5-6 4 3" />
        </svg>
      );
    case 'baseline':
      return (
        <svg {...props}>
          <path d="M3 12h18" strokeDasharray="2 2" opacity={0.6} />
          <path d="M3 15l3-6 4 6 4-8 4 8 3-4" />
        </svg>
      );
    case 'columns':
      return (
        <svg {...props}>
          <rect x="4" y="12" width="3" height="8" rx="0.5" />
          <rect x="10.5" y="6" width="3" height="14" rx="0.5" />
          <rect x="17" y="10" width="3" height="10" rx="0.5" />
        </svg>
      );
    case 'heikin_ashi':
      return (
        <svg {...props}>
          <path d="M8 5v3M16 4v3M16 15v5" />
          <rect x="6" y="8" width="4" height="9" rx="0.6" />
          <rect x="14" y="7" width="4" height="8" rx="0.6" />
        </svg>
      );
  }
};
