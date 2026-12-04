import React, { useEffect, useId, useState } from 'react';
import { SymbolInfo } from '../types/chart';

interface SymbolIconProps {
  symbolInfo: SymbolInfo;
  size?: number;
}

const FALLBACK_PALETTE = [
  '#2962ff',
  '#089981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#ef4444',
  '#10b981',
];

const SVG_FONT_FAMILY =
  "'Inter', 'Noto Sans KR', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

function extractBaseAsset(symbol: string): string {
  return symbol.replace(/(USDT|BUSD|USDC|BTC|ETH)$/i, '').toUpperCase() || symbol.toUpperCase();
}

function hashColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

/**
 * Renders circular SVG artwork inset cleanly inside `[1, 31]` of a `32x32` viewBox
 * without CSS `border-radius` clipping, preventing jagged perimeter artifacts on small icons.
 */
const SvgCircleIcon: React.FC<{ size: number; children: React.ReactNode }> = ({
  size,
  children,
}) => (
  <svg
    viewBox="0 0 32 32"
    width={size}
    height={size}
    shapeRendering="geometricPrecision"
    style={{
      width: size,
      height: size,
      flexShrink: 0,
      display: 'block',
    }}
  >
    <g transform="translate(1 1) scale(0.9375)">{children}</g>
  </svg>
);

function renderBuiltinLogo(
  symbolInfo: SymbolInfo,
  size: number,
  solGradId: string,
): React.ReactNode | null {
  const key =
    symbolInfo.source === 'BINANCE'
      ? extractBaseAsset(symbolInfo.symbol)
      : symbolInfo.source === 'YAHOO_KR'
      ? symbolInfo.displaySymbol.toUpperCase()
      : symbolInfo.symbol.toUpperCase();

  switch (key) {
    // ── Binance Crypto ──────────────────────────────────────
    case 'BTC':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#F7931A" />
          <path
            d="M21.9 14.1c.3-2-1.2-3.1-3.3-3.8l.7-2.7-1.6-.4-.7 2.6-1.3-.3.7-2.6-1.6-.4-.7 2.7-1-.2-2.2-.6-.4 1.7s1.2.3 1.2.3c.6.2.8.6.7 1l-.7 3-.9 3.6c-.1.3-.4.6-.9.5l-1.2-.3-.8 1.8 2.1.5 1.1.3-.7 2.7 1.6.4.7-2.7 1.3.3-.7 2.7 1.6.4.7-2.7c2.8.5 4.9.3 5.8-2.2.7-2-.1-3.2-1.5-3.9 1-.3 1.8-1 2-2.5zm-3.6 5c-.5 2-3.9.9-5 .6l.9-3.6c1.1.3 4.6.8 4.1 3zm.5-5.1c-.5 1.8-3.3.9-4.2.7l.8-3.2c.9.2 3.9.7 3.4 2.5z"
            fill="#fff"
          />
        </SvgCircleIcon>
      );
    case 'ETH':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#627EEA" />
          <path d="M16 5.5v7.7l6.5 2.9L16 5.5z" fill="rgba(255,255,255,0.65)" />
          <path d="M16 5.5L9.5 16.1l6.5-2.9V5.5z" fill="#fff" />
          <path d="M16 21.1v5.4l6.5-9-6.5 3.6z" fill="rgba(255,255,255,0.65)" />
          <path d="M16 26.5v-5.4l-6.5-3.6 6.5 9z" fill="#fff" />
          <path d="M16 19.9l6.5-3.8L16 13.2v6.7z" fill="rgba(255,255,255,0.4)" />
          <path d="M9.5 16.1l6.5 3.8v-6.7l-6.5 2.9z" fill="rgba(255,255,255,0.85)" />
        </SvgCircleIcon>
      );
    case 'SOL':
      return (
        <SvgCircleIcon size={size}>
          <defs>
            <linearGradient id={solGradId} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#00FFA3" />
              <stop offset="100%" stopColor="#DC1FFF" />
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="16" fill="#111827" />
          <path
            d="M9.5 20.5h11l2-2.2h-11l-2 2.2zm0-7.8l2-2.2h11l-2 2.2h-11zm13 3.9h-11l-2 2.2h11l2-2.2z"
            fill={`url(#${solGradId})`}
          />
        </SvgCircleIcon>
      );
    case 'XRP':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#23292F" />
          <path
            d="M21.8 9h2.6l-5.3 5.2a4.4 4.4 0 0 1-6.2 0L7.6 9h2.6l4 3.9a2.5 2.5 0 0 0 3.6 0L21.8 9zm-11.6 14H7.6l5.3-5.2a4.4 4.4 0 0 1 6.2 0l5.3 5.2h-2.6l-4-3.9a2.5 2.5 0 0 0-3.6 0L10.2 23z"
            fill="#fff"
          />
        </SvgCircleIcon>
      );
    case 'BNB':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#F3BA2F" />
          <path
            d="M12.1 14.4L16 10.5l3.9 3.9 2.3-2.3L16 6l-6.2 6.1 2.3 2.3zM6 16l2.3-2.3 2.3 2.3-2.3 2.3L6 16zm6.1 1.6L16 21.5l3.9-3.9 2.3 2.3L16 26l-6.2-6.1 2.3-2.3zm9.3-1.6l2.3-2.3L26 16l-2.3 2.3-2.3-2.3zM18.3 16L16 13.7 13.7 16 16 18.3 18.3 16z"
            fill="#fff"
          />
        </SvgCircleIcon>
      );
    case 'DOGE':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#C2A633" />
          <path
            d="M11 9.5h5.2c4.2 0 6.8 2.5 6.8 6.5s-2.6 6.5-6.8 6.5H11V9.5zm2.8 2.4v8.2h2.3c2.4 0 4-1.5 4-4.1s-1.6-4.1-4-4.1h-2.3z"
            fill="#fff"
          />
          <rect x="9.5" y="15" width="7.5" height="2" fill="#fff" />
        </SvgCircleIcon>
      );

    // ── US Stocks (KIS_US) ──────────────────────────────────
    case 'AAPL':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#1D1D1F" />
          <path
            d="M19.8 16.7c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8s-1.6-.8-2.7-.7c-1.4 0-2.7.8-3.4 2-1.5 2.5-.4 6.2 1 8.3.7 1 1.5 2.1 2.6 2.1 1-.1 1.4-.7 2.7-.7 1.2 0 1.6.7 2.7.7 1.1 0 1.8-1 2.5-2 .8-1.1 1.1-2.2 1.1-2.3 0 0-2.2-.8-2.2-3.3zm-2.1-6.2c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2z"
            fill="#fff"
          />
        </SvgCircleIcon>
      );
    case 'TSLA':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#E31937" />
          <path
            d="M16 25l2.2-12.3c2.1 0 2.8.2 2.9 1.2 0 0 1.4-.5 2.2-1.6-2.9-1.3-5.8-1.4-5.8-1.4L16 12.7l-1.5-1.8s-2.9.1-5.8 1.4c.8 1.1 2.2 1.6 2.2 1.6.1-1 .8-1.2 2.9-1.2L16 25zm0-15.6c2.6 0 5.5.4 7.7 1.4l.8-1.4C22 8.2 18.9 7.8 16 7.8s-6 .4-8.5 1.6l.8 1.4c2.2-1 5.1-1.4 7.7-1.4z"
            fill="#fff"
          />
        </SvgCircleIcon>
      );
    case 'NVDA':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#76B900" />
          <path
            d="M15.4 10.2v-1.7c3.6.3 6.7 2.7 7.8 6.4-.8 2.4-2.7 4.4-5.1 5.3v-1.5c1.5-.7 2.7-2 3.3-3.7-.7-2.2-2.9-3.9-6-4.8zm0 3.3c1.9.6 3.3 1.9 3.8 3.5-.4 1-1.2 1.9-2.2 2.4v-1.6c.4-.3.7-.7.8-1.1-.4-.9-1.3-1.6-2.4-1.9v-1.3zm-1.4-3.3v1.3c-2.6.8-4.5 2.7-5 5.1.8 2.4 2.7 4.2 5 4.8v1.5c-3.3-.7-5.9-3.1-6.8-6.4.9-3.6 3.5-5.9 6.8-6.3z"
            fill="#fff"
          />
        </SvgCircleIcon>
      );
    case 'MSFT':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#1F2937" />
          <rect x="8.5" y="8.5" width="6.8" height="6.8" fill="#F25022" />
          <rect x="16.7" y="8.5" width="6.8" height="6.8" fill="#7FBA00" />
          <rect x="8.5" y="16.7" width="6.8" height="6.8" fill="#00A4EF" />
          <rect x="16.7" y="16.7" width="6.8" height="6.8" fill="#FFB900" />
        </SvgCircleIcon>
      );
    case 'AMZN':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#232F3E" />
          <text
            x="16"
            y="18.5"
            textAnchor="middle"
            fill="#fff"
            fontSize="16"
            fontWeight="700"
            fontFamily={SVG_FONT_FAMILY}
          >
            a
          </text>
          <path d="M9.5 21.8c4 2.5 9.2 2.5 13 .2" stroke="#FF9900" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M21 20.8l2 .8-.7 2" stroke="#FF9900" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </SvgCircleIcon>
      );
    case 'QQQ':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#0033A0" />
          <text
            x="16"
            y="16.4"
            dominantBaseline="central"
            textAnchor="middle"
            fill="#fff"
            fontSize="10.5"
            fontWeight="700"
            fontFamily={SVG_FONT_FAMILY}
          >
            QQQ
          </text>
        </SvgCircleIcon>
      );
    case 'SPY':
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#0F766E" />
          <text
            x="16"
            y="16.4"
            dominantBaseline="central"
            textAnchor="middle"
            fill="#fff"
            fontSize="10.5"
            fontWeight="700"
            fontFamily={SVG_FONT_FAMILY}
          >
            SPY
          </text>
        </SvgCircleIcon>
      );

    // ── Korean Stocks (KIS) ─────────────────────────────────
    case '005930': // 삼성전자
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#1428A0" />
          <ellipse cx="16" cy="16" rx="11.5" ry="6.2" transform="rotate(-12 16 16)" fill="none" stroke="#fff" strokeWidth="1.4" />
          <text
            x="16"
            y="16.5"
            dominantBaseline="central"
            textAnchor="middle"
            fill="#fff"
            fontSize="9"
            fontWeight="700"
            fontFamily={SVG_FONT_FAMILY}
          >
            삼성
          </text>
        </SvgCircleIcon>
      );
    case '000660': // SK하이닉스
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#EA002C" />
          <path d="M19 8.5c2 0 3.5 1.3 3.5 3.1 0 1.4-1.1 2.4-2.5 2.7l-2.6.5 1.6-6.3z" fill="#FF7A00" />
          <text
            x="15.5"
            y="16.8"
            dominantBaseline="central"
            textAnchor="middle"
            fill="#fff"
            fontSize="11.5"
            fontWeight="700"
            fontFamily={SVG_FONT_FAMILY}
          >
            SK
          </text>
        </SvgCircleIcon>
      );
    case '005380': // 현대차
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#002C5F" />
          <ellipse cx="16" cy="16" rx="11" ry="6.8" fill="none" stroke="#fff" strokeWidth="1.5" />
          <path d="M12.5 11.5l-2 9h2.2l.8-3.6h4.2l-.8 3.6h2.2l2-9h-2.2l-.7 3.3h-4.2l.7-3.3h-2.2z" fill="#fff" />
        </SvgCircleIcon>
      );
    case '035420': // NAVER
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#03C75A" />
          <path d="M18.6 16.5L13.2 9H9v14h4.4v-7.5L18.8 23H23V9h-4.4v7.5z" fill="#fff" />
        </SvgCircleIcon>
      );
    case '035720': // 카카오
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#FEE500" />
          <ellipse cx="16" cy="15" rx="9" ry="7" fill="#3C1E1E" />
          <path d="M12 20.5l-1.5 3.5 4.2-2.3z" fill="#3C1E1E" />
        </SvgCircleIcon>
      );
    case '373220': // LG에너지솔루션
      return (
        <SvgCircleIcon size={size}>
          <circle cx="16" cy="16" r="16" fill="#A50034" />
          <text
            x="16"
            y="16.4"
            dominantBaseline="central"
            textAnchor="middle"
            fill="#fff"
            fontSize="11.5"
            fontWeight="700"
            fontFamily={SVG_FONT_FAMILY}
          >
            LG
          </text>
        </SvgCircleIcon>
      );
    default:
      return null;
  }
}

function getExternalIconUrl(symbolInfo: SymbolInfo): string | null {
  if (symbolInfo.source === 'BINANCE') {
    const base = extractBaseAsset(symbolInfo.symbol).toLowerCase();
    return `https://assets.coincap.io/assets/icons/${base}@2x.png`;
  }
  if (
    (symbolInfo.source === 'KIS_US' || symbolInfo.source === 'YAHOO_US') &&
    !symbolInfo.symbol.startsWith('^')
  ) {
    return `https://assets.parqet.com/logos/symbol/${symbolInfo.symbol.toUpperCase()}?format=png`;
  }
  if (symbolInfo.source === 'YAHOO_KR') {
    return `https://assets.parqet.com/logos/symbol/${symbolInfo.symbol.toUpperCase()}?format=png`;
  }
  if (symbolInfo.source === 'KIS') {
    return `https://assets.parqet.com/logos/symbol/${symbolInfo.symbol.toUpperCase()}.KS?format=png`;
  }
  return null;
}

export const SymbolIcon: React.FC<SymbolIconProps> = ({ symbolInfo, size = 20 }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const rawId = useId();
  const solGradId = `sol-g-${rawId.replace(/:/g, '')}`;

  useEffect(() => {
    setImgFailed(false);
  }, [symbolInfo.symbol, symbolInfo.source]);

  const builtin = renderBuiltinLogo(symbolInfo, size, solGradId);
  if (builtin) return <>{builtin}</>;

  const cdnUrl = !imgFailed ? getExternalIconUrl(symbolInfo) : null;
  if (cdnUrl) {
    // Feather the outer perimeter radially so downscaled PNG icons share the smooth SVG edge
    const smoothMask = 'radial-gradient(closest-side, #000 89%, rgba(0, 0, 0, 0) 97%)';
    return (
      <img
        src={cdnUrl}
        alt={symbolInfo.displaySymbol}
        width={size}
        height={size}
        onError={() => setImgFailed(true)}
        style={{
          width: size,
          height: size,
          objectFit: 'cover',
          flexShrink: 0,
          display: 'block',
          WebkitMaskImage: smoothMask,
          maskImage: smoothMask,
        }}
      />
    );
  }

  const label =
    symbolInfo.source === 'KIS' || symbolInfo.source === 'YAHOO_KR'
      ? (symbolInfo.name || symbolInfo.displaySymbol).slice(0, 2)
      : symbolInfo.source === 'BINANCE'
      ? extractBaseAsset(symbolInfo.symbol).slice(0, 2)
      : symbolInfo.displaySymbol.replace(/^\^/, '').slice(0, 2);

  return (
    <SvgCircleIcon size={size}>
      <circle cx="16" cy="16" r="16" fill={hashColor(`${symbolInfo.source}:${symbolInfo.symbol}`)} />
      <text
        x="16"
        y="16.5"
        dominantBaseline="central"
        textAnchor="middle"
        fill="#fff"
        fontSize="13.5"
        fontWeight="700"
        fontFamily={SVG_FONT_FAMILY}
      >
        {label}
      </text>
    </SvgCircleIcon>
  );
};
