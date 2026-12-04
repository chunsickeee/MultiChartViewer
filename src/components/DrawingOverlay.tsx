import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IChartApi, ISeriesApi, Logical, SeriesType } from 'lightweight-charts';
import { Lock, Trash2, Unlock } from 'lucide-react';
import { CandleBar } from '../types/chart';
import {
  DrawingAnchor,
  DrawingObject,
  DrawingToolId,
  ToolbarControlState,
} from '../types/drawings';
import { findToolMeta } from '../data/drawingTools';
import {
  PixelPoint,
  ToPixelFn,
  hitTestAnchor,
  hitTestDrawing,
  renderDrawing,
} from '../utils/drawingRenderer';

interface DrawingOverlayProps {
  chart: IChartApi | null;
  candleSeries: ISeriesApi<SeriesType> | null;
  containerEl: HTMLDivElement | null;
  barsRef: React.MutableRefObject<CandleBar[]>;
  precision: number;
  isActive: boolean;
  drawings: DrawingObject[];
  copiedDrawing: DrawingObject | null;
  toolbarState: ToolbarControlState;
  selectedSticker: string;
  onChangeDrawings: (next: DrawingObject[], recordHistory?: boolean) => void;
  onCommitHistory: () => void;
  onCopyDrawing: (drawing: DrawingObject) => void;
  onResetToCursor: () => void;
}

const COLOR_PALETTE = [
  '#2962ff',
  '#089981',
  '#f23645',
  '#ff9800',
  '#9c27b0',
  '#131722',
  '#ffffff',
];

const TEXT_TOOLS = new Set<DrawingToolId>([
  'text',
  'note',
  'price_note',
  'pin',
  'table',
  'callout',
  'comment',
  'price_label',
  'signpost',
  'flag_mark',
  'content_image',
  'content_post',
  'content_idea',
]);

function isCursorTool(tool: DrawingToolId): boolean {
  return (
    tool === 'cursor_cross' ||
    tool === 'cursor_dot' ||
    tool === 'cursor_arrow' ||
    tool === 'cursor_demo' ||
    tool === 'cursor_magic'
  );
}

export const DrawingOverlay: React.FC<DrawingOverlayProps> = ({
  chart,
  candleSeries,
  containerEl,
  barsRef,
  precision,
  isActive,
  drawings,
  copiedDrawing,
  toolbarState,
  selectedSticker,
  onChangeDrawings,
  onCommitHistory,
  onCopyDrawing,
  onResetToCursor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<PixelPoint | null>(null);

  // 진행 중인 그리기 상태
  const [draftAnchors, setDraftAnchors] = useState<DrawingAnchor[]>([]);
  const [isFreehandDrawing, setIsFreehandDrawing] = useState(false);
  const [measurePreview, setMeasurePreview] = useState<DrawingObject | null>(null);
  const [quickMeasuring, setQuickMeasuring] = useState(false);

  // 인라인 텍스트 입력 팝업
  const [pendingText, setPendingText] = useState<{
    tool: DrawingToolId;
    anchors: DrawingAnchor[];
    px: PixelPoint;
    value: string;
  } | null>(null);

  // 드래그 이동 상태
  const dragRef = useRef<{
    drawingId: string;
    anchorIdx: number; // -1이면 전체 이동, 100=TP, 101=SL, 102=Width
    startPx: PixelPoint;
    startAnchors: DrawingAnchor[];
    startTp?: number;
    startSl?: number;
    didMove?: boolean;
  } | null>(null);

  const ctrlDownRef = useRef(false);

  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;

  const toolbarRef = useRef(toolbarState);
  toolbarRef.current = toolbarState;

  const draftRef = useRef(draftAnchors);
  draftRef.current = draftAnchors;

  const toPixel = useCallback<ToPixelFn>(
    (anchor) => {
      if (!chart || !candleSeries) return null;
      try {
        const x = chart.timeScale().logicalToCoordinate(anchor.logical as Logical);
        const y = candleSeries.priceToCoordinate(anchor.price);
        if (x === null || y === null) return null;
        return { x, y };
      } catch {
        return null;
      }
    },
    [chart, candleSeries]
  );

  const toAnchor = useCallback(
    (x: number, y: number, forceMagnet = false): DrawingAnchor | null => {
      if (!chart || !candleSeries) return null;
      try {
        const logical = chart.timeScale().coordinateToLogical(x);
        let price = candleSeries.coordinateToPrice(y);
        if (logical === null || price === null) return null;

        if (toolbarRef.current.magnet || forceMagnet) {
          const idx = Math.round(logical);
          const bar = barsRef.current[idx];
          if (bar) {
            const candidates = [bar.open, bar.high, bar.low, bar.close];
            let bestPrice = candidates[0];
            let bestDist = Infinity;
            for (const c of candidates) {
              const cy = candleSeries.priceToCoordinate(c);
              if (cy !== null) {
                const d = Math.abs(cy - y);
                if (d < bestDist) {
                  bestDist = d;
                  bestPrice = c;
                }
              }
            }
            price = bestPrice as typeof price;
          }
        }
        return { logical, price };
      } catch {
        return null;
      }
    },
    [chart, candleSeries, barsRef]
  );

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !chart) return;
    let size: { width: number; height: number };
    try {
      size = chart.paneSize();
    } catch {
      return;
    }
    if (size.width <= 0 || size.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(size.width * dpr);
    const targetH = Math.floor(size.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${size.width}px`;
      canvas.style.height = `${size.height}px`;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    if (!toolbarRef.current.hideAll) {
      for (const d of drawingsRef.current) {
        renderDrawing(
          ctx,
          d,
          toPixel,
          size.width,
          size.height,
          barsRef.current,
          precision,
          d.id === selectedId,
          d.id === hoveredId,
          false
        );
      }
    }

    // 작성 중인 도형 미리보기
    if (draftRef.current.length > 0) {
      const hoverAnchor = mousePos ? toAnchor(mousePos.x, mousePos.y, ctrlDownRef.current) : null;
      const previewAnchors =
        isFreehandDrawing || !hoverAnchor
          ? draftRef.current
          : [...draftRef.current, hoverAnchor];

      renderDrawing(
        ctx,
        {
          id: '__draft__',
          tool: quickMeasuring ? 'measure_ruler' : toolbarRef.current.activeTool,
          anchors: previewAnchors,
          color: '#2962ff',
          lineWidth: 2,
          emoji: selectedSticker,
        },
        toPixel,
        size.width,
        size.height,
        barsRef.current,
        precision,
        false,
        false,
        true
      );
    }

    if (measurePreview) {
      renderDrawing(
        ctx,
        measurePreview,
        toPixel,
        size.width,
        size.height,
        barsRef.current,
        precision,
        false,
        false,
        true
      );
    }

    // Demonstration 레이저 / Dot / Magic 커서 오버레이
    if (mousePos && toolbarRef.current.activeTool === 'cursor_demo') {
      ctx.save();
      ctx.fillStyle = 'rgba(242, 54, 69, 0.28)';
      ctx.beginPath();
      ctx.arc(mousePos.x, mousePos.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f23645';
      ctx.beginPath();
      ctx.arc(mousePos.x, mousePos.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (mousePos && toolbarRef.current.activeTool === 'cursor_dot') {
      ctx.save();
      ctx.fillStyle = '#2962ff';
      ctx.beginPath();
      ctx.arc(mousePos.x, mousePos.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (mousePos && toolbarRef.current.activeTool === 'cursor_magic') {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      const { x, y } = mousePos;
      ctx.beginPath();
      ctx.moveTo(x - 8, y);
      ctx.lineTo(x + 8, y);
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x, y + 8);
      ctx.stroke();
      ctx.restore();
    }
  }, [
    chart,
    toPixel,
    toAnchor,
    barsRef,
    precision,
    selectedId,
    hoveredId,
    mousePos,
    isFreehandDrawing,
    quickMeasuring,
    measurePreview,
    selectedSticker,
  ]);

  // 차트 팬/줌/크기 변경 시 캔버스 즉시 다시 그리기
  useEffect(() => {
    redraw();
  }, [redraw, drawings, toolbarState.hideAll, toolbarState.activeTool]);

  useEffect(() => {
    if (!chart) return;
    let rafId: number | null = null;
    let disposed = false;
    const handleRange = () => {
      if (disposed) return;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!disposed) redraw();
      });
    };
    try {
      chart.timeScale().subscribeVisibleLogicalRangeChange(handleRange);
      chart.subscribeCrosshairMove(handleRange);
    } catch {
      return;
    }
    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      try {
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRange);
        chart.unsubscribeCrosshairMove(handleRange);
      } catch {
        // Ignore if chart was already removed by parent effect cleanup
      }
    };
  }, [chart, redraw]);

  // 도구 변경 시 작성 중 초안 초기화
  useEffect(() => {
    setDraftAnchors([]);
    setIsFreehandDrawing(false);
    setQuickMeasuring(false);
    setMeasurePreview(null);
    setPendingText(null);
  }, [toolbarState.activeTool]);

  // 키보드 단축키 (Delete / Escape / Enter / Ctrl+C / Ctrl+V)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      ctrlDownRef.current = e.ctrlKey || e.metaKey;
      if (pendingText) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      if (e.key === 'Escape') {
        setDraftAnchors([]);
        setQuickMeasuring(false);
        setMeasurePreview(null);
        setSelectedId(null);
        onResetToCursor();
      } else if (!isActive) {
        return;
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        onChangeDrawings(drawingsRef.current.filter((d) => d.id !== selectedId));
        setSelectedId(null);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'c' && selectedId) {
        const target = drawingsRef.current.find((d) => d.id === selectedId);
        if (target) {
          e.preventDefault();
          onCopyDrawing(target);
        }
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'v' && copiedDrawing) {
        e.preventDefault();
        const cloned: DrawingObject = {
          ...copiedDrawing,
          id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          anchors: copiedDrawing.anchors.map((a) => ({
            logical: a.logical + 3,
            price: a.price,
          })),
        };
        onChangeDrawings([...drawingsRef.current, cloned]);
        setSelectedId(cloned.id);
      } else if (e.key === 'Enter' && draftRef.current.length >= 2) {
        const meta = findToolMeta(toolbarRef.current.activeTool);
        if (meta?.points === 'polyline') {
          const newObj: DrawingObject = {
            id: `drw_${Date.now()}`,
            tool: toolbarRef.current.activeTool,
            anchors: draftRef.current,
            color: '#2962ff',
            lineWidth: 2,
          };
          onChangeDrawings([...drawingsRef.current, newObj]);
          setDraftAnchors([]);
          setSelectedId(newObj.id);
          if (!toolbarRef.current.stayInDrawingMode) onResetToCursor();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      ctrlDownRef.current = e.ctrlKey || e.metaKey;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    isActive,
    selectedId,
    copiedDrawing,
    pendingText,
    onChangeDrawings,
    onCopyDrawing,
    onResetToCursor,
  ]);

  const finishDrawing = useCallback(
    (tool: DrawingToolId, anchors: DrawingAnchor[], px: PixelPoint) => {
      if (tool === 'zoom_in' && anchors.length >= 2 && chart) {
        const from = Math.min(anchors[0].logical, anchors[1].logical);
        const to = Math.max(anchors[0].logical, anchors[1].logical);
        if (to - from > 2) {
          chart.timeScale().setVisibleLogicalRange({ from, to });
        }
        setDraftAnchors([]);
        onResetToCursor();
        return;
      }

      if (tool === 'measure_ruler' && anchors.length >= 2) {
        setMeasurePreview({
          id: '__measure__',
          tool: 'measure_ruler',
          anchors,
          color: '#2962ff',
          lineWidth: 1.5,
        });
        setDraftAnchors([]);
        return;
      }

      if (TEXT_TOOLS.has(tool)) {
        setPendingText({ tool, anchors, px, value: '' });
        setDraftAnchors([]);
        return;
      }

      const isLong = tool === 'long_position';
      const isPos = isLong || tool === 'short_position';
      const entryPrice = anchors[0]?.price ?? 0;

      const newObj: DrawingObject = {
        id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tool,
        anchors,
        color:
          tool === 'highlighter'
            ? '#ffeb3b'
            : tool === 'arrow_up'
            ? '#089981'
            : tool === 'arrow_down'
            ? '#f23645'
            : '#2962ff',
        lineWidth: 2,
        emoji: tool === 'sticker_icon' ? selectedSticker : undefined,
        tpPrice: isPos ? entryPrice * (isLong ? 1.03 : 0.97) : undefined,
        slPrice: isPos ? entryPrice * (isLong ? 0.985 : 1.015) : undefined,
        endLogicalOffset: isPos ? 20 : undefined,
      };
      onChangeDrawings([...drawingsRef.current, newObj]);
      setDraftAnchors([]);
      setSelectedId(newObj.id);
      if (!toolbarRef.current.stayInDrawingMode) {
        onResetToCursor();
      }
    },
    [chart, onChangeDrawings, onResetToCursor, selectedSticker]
  );

  // 차트 컨테이너에서 마우스 이벤트 처리 (커서 모드에서는 드로잉 히트 시에만 가로채기!)
  useEffect(() => {
    if (!containerEl || !chart) return;

    const safePaneSize = () => {
      try {
        return chart.paneSize();
      } catch {
        return null;
      }
    };

    const getLocalPoint = (e: MouseEvent): PixelPoint | null => {
      const rect = containerEl.getBoundingClientRect();
      const size = safePaneSize();
      if (!size) return null;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || y < 0 || x > size.width || y > size.height) return null;
      return { x, y };
    };

    const onMouseDown = (e: MouseEvent) => {
      ctrlDownRef.current = e.ctrlKey || e.metaKey;
      if (e.button !== 0) return;
      const pt = getLocalPoint(e);
      if (!pt) return;

      const tool = toolbarRef.current.activeTool;
      const size = safePaneSize();
      if (!size) return;

      // 지우개 모드
      if (tool === 'cursor_eraser') {
        e.stopPropagation();
        const hit = [...drawingsRef.current]
          .reverse()
          .find((d) => hitTestDrawing(pt.x, pt.y, d, toPixel, size.width, size.height));
        if (hit) {
          onChangeDrawings(drawingsRef.current.filter((d) => d.id !== hit.id));
          if (selectedId === hit.id) setSelectedId(null);
        }
        return;
      }

      // 커서 모드: 기존 드로잉 선택/드래그/Ctrl+드래그 복제 & Shift+클릭 빠른 측정
      if (isCursorTool(tool)) {
        if (quickMeasuring && draftRef.current.length === 1) {
          e.stopPropagation();
          const endAnchor = toAnchor(pt.x, pt.y, e.ctrlKey || e.metaKey);
          if (endAnchor) {
            setMeasurePreview({
              id: '__measure__',
              tool: 'measure_ruler',
              anchors: [draftRef.current[0], endAnchor],
              color: '#2962ff',
              lineWidth: 1.5,
            });
          }
          setDraftAnchors([]);
          setQuickMeasuring(false);
          return;
        }

        if (!toolbarRef.current.hideAll) {
          const reversed = [...drawingsRef.current].reverse();
          for (const d of reversed) {
            const anchorIdx = hitTestAnchor(pt.x, pt.y, d, toPixel);
            if (anchorIdx >= 0 || hitTestDrawing(pt.x, pt.y, d, toPixel, size.width, size.height)) {
              setSelectedId(d.id);
              if (!toolbarRef.current.lockAll && !d.locked) {
                e.stopPropagation();
                // Ctrl + 드래그: 도형 복제 후 복제본 이동
                if ((e.ctrlKey || e.metaKey) && anchorIdx === -1) {
                  const cloned: DrawingObject = {
                    ...d,
                    id: `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    anchors: d.anchors.map((a) => ({ ...a })),
                  };
                  onChangeDrawings([...drawingsRef.current, cloned], false);
                  setSelectedId(cloned.id);
                  dragRef.current = {
                    drawingId: cloned.id,
                    anchorIdx: -1,
                    startPx: pt,
                    startAnchors: cloned.anchors.map((a) => ({ ...a })),
                    startTp: cloned.tpPrice,
                    startSl: cloned.slPrice,
                    didMove: true,
                  };
                } else {
                  dragRef.current = {
                    drawingId: d.id,
                    anchorIdx,
                    startPx: pt,
                    startAnchors: d.anchors.map((a) => ({ ...a })),
                    startTp: d.tpPrice,
                    startSl: d.slPrice,
                    didMove: false,
                  };
                }
              }
              return;
            }
          }
        }

        if (e.shiftKey) {
          e.stopPropagation();
          setMeasurePreview(null);
          const startAnchor = toAnchor(pt.x, pt.y, e.ctrlKey || e.metaKey);
          if (startAnchor) {
            setQuickMeasuring(true);
            setDraftAnchors([startAnchor]);
          }
          return;
        }

        setMeasurePreview(null);
        setSelectedId(null);
        return;
      }

      // 그리기 도구 모드 (Ctrl 누르면 임시 자석 스냅)
      e.stopPropagation();
      setMeasurePreview(null);
      const anchor = toAnchor(pt.x, pt.y, e.ctrlKey || e.metaKey);
      if (!anchor) return;

      const meta = findToolMeta(tool);
      if (!meta) return;

      if (meta.points === 'freehand') {
        setIsFreehandDrawing(true);
        setDraftAnchors([anchor]);
        return;
      }

      if (meta.points === 'polyline') {
        setDraftAnchors((prev) => [...prev, anchor]);
        return;
      }

      const nextAnchors = [...draftRef.current, anchor];
      if (nextAnchors.length >= meta.points) {
        finishDrawing(tool, nextAnchors, pt);
      } else {
        setDraftAnchors(nextAnchors);
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      ctrlDownRef.current = e.ctrlKey || e.metaKey;
      const rect = containerEl.getBoundingClientRect();
      const size = safePaneSize();
      if (!size) return;
      const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const inPlot = pt.x >= 0 && pt.y >= 0 && pt.x <= size.width && pt.y <= size.height;
      setMousePos(inPlot ? pt : null);

      if (dragRef.current) {
        e.stopPropagation();
        const drag = dragRef.current;
        let targetPt = pt;
        if (e.shiftKey) {
          const dx = Math.abs(pt.x - drag.startPx.x);
          const dy = Math.abs(pt.y - drag.startPx.y);
          targetPt = dx >= dy ? { x: pt.x, y: drag.startPx.y } : { x: drag.startPx.x, y: pt.y };
        }
        const startAnchor = toAnchor(drag.startPx.x, drag.startPx.y, false);
        const curAnchor = toAnchor(targetPt.x, targetPt.y, e.ctrlKey || e.metaKey);
        if (!startAnchor || !curAnchor) return;
        const dLogical = curAnchor.logical - startAnchor.logical;
        const dPrice = curAnchor.price - startAnchor.price;
        if (Math.hypot(pt.x - drag.startPx.x, pt.y - drag.startPx.y) > 2) {
          drag.didMove = true;
        }

        onChangeDrawings(
          drawingsRef.current.map((d) => {
            if (d.id !== drag.drawingId) return d;
            if (drag.anchorIdx === 100) {
              return { ...d, tpPrice: curAnchor.price };
            }
            if (drag.anchorIdx === 101) {
              return { ...d, slPrice: curAnchor.price };
            }
            if (drag.anchorIdx === 102) {
              return {
                ...d,
                endLogicalOffset: Math.max(6, Math.round(curAnchor.logical - d.anchors[0].logical)),
              };
            }
            if (drag.anchorIdx >= 0) {
              const updated = drag.startAnchors.map((a, idx) =>
                idx === drag.anchorIdx ? { ...curAnchor } : a
              );
              return { ...d, anchors: updated };
            }
            return {
              ...d,
              anchors: drag.startAnchors.map((a) => ({
                logical: a.logical + dLogical,
                price: a.price + dPrice,
              })),
              tpPrice: drag.startTp !== undefined ? drag.startTp + dPrice : d.tpPrice,
              slPrice: drag.startSl !== undefined ? drag.startSl + dPrice : d.slPrice,
            };
          }),
          false
        );
        return;
      }

      if (isFreehandDrawing) {
        e.stopPropagation();
        const anchor = toAnchor(pt.x, pt.y, e.ctrlKey || e.metaKey);
        if (anchor) {
          setDraftAnchors((prev) => [...prev, anchor]);
        }
        return;
      }

      if (isCursorTool(toolbarRef.current.activeTool) && inPlot && !toolbarRef.current.hideAll) {
        const hit = [...drawingsRef.current]
          .reverse()
          .find((d) => hitTestDrawing(pt.x, pt.y, d, toPixel, size.width, size.height));
        setHoveredId(hit?.id ?? null);
      } else {
        setHoveredId(null);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (dragRef.current) {
        const didMove = dragRef.current.didMove;
        dragRef.current = null;
        if (didMove) {
          onCommitHistory();
        }
        return;
      }
      if (isFreehandDrawing) {
        e.stopPropagation();
        setIsFreehandDrawing(false);
        if (draftRef.current.length >= 2) {
          const rect = containerEl.getBoundingClientRect();
          finishDrawing(toolbarRef.current.activeTool, draftRef.current, {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
        } else {
          setDraftAnchors([]);
        }
      }
    };

    const onDoubleClick = () => {
      const meta = findToolMeta(toolbarRef.current.activeTool);
      if (meta?.points === 'polyline' && draftRef.current.length >= 2) {
        finishDrawing(toolbarRef.current.activeTool, draftRef.current, mousePos ?? { x: 0, y: 0 });
      }
    };

    containerEl.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('mouseup', onMouseUp, true);
    containerEl.addEventListener('dblclick', onDoubleClick, true);

    return () => {
      containerEl.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      containerEl.removeEventListener('dblclick', onDoubleClick, true);
    };
  }, [
    containerEl,
    chart,
    toPixel,
    toAnchor,
    isFreehandDrawing,
    quickMeasuring,
    selectedId,
    mousePos,
    finishDrawing,
    onChangeDrawings,
    onCommitHistory,
  ]);

  const selectedDrawing = drawings.find((d) => d.id === selectedId);
  const cursorStyle = isCursorTool(toolbarState.activeTool)
    ? hoveredId
      ? 'pointer'
      : toolbarState.activeTool === 'cursor_arrow'
      ? 'default'
      : toolbarState.activeTool === 'cursor_dot' || toolbarState.activeTool === 'cursor_demo'
      ? 'none'
      : 'crosshair'
    : 'crosshair';

  return (
    <>
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          zIndex: 8,
          pointerEvents: 'none',
          cursor: cursorStyle,
        }}
      />

      {/* 선택된 도형 플로팅 속성 바 */}
      {selectedDrawing && !toolbarState.hideAll && (
        <div
          className="mcv-drawing-propbar"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {COLOR_PALETTE.map((col) => (
            <button
              key={col}
              className={`mcv-color-dot ${selectedDrawing.color === col ? 'active' : ''}`}
              style={{
                background: col,
                boxShadow: col === '#ffffff' ? 'inset 0 0 0 1px #ccc' : undefined,
              }}
              onClick={() =>
                onChangeDrawings(
                  drawings.map((d) => (d.id === selectedDrawing.id ? { ...d, color: col } : d))
                )
              }
              title="색상 변경"
            />
          ))}

          <div className="mcv-sep" />

          {[1, 2, 3, 4].map((w) => (
            <button
              key={w}
              className={`mcv-btn ${selectedDrawing.lineWidth === w ? 'active' : ''}`}
              style={{ padding: '0 6px', fontSize: 11 }}
              onClick={() =>
                onChangeDrawings(
                  drawings.map((d) => (d.id === selectedDrawing.id ? { ...d, lineWidth: w } : d))
                )
              }
            >
              {w}px
            </button>
          ))}

          <div className="mcv-sep" />

          <button
            className={`mcv-btn ${selectedDrawing.locked ? 'active' : ''}`}
            style={{ padding: '0 6px' }}
            onClick={() =>
              onChangeDrawings(
                drawings.map((d) =>
                  d.id === selectedDrawing.id ? { ...d, locked: !d.locked } : d
                )
              )
            }
            title="개별 잠금"
          >
            {selectedDrawing.locked ? <Lock size={14} /> : <Unlock size={14} />}
          </button>

          <button
            className="mcv-btn"
            style={{ padding: '0 6px', color: 'var(--mcv-down)' }}
            onClick={() => {
              onChangeDrawings(drawings.filter((d) => d.id !== selectedDrawing.id));
              setSelectedId(null);
            }}
            title="삭제 (Del)"
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}

      {/* 텍스트 / 메모 도구 인라인 입력 창 */}
      {pendingText && (
        <form
          onMouseDown={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            const newObj: DrawingObject = {
              id: `drw_${Date.now()}`,
              tool: pendingText.tool,
              anchors: pendingText.anchors,
              color: '#2962ff',
              lineWidth: 2,
              text: pendingText.value.trim() || '텍스트',
            };
            onChangeDrawings([...drawings, newObj]);
            setPendingText(null);
            setSelectedId(newObj.id);
            if (!toolbarState.stayInDrawingMode) onResetToCursor();
          }}
          style={{
            position: 'absolute',
            left: Math.min(pendingText.px.x, 280),
            top: Math.max(40, pendingText.px.y - 18),
            zIndex: 30,
            display: 'flex',
            gap: 4,
            padding: 4,
            background: 'var(--mcv-bg)',
            border: '1px solid var(--mcv-accent)',
            borderRadius: 6,
            boxShadow: 'var(--mcv-shadow)',
          }}
        >
          <input
            autoFocus
            value={pendingText.value}
            onChange={(e) => setPendingText({ ...pendingText, value: e.target.value })}
            placeholder="내용 입력 후 Enter..."
            style={{
              width: 180,
              padding: '4px 8px',
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: 'var(--mcv-text)',
              fontSize: 12.5,
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setPendingText(null);
            }}
          />
          <button
            type="submit"
            className="mcv-btn"
            style={{ background: 'var(--mcv-accent)', color: '#fff', height: 26, fontSize: 12 }}
          >
            확인
          </button>
        </form>
      )}
    </>
  );
};
