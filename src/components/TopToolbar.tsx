import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  PlusCircle,
  TrendingUp,
  Bell,
  Rewind,
  Undo2,
  Redo2,
  LayoutGrid,
  Sun,
  Moon,
  Settings,
  Maximize2,
  Camera,
  RotateCw,
  Link2,
  Check,
  ChevronDown,
  ChevronUp,
  Star,
} from 'lucide-react';
import { LAYOUT_PRESETS, TIMEFRAMES, TimeframeCategory } from '../data/symbols';
import { ChartPaneConfig, ChartType, LayoutType, ThemeMode, Timeframe } from '../types/chart';
import { ChartTypeIcon } from './ChartIcons';

const CHART_TYPE_GROUPS: { type: ChartType; label: string }[][] = [
  [
    { type: 'bars', label: 'Bars' },
    { type: 'candles', label: 'Candles' },
    { type: 'hollow_candles', label: 'Hollow candles' },
  ],
  [
    { type: 'line', label: 'Line' },
    { type: 'line_markers', label: 'Line with markers' },
    { type: 'step_line', label: 'Step line' },
  ],
  [
    { type: 'area', label: 'Area' },
    { type: 'baseline', label: 'Baseline' },
  ],
  [{ type: 'columns', label: 'Columns' }],
  [{ type: 'heikin_ashi', label: 'Heikin Ashi' }],
];

interface TopToolbarProps {
  activePane: ChartPaneConfig;
  favoriteTimeframes: Timeframe[];
  layout: LayoutType;
  theme: ThemeMode;
  syncCrosshair: boolean;
  syncTimeframe: boolean;
  showIndicatorMenu: boolean;
  isReplayActive: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onOpenSymbolSearch: () => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onToggleFavoriteTimeframe: (tf: Timeframe) => void;
  onChangeChartType: (chartType: ChartType) => void;
  onChangeLayout: (layout: LayoutType) => void;
  onToggleTheme: () => void;
  onToggleIndicatorMenu: () => void;
  onCloseMenus: () => void;
  onToggleVolume: () => void;
  onToggleMA: () => void;
  onToggleBB: () => void;
  onToggleIchimoku: () => void;
  onToggleRSI: () => void;
  onToggleADX: () => void;
  onOpenCreateAlert: () => void;
  onToggleReplay: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleSyncCrosshair: () => void;
  onToggleSyncTimeframe: () => void;
  onOpenSettings: () => void;
  onOpenUpdateModal?: () => void;
  updateBadgeVersion?: string | null;
  onFullscreen: () => void;
  onTakeSnapshot: () => void;
  onReloadApp: () => void;
}

function LayoutMiniIcon({ cols, rows }: { cols: number; rows: number }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gridTemplateRows: `repeat(${rows}, 1fr)`,
        gap: '1.5px',
        width: '18px',
        height: '14px',
      }}
    >
      {Array.from({ length: cols * rows }).map((_, i) => (
        <div
          key={i}
          style={{
            border: '1.2px solid currentColor',
            borderRadius: '1px',
          }}
        />
      ))}
    </div>
  );
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  activePane,
  favoriteTimeframes,
  layout,
  theme,
  syncCrosshair,
  syncTimeframe,
  showIndicatorMenu,
  isReplayActive,
  canUndo,
  canRedo,
  onOpenSymbolSearch,
  onChangeTimeframe,
  onToggleFavoriteTimeframe,
  onChangeChartType,
  onChangeLayout,
  onToggleTheme,
  onToggleIndicatorMenu,
  onCloseMenus,
  onToggleVolume,
  onToggleMA,
  onToggleBB,
  onToggleIchimoku,
  onToggleRSI,
  onToggleADX,
  onOpenCreateAlert,
  onToggleReplay,
  onUndo,
  onRedo,
  onToggleSyncCrosshair,
  onToggleSyncTimeframe,
  onOpenSettings,
  onOpenUpdateModal,
  updateBadgeVersion,
  onFullscreen,
  onTakeSnapshot,
  onReloadApp,
}) => {
  const [showLayoutMenu, setShowLayoutMenu] = useState(false);
  const [showTfMenu, setShowTfMenu] = useState(false);
  const [showChartTypeMenu, setShowChartTypeMenu] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<TimeframeCategory, boolean>>({
    MINUTES: false,
    HOURS: false,
    DAYS: false,
  });
  const tfMenuRef = useRef<HTMLDivElement | null>(null);
  const chartTypeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showTfMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (tfMenuRef.current && !tfMenuRef.current.contains(e.target as Node)) {
        setShowTfMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTfMenu(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showTfMenu]);

  useEffect(() => {
    if (!showChartTypeMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (chartTypeMenuRef.current && !chartTypeMenuRef.current.contains(e.target as Node)) {
        setShowChartTypeMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowChartTypeMenu(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showChartTypeMenu]);

  const activeChartType: ChartType = activePane.chartType ?? 'candles';

  const favoriteSet = useMemo(() => new Set(favoriteTimeframes), [favoriteTimeframes]);

  const toolbarTimeframes = useMemo(() => {
    const orderedFavorites = TIMEFRAMES.filter((tf) => favoriteSet.has(tf.value));
    if (!favoriteSet.has(activePane.timeframe)) {
      const activeOpt = TIMEFRAMES.find((tf) => tf.value === activePane.timeframe);
      if (activeOpt) orderedFavorites.push(activeOpt);
    }
    return orderedFavorites;
  }, [favoriteSet, activePane.timeframe]);

  const categories: TimeframeCategory[] = ['MINUTES', 'HOURS', 'DAYS'];

  return (
    <header className="mcv-topbar">
      {/* Left group */}
      <div className="mcv-topbar-group">
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: '6px',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: 4,
            flexShrink: 0,
            background: '#131722',
          }}
          title="MultiChartViewer"
        >
          <img
            src="./icon.png"
            alt="MultiChartViewer"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>

        <button
          className="mcv-btn"
          onClick={onOpenSymbolSearch}
          title="종목 검색 (Ctrl + K)"
          style={{ fontWeight: 700 }}
        >
          <Search size={14} />
          <span>{activePane.symbolInfo.displaySymbol}</span>
        </button>

        <button
          className="mcv-btn"
          onClick={onOpenSymbolSearch}
          title="심볼 비교/추가"
          style={{ padding: '0 6px' }}
        >
          <PlusCircle size={15} />
        </button>

        <div className="mcv-sep" />

        <div ref={tfMenuRef} className="mcv-tf-bar-wrap">
          {toolbarTimeframes.map((tf) => (
            <button
              key={tf.value}
              className={`mcv-tf-btn ${activePane.timeframe === tf.value ? 'active' : ''}`}
              onClick={() => onChangeTimeframe(tf.value)}
              title={tf.fullLabel}
            >
              {tf.label}
            </button>
          ))}

          <button
            className={`mcv-tf-chevron-btn ${showTfMenu ? 'active' : ''}`}
            onClick={() => {
              setShowTfMenu((v) => !v);
              setShowChartTypeMenu(false);
              setShowLayoutMenu(false);
              onCloseMenus();
            }}
            title="시간 단위 선택 및 즐겨찾기"
          >
            <ChevronDown size={13} />
          </button>

          {showTfMenu && (
            <div className="mcv-tf-dropdown">
              {categories.map((cat, idx) => {
                const items = TIMEFRAMES.filter((t) => t.category === cat);
                const isCollapsed = collapsedCategories[cat];
                return (
                  <div key={cat} className="mcv-tf-group">
                    {idx > 0 && <div className="mcv-hsep" style={{ width: '100%', margin: '4px 0' }} />}
                    <button
                      type="button"
                      className="mcv-tf-group-header"
                      onClick={() =>
                        setCollapsedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }))
                      }
                    >
                      <span>{cat}</span>
                      {isCollapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
                    </button>

                    {!isCollapsed &&
                      items.map((opt) => {
                        const isSelected = activePane.timeframe === opt.value;
                        const isFav = favoriteSet.has(opt.value);
                        return (
                          <div
                            key={opt.value}
                            className={`mcv-tf-menu-row ${isSelected ? 'active' : ''}`}
                            onClick={() => {
                              onChangeTimeframe(opt.value);
                              setShowTfMenu(false);
                            }}
                          >
                            <span>{opt.fullLabel}</span>
                            <button
                              type="button"
                              className={`mcv-tf-star-btn ${isFav ? 'starred' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFavoriteTimeframe(opt.value);
                              }}
                              title={isFav ? '즐겨찾기 해제' : '상단 바에 즐겨찾기 추가'}
                            >
                              <Star
                                size={13}
                                fill={isFav ? 'currentColor' : 'none'}
                                strokeWidth={2}
                              />
                            </button>
                          </div>
                        );
                      })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mcv-sep" />

        <div ref={chartTypeMenuRef} className="mcv-dropdown-wrap">
          <button
            className={`mcv-btn ${showChartTypeMenu ? 'active' : ''}`}
            style={{ padding: '0 6px' }}
            onClick={() => {
              setShowChartTypeMenu((v) => !v);
              setShowTfMenu(false);
              setShowLayoutMenu(false);
              onCloseMenus();
            }}
            title="차트 스타일 (Chart style)"
          >
            <ChartTypeIcon type={activeChartType} size={17} />
          </button>

          {showChartTypeMenu && (
            <div className="mcv-chart-type-menu">
              {CHART_TYPE_GROUPS.map((group, gIdx) => (
                <React.Fragment key={gIdx}>
                  {gIdx > 0 && <div className="mcv-chart-type-sep" />}
                  {group.map((item) => {
                    const isSelected = activeChartType === item.type;
                    return (
                      <button
                        key={item.type}
                        type="button"
                        className={`mcv-chart-type-item ${isSelected ? 'active' : ''}`}
                        onClick={() => {
                          onChangeChartType(item.type);
                          setShowChartTypeMenu(false);
                        }}
                      >
                        <ChartTypeIcon type={item.type} size={18} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>

        <div className="mcv-dropdown-wrap">
          <button
            className={`mcv-btn ${showIndicatorMenu ? 'active' : ''}`}
            onClick={() => {
              onToggleIndicatorMenu();
              setShowChartTypeMenu(false);
              setShowLayoutMenu(false);
            }}
            title="지표 (단축키: /)"
          >
            <TrendingUp size={15} />
            <span>Indicators</span>
          </button>
          {showIndicatorMenu && (
            <div className="mcv-dropdown-menu left" style={{ minWidth: 250 }}>
              <button
                className={`mcv-menu-item ${activePane.showMA ? 'active' : ''}`}
                onClick={onToggleMA}
              >
                <span>이동평균선 (MA 5 / 20 / 60 / 120)</span>
                {activePane.showMA && <Check size={14} />}
              </button>
              <button
                className={`mcv-menu-item ${activePane.showBB ? 'active' : ''}`}
                onClick={onToggleBB}
              >
                <span>볼린저 밴드 (BB 20, 2)</span>
                {activePane.showBB && <Check size={14} />}
              </button>
              <button
                className={`mcv-menu-item ${activePane.showIchimoku ? 'active' : ''}`}
                onClick={onToggleIchimoku}
              >
                <span>일목균형표 (Ichimoku Cloud)</span>
                {activePane.showIchimoku && <Check size={14} />}
              </button>
              <div className="mcv-hsep" style={{ width: '100%', margin: '4px 0' }} />
              <button
                className={`mcv-menu-item ${activePane.showRSI ? 'active' : ''}`}
                onClick={onToggleRSI}
              >
                <span>RSI (Relative Strength Index 14)</span>
                {activePane.showRSI && <Check size={14} />}
              </button>
              <button
                className={`mcv-menu-item ${activePane.showADX ? 'active' : ''}`}
                onClick={onToggleADX}
              >
                <span>ADX / DMI (14)</span>
                {activePane.showADX && <Check size={14} />}
              </button>
              <div className="mcv-hsep" style={{ width: '100%', margin: '4px 0' }} />
              <button
                className={`mcv-menu-item ${activePane.showVolume ? 'active' : ''}`}
                onClick={onToggleVolume}
              >
                <span>거래량 (Volume)</span>
                {activePane.showVolume && <Check size={14} />}
              </button>
            </div>
          )}
        </div>

        <div className="mcv-sep" />

        <button
          className="mcv-btn"
          onClick={onOpenCreateAlert}
          title="알림 생성 (Alt + A)"
        >
          <Bell size={15} />
          <span>Alert</span>
        </button>
        <button
          className={`mcv-btn ${isReplayActive ? 'active' : ''}`}
          onClick={onToggleReplay}
          title={
            activePane.symbolInfo.source === 'KIS'
              ? '리플레이 (바이낸스 / 미국주식 전용)'
              : '바 리플레이 (Bar Replay)'
          }
        >
          <Rewind size={15} />
          <span>Replay</span>
        </button>
        <button
          className="mcv-btn"
          style={{ padding: '0 5px', opacity: canUndo ? 1 : 0.38 }}
          onClick={onUndo}
          disabled={!canUndo}
          title="드로잉 실행 취소 (Ctrl + Z)"
        >
          <Undo2 size={15} />
        </button>
        <button
          className="mcv-btn"
          style={{ padding: '0 5px', opacity: canRedo ? 1 : 0.38 }}
          onClick={onRedo}
          disabled={!canRedo}
          title="드로잉 다시 실행 (Ctrl + Y)"
        >
          <Redo2 size={15} />
        </button>
      </div>

      {/* Right group */}
      <div className="mcv-topbar-group">
        {/* Multi-Layout Selector */}
        <div className="mcv-dropdown-wrap">
          <button
            className={`mcv-btn ${showLayoutMenu ? 'active' : ''}`}
            onClick={() => {
              setShowLayoutMenu((v) => !v);
              setShowChartTypeMenu(false);
              onCloseMenus();
            }}
            title="멀티 차트 레이아웃 선택"
          >
            <LayoutGrid size={16} />
            <span style={{ fontSize: 12 }}>{layout}</span>
          </button>

          {showLayoutMenu && (
            <div className="mcv-dropdown-menu">
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--mcv-text-muted)',
                  padding: '4px 8px 6px',
                  fontWeight: 600,
                }}
              >
                차트 레이아웃 (MULTI-LAYOUT)
              </div>
              {LAYOUT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className={`mcv-menu-item ${layout === preset.id ? 'active' : ''}`}
                  onClick={() => {
                    onChangeLayout(preset.id);
                    setShowLayoutMenu(false);
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <LayoutMiniIcon cols={preset.cols} rows={preset.rows} />
                    <span>{preset.label}</span>
                  </div>
                  {layout === preset.id && <Check size={14} />}
                </button>
              ))}

              <div className="mcv-hsep" style={{ width: '100%', margin: '6px 0' }} />

              <div
                style={{
                  fontSize: 11,
                  color: 'var(--mcv-text-muted)',
                  padding: '2px 8px 4px',
                  fontWeight: 600,
                }}
              >
                차트 간 동기화 (SYNC)
              </div>
              <button
                className={`mcv-menu-item ${syncCrosshair ? 'active' : ''}`}
                onClick={onToggleSyncCrosshair}
              >
                <span>십자선 동기화 (Crosshair)</span>
                {syncCrosshair && <Check size={14} />}
              </button>
              <button
                className={`mcv-menu-item ${syncTimeframe ? 'active' : ''}`}
                onClick={onToggleSyncTimeframe}
              >
                <span>타임프레임 동기화</span>
                {syncTimeframe && <Check size={14} />}
              </button>
            </div>
          )}
        </div>

        <button
          className={`mcv-btn ${syncCrosshair ? 'active' : ''}`}
          onClick={onToggleSyncCrosshair}
          title="멀티 차트 십자선 동기화"
          style={{ padding: '0 6px' }}
        >
          <Link2 size={15} />
        </button>

        <div className="mcv-sep" />

        <button
          className="mcv-btn"
          onClick={onToggleTheme}
          title={theme === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환'}
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>

        <button
          className="mcv-btn"
          style={{ padding: '0 6px' }}
          onClick={onReloadApp}
          title="화면 새로고침 (F5)"
        >
          <RotateCw size={15} />
        </button>
        {updateBadgeVersion && onOpenUpdateModal && (
          <button
            className="mcv-btn"
            onClick={onOpenUpdateModal}
            title={`새 업데이트 v${updateBadgeVersion} 확인 및 설치`}
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              padding: '0 8px',
              background: 'var(--mcv-accent-soft)',
              color: 'var(--mcv-accent)',
              border: '1px solid rgba(41, 98, 255, 0.3)',
            }}
          >
            v{updateBadgeVersion} 업데이트
          </button>
        )}
        <button
          className="mcv-btn"
          style={{ padding: '0 6px', position: 'relative' }}
          onClick={onOpenSettings}
          title={
            updateBadgeVersion
              ? `설정 (새 업데이트 v${updateBadgeVersion} 있음)`
              : '설정 (KIS API / 시스템 트레이 / 업데이트)'
          }
        >
          <Settings size={15} />
          {updateBadgeVersion && (
            <span
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--mcv-accent)',
              }}
            />
          )}
        </button>
        <button
          className="mcv-btn"
          style={{ padding: '0 6px' }}
          onClick={onFullscreen}
          title="전체 화면"
        >
          <Maximize2 size={15} />
        </button>
        <button
          className="mcv-btn"
          style={{ padding: '0 6px' }}
          onClick={onTakeSnapshot}
          title="차트 이미지 저장"
        >
          <Camera size={15} />
        </button>

        <button
          className="mcv-btn"
          style={{
            marginLeft: 4,
            border: '1px solid var(--mcv-border)',
            fontWeight: 600,
            padding: '0 10px',
          }}
        >
          Trade
        </button>
      </div>
    </header>
  );
};
