import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: '차트 탐색 및 일반',
    items: [
      { label: '앱 화면 새로고침 (Reload)', keys: ['F5'] },
      { label: '종목 검색 열기', keys: ['Ctrl', 'K'] },
      { label: '지표(Indicators) 메뉴 열기', keys: ['/'] },
      { label: '차트 보기 재설정 (초기화)', keys: ['Alt', 'R'] },
      { label: '스냅샷 이미지 저장', keys: ['Alt', 'S'] },
      { label: '전체 화면 전환', keys: ['Shift', 'F'] },
      { label: '알림 추가 안내', keys: ['Alt', 'A'] },
      { label: '바 리플레이 재생 / 일시정지', keys: ['Space'] },
      { label: '단축키 도움말 열기', keys: ['Ctrl', '/'] },
    ],
  },
  {
    title: '차트 이동 · 확대 · 축 스케일',
    items: [
      { label: '차트 1봉 왼쪽 / 오른쪽 이동', keys: ['←', '→'] },
      { label: '차트 크게 왼쪽 / 오른쪽 이동', keys: ['Ctrl', '← / →'] },
      { label: '차트 확대 / 축소', keys: ['Ctrl', '↑ / ↓'] },
      { label: '로그(Log) 스케일 전환', keys: ['Alt', 'L'] },
      { label: '퍼센트(%) 스케일 전환', keys: ['Alt', 'P'] },
      { label: '가격축 반전(Invert) 전환', keys: ['Alt', 'I'] },
    ],
  },
  {
    title: '드로잉 도구 및 개체 관리',
    items: [
      { label: '추세선 (Trendline)', keys: ['Alt', 'T'] },
      { label: '가로선 (Horizontal line)', keys: ['Alt', 'H'] },
      { label: '가로 반직선 (Horizontal ray)', keys: ['Alt', 'J'] },
      { label: '세로선 (Vertical line)', keys: ['Alt', 'V'] },
      { label: '교차선 (Crossline)', keys: ['Alt', 'C'] },
      { label: '피보나치 되돌림', keys: ['Alt', 'F'] },
      { label: '사각형 (Rectangle)', keys: ['Alt', 'Shift', 'R'] },
      { label: '모든 드로잉 숨기기 / 보이기', keys: ['Ctrl', 'Alt', 'H'] },
      { label: '실행 취소 / 다시 실행', keys: ['Ctrl', 'Z / Y'] },
      { label: '선택한 도형 복사 / 붙여넣기', keys: ['Ctrl', 'C / V'] },
      { label: '도형 복제 (드래그 중)', keys: ['Ctrl', 'Drag'] },
      { label: '수평 / 수직 직선 스냅', keys: ['Shift', 'Drag'] },
      { label: '임시 자석 모드 (포인트 이동 중)', keys: ['Ctrl'] },
      { label: '빠른 측정 (Measure)', keys: ['Shift', 'Click'] },
      { label: '선택 도형 삭제 / 그리기 취소', keys: ['Del', 'Esc'] },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div className="mcv-modal-backdrop" onClick={onClose}>
      <div
        className="mcv-modal"
        style={{ width: 640, maxHeight: '82vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mcv-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Keyboard size={18} color="var(--mcv-accent)" />
            <span>키보드 단축키 (MultiChartViewer)</span>
          </div>
          <button className="mcv-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--mcv-text-muted)',
                  marginBottom: 8,
                  letterSpacing: '0.03em',
                }}
              >
                {group.title}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))',
                  gap: 6,
                }}
              >
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 10px',
                      borderRadius: 5,
                      background: 'var(--mcv-bg-secondary)',
                      border: '1px solid var(--mcv-border)',
                      fontSize: 12,
                    }}
                  >
                    <span>{item.label}</span>
                    <span style={{ display: 'inline-flex', gap: 3, flexShrink: 0 }}>
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          style={{
                            padding: '2px 6px',
                            borderRadius: 4,
                            border: '1px solid var(--mcv-border)',
                            background: 'var(--mcv-bg)',
                            fontSize: 11,
                            fontWeight: 600,
                            fontFamily: 'inherit',
                          }}
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
