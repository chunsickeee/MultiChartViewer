import React, { useEffect, useRef, useState } from 'react';
import {
  Magnet,
  PenTool,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Trash2,
  ChevronRight,
} from 'lucide-react';
import { STICKER_EMOJIS, TOOL_CATEGORIES } from '../data/drawingTools';
import {
  DrawingCategoryId,
  DrawingToolId,
  ToolbarControlState,
} from '../types/drawings';
import { ChartToolIcon } from './ChartIcons';

interface LeftDrawingToolbarProps {
  state: ToolbarControlState;
  selectedSticker: string;
  onSelectTool: (tool: DrawingToolId) => void;
  onSelectSticker: (emoji: string) => void;
  onToggleLongPressTooltip: () => void;
  onToggleMagnet: () => void;
  onToggleStayInDrawingMode: () => void;
  onToggleLockAll: () => void;
  onToggleHideAll: () => void;
  onClearAllDrawings: () => void;
}

export const LeftDrawingToolbar: React.FC<LeftDrawingToolbarProps> = ({
  state,
  selectedSticker,
  onSelectTool,
  onSelectSticker,
  onToggleLongPressTooltip,
  onToggleMagnet,
  onToggleStayInDrawingMode,
  onToggleLockAll,
  onToggleHideAll,
  onClearAllDrawings,
}) => {
  const [openMenu, setOpenMenu] = useState<{
    categoryId: DrawingCategoryId;
    top: number;
    left: number;
  } | null>(null);

  // 각 카테고리별 마지막 선택 도구 기억
  const [lastToolPerCategory, setLastToolPerCategory] = useState<
    Record<string, DrawingToolId>
  >({
    cursors: 'cursor_cross',
    lines: 'trendline',
    fib_gann: 'fib_retracement',
    patterns: 'xabcd_pattern',
    forecasting: 'long_position',
    shapes: 'brush',
    annotations: 'text',
  });

  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('.mcv-flyout-menu') || target.closest('.mcv-tool-slot')) return;
      setOpenMenu(null);
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [openMenu]);

  const toggleFlyout = (categoryId: DrawingCategoryId, el: HTMLElement) => {
    if (openMenu?.categoryId === categoryId) {
      setOpenMenu(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const maxTop = Math.max(46, window.innerHeight - 420);
    setOpenMenu({
      categoryId,
      top: Math.min(rect.top, maxTop),
      left: rect.right + 4,
    });
  };

  const handleSelectSubItem = (categoryId: string, toolId: DrawingToolId) => {
    setLastToolPerCategory((prev) => ({ ...prev, [categoryId]: toolId }));
    onSelectTool(toolId);
    setOpenMenu(null);
  };

  const activeFlyoutGroup = TOOL_CATEGORIES.find(
    (c) => c.categoryId === openMenu?.categoryId
  );

  // 섹션별 그룹핑
  const groupedSections = activeFlyoutGroup
    ? activeFlyoutGroup.items.reduce<{ section: string; items: typeof activeFlyoutGroup.items }[]>(
        (acc, item) => {
          const last = acc[acc.length - 1];
          if (last && last.section === item.section) {
            last.items.push(item);
          } else {
            acc.push({ section: item.section, items: [item] });
          }
          return acc;
        },
        []
      )
    : [];

  return (
    <aside ref={barRef} className="mcv-leftbar" aria-label="Drawing Tools">
      {/* 1~7: 카테고리별 드로잉 도구 (서브메뉴 플라이아웃 포함) */}
      {TOOL_CATEGORIES.map((cat) => {
        const currentCatTool = lastToolPerCategory[cat.categoryId] ?? cat.defaultTool;
        const isCategoryActive = cat.items.some((i) => i.id === state.activeTool);

        return (
          <div key={cat.categoryId} className="mcv-tool-slot">
            <button
              className={`mcv-tool-btn ${isCategoryActive ? 'active' : ''}`}
              onClick={() => {
                onSelectTool(currentCatTool);
                setOpenMenu(null);
              }}
              title={cat.label}
            >
              <ChartToolIcon tool={currentCatTool} size={20} />
            </button>
            <button
              className={`mcv-tool-arrow ${openMenu?.categoryId === cat.categoryId ? 'open' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleFlyout(cat.categoryId, e.currentTarget.parentElement!);
              }}
              title={`${cat.label} 더보기`}
            >
              <ChevronRight size={10} />
            </button>
          </div>
        );
      })}

      {/* 8: 아이콘/스티커 */}
      <div className="mcv-tool-slot">
        <button
          className={`mcv-tool-btn ${state.activeTool === 'sticker_icon' ? 'active' : ''}`}
          onClick={(e) => {
            onSelectTool('sticker_icon');
            toggleFlyout('icons', e.currentTarget.parentElement!);
          }}
          title={`아이콘 / 스티커 (${selectedSticker})`}
        >
          <ChartToolIcon tool="sticker_icon" size={20} />
        </button>
      </div>

      <div className="mcv-hsep" />

      {/* 9~10: 측정 / 확대 */}
      <button
        className={`mcv-tool-btn ${state.activeTool === 'measure_ruler' ? 'active' : ''}`}
        onClick={() => {
          onSelectTool('measure_ruler');
          setOpenMenu(null);
        }}
        title="측정 (Measure)"
      >
        <ChartToolIcon tool="measure_ruler" size={20} />
      </button>
      <button
        className={`mcv-tool-btn ${state.activeTool === 'zoom_in' ? 'active' : ''}`}
        onClick={() => {
          onSelectTool('zoom_in');
          setOpenMenu(null);
        }}
        title="차트 영역 확대 (Zoom In)"
      >
        <ChartToolIcon tool="zoom_in" size={20} />
      </button>

      <div className="mcv-hsep" />

      {/* 11~15: 자석 / 그리기 유지 / 잠금 / 숨김 / 전체 삭제 */}
      <button
        className={`mcv-tool-btn ${state.magnet ? 'active' : ''}`}
        onClick={onToggleMagnet}
        title="자석 모드 (OHLC 캔들 자석 스냅)"
      >
        <Magnet size={17} strokeWidth={1.7} />
      </button>
      <button
        className={`mcv-tool-btn ${state.stayInDrawingMode ? 'active' : ''}`}
        onClick={onToggleStayInDrawingMode}
        title="그리기 모드 유지 (Stay in Drawing Mode)"
      >
        <PenTool size={16} strokeWidth={1.7} />
      </button>
      <button
        className={`mcv-tool-btn ${state.lockAll ? 'active' : ''}`}
        onClick={onToggleLockAll}
        title="모든 드로잉 잠금"
      >
        {state.lockAll ? <Lock size={17} strokeWidth={1.7} /> : <Unlock size={17} strokeWidth={1.7} />}
      </button>
      <button
        className={`mcv-tool-btn ${state.hideAll ? 'active' : ''}`}
        onClick={onToggleHideAll}
        title="모든 드로잉 숨기기"
      >
        {state.hideAll ? <EyeOff size={17} strokeWidth={1.7} /> : <Eye size={17} strokeWidth={1.7} />}
      </button>
      <button
        className="mcv-tool-btn"
        onClick={onClearAllDrawings}
        title="활성 차트 드로잉 모두 삭제"
      >
        <Trash2 size={17} strokeWidth={1.7} />
      </button>

      {/* 카테고리 서브메뉴 플라이아웃 */}
      {openMenu && activeFlyoutGroup && (
        <div
          className="mcv-flyout-menu"
          style={{ top: openMenu.top, left: openMenu.left }}
        >
          {groupedSections.map((group, gIdx) => (
            <React.Fragment key={group.section}>
              {gIdx > 0 && <div className="mcv-flyout-sep" />}
              <div className="mcv-flyout-section">{group.section}</div>
              {group.items.map((item) => {
                const isSelected = state.activeTool === item.id;
                return (
                  <button
                    key={item.id}
                    className={`mcv-flyout-item ${isSelected ? 'active' : ''}`}
                    onClick={() => handleSelectSubItem(activeFlyoutGroup.categoryId, item.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      <ChartToolIcon tool={item.id} size={19} />
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.label}
                      </span>
                    </div>
                    {item.shortcut && (
                      <span className="mcv-flyout-shortcut">{item.shortcut}</span>
                    )}
                  </button>
                );
              })}
            </React.Fragment>
          ))}

          {activeFlyoutGroup.categoryId === 'cursors' && (
            <>
              <div className="mcv-flyout-sep" />
              <div className="mcv-toggle-row">
                <span>Values tooltip on long press</span>
                <button
                  type="button"
                  className={`mcv-switch ${state.longPressTooltip ? 'on' : ''}`}
                  onClick={onToggleLongPressTooltip}
                  aria-label="Values tooltip on long press"
                >
                  <span className="mcv-switch-knob" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 아이콘 / 스티커 피커 */}
      {openMenu?.categoryId === 'icons' && (
        <div
          className="mcv-flyout-menu"
          style={{ top: openMenu.top, left: openMenu.left, width: 200 }}
        >
          <div className="mcv-flyout-section">ICONS / STICKERS</div>
          <div className="mcv-sticker-grid">
            {STICKER_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                className="mcv-sticker-btn"
                onClick={() => {
                  onSelectSticker(emoji);
                  onSelectTool('sticker_icon');
                  setOpenMenu(null);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
