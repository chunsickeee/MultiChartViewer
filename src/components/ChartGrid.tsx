import React from 'react';
import { LAYOUT_PRESETS } from '../data/symbols';
import {
  CandleBar,
  ChartNavCommand,
  ChartPaneConfig,
  LayoutType,
  MaSettingsConfig,
  PriceAlert,
  SymbolInfo,
  ThemeMode,
} from '../types/chart';
import { DrawingObject, ToolbarControlState } from '../types/drawings';
import { ChartPane } from './ChartPane';

interface ChartGridProps {
  layout: LayoutType;
  panes: ChartPaneConfig[];
  activePaneId: string;
  theme: ThemeMode;
  syncCrosshair: boolean;
  syncedTime: number | null;
  syncedSourceId: string | null;
  reloadNonce?: number;
  replaySignalsByPane: Record<string, number>;
  drawingsByKey: Record<string, DrawingObject[]>;
  copiedDrawing: DrawingObject | null;
  toolbarState: ToolbarControlState;
  selectedSticker: string;
  maSettings: MaSettingsConfig;
  alerts: PriceAlert[];
  onChangeDrawings: (key: string, next: DrawingObject[], recordHistory?: boolean) => void;
  onCommitHistory: () => void;
  onCopyDrawing: (drawing: DrawingObject) => void;
  onResetToCursor: () => void;
  onToggleMA: (paneId: string) => void;
  onOpenMaSettings: (tab?: 'inputs' | 'style') => void;
  onRequestCreateAlert?: (symbolInfo: SymbolInfo, price: number) => void;
  onResetScale: (paneId: string) => void;
  onReplayActiveChange: (paneId: string, active: boolean) => void;
  onSelectPane: (id: string) => void;
  onOpenSymbolSearch: (id: string) => void;
  onCrosshairTimeChange: (paneId: string, time: number | null) => void;
  onLatestPrice: (
    symbolInfo: SymbolInfo,
    lastBar: CandleBar,
    prevClose: number,
    isLive: boolean
  ) => void;
  onInitialBarsLoaded?: (paneId: string) => void;
  registerRangeHandler: (
    paneId: string,
    handler: (cmd: ChartNavCommand) => void
  ) => void;
}

export const ChartGrid: React.FC<ChartGridProps> = ({
  layout,
  panes,
  activePaneId,
  theme,
  syncCrosshair,
  syncedTime,
  syncedSourceId,
  reloadNonce = 0,
  replaySignalsByPane,
  drawingsByKey,
  copiedDrawing,
  toolbarState,
  selectedSticker,
  maSettings,
  alerts,
  onChangeDrawings,
  onCommitHistory,
  onCopyDrawing,
  onResetToCursor,
  onToggleMA,
  onOpenMaSettings,
  onRequestCreateAlert,
  onResetScale,
  onReplayActiveChange,
  onSelectPane,
  onOpenSymbolSearch,
  onCrosshairTimeChange,
  onLatestPrice,
  onInitialBarsLoaded,
  registerRangeHandler,
}) => {
  const preset = LAYOUT_PRESETS.find((l) => l.id === layout) ?? LAYOUT_PRESETS[0];
  const visiblePanes = panes.slice(0, preset.count);
  const isCompact = preset.count >= 4;

  return (
    <div
      className={`mcv-chart-grid ${preset.count === 1 ? 'single-pane' : ''}`}
      style={{
        gridTemplateColumns: `repeat(${preset.cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${preset.rows}, minmax(0, 1fr))`,
      }}
    >
      {visiblePanes.map((pane) => {
        const drawingKey = `${pane.id}:${pane.symbolInfo.symbol}`;
        const activeAlertsForPane = alerts.filter(
          (a) =>
            a.status === 'active' &&
            a.symbolInfo.symbol === pane.symbolInfo.symbol &&
            a.symbolInfo.source === pane.symbolInfo.source
        );
        return (
          <ChartPane
            key={pane.id}
            pane={pane}
            isActive={pane.id === activePaneId}
            isCompact={isCompact}
            theme={theme}
            syncCrosshair={syncCrosshair}
            syncedTime={syncedTime}
            syncedSourceId={syncedSourceId}
            reloadNonce={reloadNonce}
            replaySignal={replaySignalsByPane[pane.id] ?? 0}
            drawings={drawingsByKey[drawingKey] ?? []}
            copiedDrawing={copiedDrawing}
            toolbarState={toolbarState}
            selectedSticker={selectedSticker}
            maSettings={maSettings}
            activeAlerts={activeAlertsForPane}
            onChangeDrawings={(next, recordHistory) =>
              onChangeDrawings(drawingKey, next, recordHistory)
            }
            onCommitHistory={onCommitHistory}
            onCopyDrawing={onCopyDrawing}
            onResetToCursor={onResetToCursor}
            onToggleMA={onToggleMA}
            onOpenMaSettings={onOpenMaSettings}
            onRequestCreateAlert={onRequestCreateAlert}
            onResetScale={onResetScale}
            onReplayActiveChange={onReplayActiveChange}
            onSelectPane={onSelectPane}
            onOpenSymbolSearch={onOpenSymbolSearch}
            onCrosshairTimeChange={onCrosshairTimeChange}
            onLatestPrice={onLatestPrice}
            onInitialBarsLoaded={onInitialBarsLoaded}
            registerRangeHandler={registerRangeHandler}
          />
        );
      })}
    </div>
  );
};
