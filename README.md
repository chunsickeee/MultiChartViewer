# MultiChartViewer

**MultiChartViewer**는 Apache 2.0 오픈소스 차트 라이브러리인 `lightweight-charts`를 기반으로 싱글 차트(`1×1`) 및 멀티 레이아웃(`1×2`, `2×1`, `2×2`, `2×3`)과 **Binance 공개 API (REST + Combined WebSocket)**, **Yahoo Finance**를 연동한 **Electron PC 데스크톱 차트 애플리케이션**입니다.

---

## 주요 기능

- **멀티 레이아웃 & 동기화**: `1×1`, `1×2`, `2×1`, `2×2`, `2×3` 분할 뷰, 차트 간 십자선 및 타임프레임 동기화
- **차트 스타일 전환**: `Bars`, `Candles`, `Hollow candles`, `Line`, `Line with markers`, `Step line`, `Area`, `Baseline`, `Columns`, `Heikin Ashi`
- **보조지표 & 드로잉 도구**: 이동평균선(`MA 5/20/60/120`), 볼린저 밴드(`BB`), 일목균형표(`Ichimoku Cloud`), `RSI (14)`, `ADX / DMI (14)`, 거래량, 추세선/피보나치/텍스트/자석 모드 등 드로잉 툴바
- **관심종목(Watchlist) & 실시간 시세**: Binance 전체 심볼 카탈로그 디스크 캐시 검색, 사용자 섹션 추가·이름 변경·접기·드래그 정렬, WebSocket 실시간 등락 틱 플래시
- **가격 알림(Alerts) & 시스템 트레이**: 목표가 교차 실시간 감지, Windows 시스템 알림 발송, 미확인 로그 레드닷 배지, 최소화/닫기 시 시스템 트레이 상주
- **로컬 캔들 캐싱 및 포터블 저장**: `userData`(`MultiChartViewer-Data`)에 과거 봉(시간 구간별 분할 저장)·카탈로그·설정·워크스페이스 상태 증분 캐싱
- **데이터 상태 표시**: 각 차트 상단 배지로 `Open`(실시간) / `Offline`(서버 연결 실패, 저장된 과거 데이터 표시·자동 재시도) / `Demo`(시뮬레이션 데이터) 구분. 가격 알림은 실시간 시세에서만 동작하며, 데모·캐시 데이터는 알림과 캐시에 사용되지 않습니다.
- **인앱 업데이트 지원**: GitHub Releases 기반 새 버전 확인·다운로드, SHA-256 체크섬 검증, 적용 실패 시 이전 버전 자동 복원(롤백), 기존 `MultiChartViewer-Data` 유지

---

## 다운로드 및 실행 방법 (Windows 무설치)

1. [GitHub Releases](https://github.com/chunsickeee/MultiChartViewer/releases) 페이지에서 최신 버전의 `MultiChartViewer-*-portable.zip` 파일을 다운로드합니다.
2. 원하는 폴더에 압축을 해제한 뒤 `MultiChartViewer.exe`를 실행합니다. (별도 설치 과정 없이 바로 실행됩니다.)
3. 관심종목, 드로잉, 차트 설정, 캔들 캐시 등 모든 사용자 데이터는 실행 파일과 같은 폴더의 `MultiChartViewer-Data/`에 저장되므로 폴더째 이동하거나 백업할 수 있습니다.
4. 새 버전이 출시되면 앱 우측 상단 **설정(⚙) → 업데이트** 탭(또는 상단 업데이트 배지)에서 다운로드 및 재시작으로 기존 데이터를 유지한 채 업데이트할 수 있습니다.

---

## 데이터 저장 위치

| 경로 (`MultiChartViewer-Data/` 기준) | 내용 |
| --- | --- |
| `state/*.json` | 관심종목, 레이아웃, 드로잉, 알림, 차트 설정 등 워크스페이스 상태 |
| `candle-cache/<소스>__<심볼>__<타임프레임>/` | 과거 봉 캐시 (`meta.json` + 구간별 `c<번호>.json`) |
| `kis-config.json` | KIS API 키 (Windows DPAPI로 암호화 저장, 다른 PC로 복사 시 재입력 필요) |
| `update.log` | 인앱 업데이트 적용/롤백 기록 |

KIS API 키는 설정 화면 대신 실행 파일과 같은 폴더의 `.env` 파일로도 지정할 수 있습니다 (`.env.example` 참고).

---

## 개발

```bash
npm ci
npm run dev:electron   # Vite + Electron 개발 실행 (브라우저 단독 실행은 지원하지 않음)
npm test               # 단위 테스트 (vitest)
npm run dist           # Windows 포터블 패키지 빌드
```

릴리즈는 `package.json`의 `version`과 동일한 `v<버전>` 태그를 push하면 GitHub Actions가 테스트·빌드 후 `.zip`과 `.zip.sha256`을 업로드합니다. 태그와 버전이 다르면 워크플로가 실패합니다. 인앱 업데이터는 체크섬 파일(또는 GitHub 자산 digest)이 없는 릴리즈는 설치하지 않습니다.

---

## 면책 조항 및 라이선스 고지 (Disclaimer & Notice)

- **독립 프로젝트 고지**: **MultiChartViewer**는 TradingView와 제휴, 후원, 승인 또는 공식적인 관련이 없는 개인/오픈소스 데스크톱 차트 프로젝트입니다. UI 구성은 일반적인 금융 차트 도구의 작업 흐름을 참고하여 자체 구현되었으며, 외부 서비스의 유료 기능이나 비공개 API를 우회·복제하지 않습니다.
- **오픈소스 라이브러리**: 차트 렌더링 엔진으로 TradingView가 **Apache License 2.0**으로 공개한 `lightweight-charts`를 사용하며, Electron, React, Lucide Icons 등의 오픈소스 패키지를 포함합니다.
- **데이터 및 투자 면책**: 본 애플리케이션은 **Binance 공개 시세 API** 및 **Yahoo Finance / Naver 공개 시세·검색 엔드포인트**를 통해 조회한 시세 정보를 시각화할 뿐, 어떠한 투자 조언·매매 권유도 제공하지 않습니다. 시세 지연, 네트워크 오류 또는 소프트웨어 오작동으로 인해 발생하는 결과에 대해 작성자는 책임을 지지 않습니다.
- **제3자 상표 및 아이콘**: 앱 내에 표시되는 각 암호화폐·거래소·기업 심볼 로고는 CoinCap Assets 및 [Elbstream / Parqet Logo API](https://elbstream.com) 등을 통해 조회되며, 해당 상표권과 저작권은 각 원권리자에게 귀속됩니다.
