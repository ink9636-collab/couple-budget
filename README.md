# SSpay (couple-budget)

성원 님과 소영 님이 함께 쓰는 **월간 현금흐름·자산 관리 가계부** PWA. v1.1.4.

- 순수 HTML/CSS/JS 단일 화면 (프레임워크 없음, 빌드 없음)
- 로그인 전에는 `localStorage`에, 로그인하면 Firebase Firestore `budgets/couple-main`에 저장
- Google 로그인 + 이메일/비밀번호 로그인·회원가입 지원

## 실행

```bash
cd work/couple-budget-repo
python3 -m http.server 8811 --bind 127.0.0.1
# http://127.0.0.1:8811/
```

GitHub Pages 등 정적 호스팅에 폴더를 그대로 올리면 되고, 아이폰 사파리에서 열어 **홈 화면에 추가**하면 앱처럼 실행된다(서비스 워커).

## 파일

| 파일 | 설명 |
| --- | --- |
| `index.html` | 화면 뼈대(헤더·본문·탭바·시트 루트) |
| `styles.css` | Plab(fitlog v5) 디자인 시스템 토큰과 컴포넌트 |
| `app.js` | 상태·계산·렌더·시트·이벤트·Firestore 동기화 |
| `sw.js` | 서비스 워커(화면 네트워크 우선, 자산 캐시) |
| `manifest.webmanifest` | PWA 매니페스트 |
| `assets/app-icon*.png` | 앱 아이콘(192·512·maskable·180) — 흰 바탕 + 검정 심볼 |
| `assets/budget-mark.png` | 상단 헤더용 투명 배경 로고 |
| `assets/PretendardVariable.woff2` | 오프라인에서도 쓰는 본문 서체 |
| `firestore.rules.example` | 배포해야 하는 Firestore 규칙 예시 |

## 화면 (v1.1.1 · 4개 탭)

1. **홈** — 이번 달 남은 돈(수입 − 고정비 − 변동비 − 저축·투자), 수입/지출/저축률, 4대 축 비중(수입·고정비·변동비·저축·투자), 이번 달 변동비 요약, 대출·순자산 요약
2. **수입·고정** — 수입(성원/소영/공동 태그), 고정비(**기본 생활비 포함**), 항목마다 세부 내역 한 줄, 전월 고정비 불러오기
3. **변동·자산** — 변동비(생활비를 넘긴 만큼 `생활비 추가`로 기록), 저축·투자, 순자산(총자산−총부채), 대출별 잔액·월 상환액, 자산
4. **분석** — 이번 달 요약(지난달 대비), 최근 4개월 수입·지출·저축 SVG 차트, 이번 달 지출 구성(고정비·변동비·저축·투자 + 변동비 중 생활비 추가 비중), 순자산·대출 현황

> v1.1.0에서 `생활비` 탭은 없어졌다. 기본 생활비는 `수입·고정`의 고정비 항목 하나로 두고, 그 달에 넘긴 만큼만 `변동·자산`의 변동비(`생활비 추가`)로 적는다.
>
> v1.1.1에서 고정비는 **납부 체크·진행률 없이 매달 자동으로 나가는 금액을 적는 목록**이 됐다. 수입·고정비·변동비·저축 항목 모두 `세부 내역`을 넣을 수 있고, 항목 이름 아래 회색 한 줄로 보인다(예: `집주인 계좌로 자동이체`, `통신비 · 보험 · 구독`).

## 데이터 구조 (`localStorage: coupleBudget.state.v1`)

```json
{
  "v": 1,
  "meta": { "updatedAt": 1764550000000, "sample": true },
  "net": {
    "debts":  [{ "id": "...", "name": "신용대출", "balance": 18400000, "monthly": 617000, "rate": 5.4 }],
    "assets": [{ "id": "...", "name": "예금", "amount": 14500000, "kind": "deposit" }]
  },
  "months": {
    "2026-12": {
      "budget": 1200000,
      "memo": "치과 치료 32만 원이 예정에 없었어요",
      "incomes":  [{ "id": "...", "name": "성원 월급", "amount": 4820000, "owner": "me", "kind": "salary", "memo": "플랩풋볼 급여 · 25일 입금" }],
      "fixed":    [{ "id": "...", "name": "월세", "amount": 900000, "cat": "housing", "owner": "joint", "memo": "집주인 계좌로 자동이체" }],
      "living":   [{ "id": "...", "name": "이마트 장보기", "amount": 214600, "cat": "food", "owner": "wife", "note": "" }],
      "variable": [{ "id": "...", "name": "부모님 생신", "amount": 300000, "cat": "family", "memo": "현금 · 직접 전달" }],
      "savings":  [{ "id": "...", "name": "적금", "amount": 500000, "kind": "save", "owner": "me", "memo": "우리은행 적금 · 5일" }]
    }
  }
}
```

- `owner`: `me`(성원) · `wife`(소영, 예전 데이터의 `아내`도 같게 읽는다) · `joint`(공동)
- 월을 새로 넘기면 그 달이 자동 생성된다(고정비는 `전월 고정비 불러오기` 버튼으로 복사).
- 대출·자산은 월과 무관한 현재 잔액이다.
- 계산: 남은 돈 = 수입 − (고정비 + 변동비 + 저축·투자), 저축률 = 저축·투자 ÷ 수입, 순자산 = 자산 − 대출 잔액.
- **v1.1.0 마이그레이션**: 예전 달에 남아 있던 `living` 배열 항목은 읽을 때 `fixed`로 옮기고(`cat: "living"`), `living`은 빈 배열로 정리한다. 금액·이름은 그대로 보존된다. `budget`·`memo` 값도 저장된 그대로 둔다(화면에서 쓰지 않음).
- **v1.1.1**: 항목마다 `memo`(세부 내역, 40자)를 저장·표시한다. 예전 데이터의 `paid`는 `normalize()`가 그대로 보존하지만 화면에는 그리지 않는다.

## 동기화

- 로그인(Google 또는 이메일) → `budgets/couple-main` 문서의 `payload`(JSON 문자열)·`updatedAt`·`updatedBy`를 읽고 쓴다.
- 변경은 900ms 디바운스로 저장하고, `onSnapshot`으로 배우자 기기의 변경을 즉시 반영한다.
- 충돌은 **마지막 저장 우선**(updatedAt 비교)이며, 오프라인이면 localStorage에 쌓아 두고 연결되면 다시 저장한다.
- 로그아웃해도 이 기기의 기록은 남는다.
- **예시 데이터 보호**: 샘플은 `updatedAt = 0`이고 클라우드로 올리지 않는다. 새 기기에서 로그인하면 클라우드 가계부를 먼저 불러오므로, 샘플이 실제 기록을 덮어쓰지 않는다. 로그인 상태에서 `예시 데이터 비우기`를 누르면 클라우드에 가계부가 있으면 그것을 불러온다.
- **예시 데이터 다시 넣기**(v1.0.1): 설정 › 데이터. 실제 기록이 있으면 버튼을 두 번 눌러 확인하고, 완전히 빈 가계부이거나 이미 예시 데이터일 때는 한 번에 넣는다. 로그인 상태에서는 먼저 클라우드 가계부를 확인해 기록이 있으면 덮지 않는다.

## Firebase 설정 (배포 전에 필요)

프로젝트: `fitlog-sante` (핏로그와 같은 프로젝트, 서울 리전). 웹 설정은 `work/fitlog-firebase-config.json`과 동일하게 `app.js`의 `FB_CFG`에 들어 있다.

1. **Authentication › Sign-in method › 이메일/비밀번호 사용 설정** — 지금은 Google만 켜져 있어 이메일 로그인 시 `auth/operation-not-allowed`가 난다.
2. **Authentication › Settings › 승인된 도메인** — 배포 도메인 추가. `ink9636-collab.github.io`는 이미 등록돼 있으므로 GitHub Pages(`https://ink9636-collab.github.io/couple-budget/`)로 올리면 그대로 동작한다.
3. **Firestore 규칙** — 현재 배포된 규칙은 `users/{userId}`만 허용해서 `budgets/couple-main`은 **권한 거부**된다. 아래를 추가해야 동기화가 켜진다(`firestore.rules.example`).

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null
        && request.auth.uid == userId
        && request.auth.token.email == 'ink9636@gmail.com';
    }
    // 부부 공유 가계부 — 두 사람 이메일만 허용
    match /budgets/couple-main {
      allow read, write: if request.auth != null
        && request.auth.token.email in ['ink9636@gmail.com', '아내분이메일@example.com'];
    }
  }
}
```

- 이메일/비밀번호 가입을 켜면 프로젝트에 누구나 계정을 만들 수 있으므로, 위처럼 **이메일 allowlist**로 묶는 것이 안전하다. 아내분 이메일을 넣고 배포하면 된다.
- 규칙을 넓게(`request.auth != null`) 두면 로그인한 아무 계정이나 가계부를 읽을 수 있으니 권장하지 않는다.

## Google 로그인 (v1.1.3 · iOS Safari)

iOS Safari는 ITP 때문에 `signInWithRedirect`로 돌아오면 로그인 세션이 끊기는 경우가 있다. 그래서 v1.1.3은 **팝업을 먼저 시도**한다.

- 설정 시트를 열 때 `Cloud.ensure()`로 동기화 모듈을 미리 불러 둔다(`prewarmCloud`). 사용자가 `Google로 로그인`을 누른 그 클릭 제스처 안에서 곧바로 `signInWithPopup`이 실행된다.
- `doGoogle()`은 모바일·홈 화면 앱(standalone) 여부와 상관없이 `signInWithPopup(provider)`를 먼저 호출하고, provider에 `prompt: 'select_account'`를 준다.
- 팝업 자체를 띄울 수 없을 때(`auth/popup-blocked`, `auth/operation-not-supported-in-this-environment`, `auth/web-storage-unsupported`)만 `signInWithRedirect`로 폴백하고, 시트에 "Google 화면으로 이동해요" 안내를 띄운다.
- `Cloud.ensure()`에서 `auth.getRedirectResult()`가 오류를 내면 `authMessage()`로 풀어 `showAuthError()`(시트 안 오류 문구, 시트가 닫혀 있으면 토스트)로 알린다.

## 홈 순자산 카드 (v1.1.4)

홈 탭의 순자산 카드는 **기본이 `대출 제외`**다. 대출 잔액에 가려지는 총 자산이 먼저 보이게 하려는 것이다.

- 기본(`ui.includeDebt === false`): 제목 `순자산`, 부제 `대출 제외 기준 · 대출 N건`, 본문에는 **`총 자산` 한 줄**(보유 자산 합계)만 크게 보여 준다.
- 카드 헤더의 **`대출 포함`** 알약 버튼(`data-act="toggleDebt"`, `aria-pressed`)을 누르면 `대출 포함 중`으로 바뀌고 **`총 자산`·`총 부채`·`순자산`** 세 줄과 부제 `대출 포함 · 월 상환 …원`이 함께 나온다.
- 토글은 화면 표시만 바꾸고 저장 데이터(자산·대출)는 건드리지 않는다. 새로 열면 항상 `대출 제외`로 시작한다.
- `변동·자산` 탭과 `분석` 탭의 순자산·대출 상세는 그대로다.

## 로그인 상태 깜빡임 제거 (v1.1.4)

- `boot()`이 이제 **지연 없이 바로 `Cloud.ensure()`**를 부른다. 예전에는 800ms 뒤에 `firebase:authUser:` 키가 있을 때만 불러와서, 앱을 열자마자 설정을 누르면 로그인 폼이 잠깐 보였다가 계정 카드로 바뀌었다.
- 설정 시트는 `Cloud.status === 'loading'`이고 아직 사용자가 정해지지 않았을 때 로그인 폼 대신 **`로그인 상태 확인 중…`**을 보여 준다. `onAuthStateChanged`가 오면 계정 카드 또는 로그인 폼으로 바로 갱신된다.

## 검증 (2026-12-01 · v1.1.4)

- esprima로 `app.js`·`sw.js` 문법 검증 통과(this 환경에 node 없음), `manifest.webmanifest` JSON 유효
- Playwright(iPhone UA 390×844) 검증 36건 전부 통과 — `work/sspay-v114-test/test_v114.py`
  - 홈: 기본 제목 `순자산`·부제 `대출 제외 기준 · 대출 2건`·`총 자산` 한 줄(15,500,000원, 대출 제외) / 토글 켜면 `총 자산`·`총 부채`(−7,500,000원)·`순자산`(8,000,000원)과 `대출 포함 · 월 상환 590,000원` / 두 번 누르면 원상 복구 / 토글해도 스크롤 위치·저장 데이터 그대로 / `변동·자산` 탭 상세 유지
  - 설정: 로딩 중 `로그인 상태 확인 중…`만 보이고 로그인 폼 0회(미로그인·로그인 사용자 모두), 로그인 사용자는 계정 카드로 바로 / 저장된 세션이 없어도 boot 직후(약 0.1초) SDK 요청 시작
  - 실제 Firebase SDK(10.12.5): 초기화 완료, 콘솔·페이지 에러 0건, 캐시 `couple-budget-v1.1.4`, 캐시된 자산은 모두 `?v=7`, 설정 하단 `SSpay v1.1.4`
- 스크린샷: `downloads/SSpay-v114-home-nodebt.png`(대출 제외), `downloads/SSpay-v114-home-withdebt.png`(대출 포함), `downloads/SSpay-v114-card-*.png`, `downloads/SSpay-v114-settings-checking.png`

## 예전 검증 (2026-12-01 · v1.1.3)

- esprima로 `app.js`·`sw.js` 문법 검증 통과(this 환경에 node 없음), `manifest.webmanifest` JSON 유효
- Firebase SDK를 스텁으로 바꾼 Playwright(iPhone UA 390×844) 검증 22건 통과: 설정 시트를 열면 프리웜 완료(`Cloud.auth` 존재) → 클릭 시 `signInWithPopup`(provider `google.com`, `prompt: select_account`)만 호출, 리다이렉트 0건 / `popup-blocked`·`operation-not-supported`일 때만 리다이렉트 폴백 + 안내 문구 / 창을 닫으면 폴백 없이 "로그인 창이 닫혔어요" / `getRedirectResult` 오류는 시트 안·토스트로 안내
- 실제 Firebase SDK(10.12.5)로: 초기화·프리웜 완료, 클릭 시 클릭 제스처가 살아 있는 채 `signInWithPopup` 호출(클릭 중 SDK 추가 다운로드 0건), 콘솔·페이지 에러 0건, 캐시 `couple-budget-v1.1.3`
- 설정 하단 `SSpay v1.1.3` 표시, 390×844에서 시트 레이아웃 넘침 없음

## 예전 검증 (v1.1.1 · 2026-12-01)

- `node v20.18.0 --check app.js` · `node --check sw.js` 통과(문법 오류 0건)
- Playwright iPhone 뷰포트 390×844(로컬·라이브): `수입·고정` 탭에 납부 체크박스 0개·진행률 바 0개·"납부" 문구 0건, 고정비 부제 `월 자동이체 합계 …원`
- 세부 내역: 예시 데이터의 고정비 7건·수입 2건·변동비 4건·저축 3건이 이름 아래 회색 줄로 표시, 수정 시트에 기존 값이 채워지고, 새 항목 추가·수정·새로고침 후 유지 확인
- 레거시 데이터(`paid: true`, `memo` 없음) 주입: 체크 미표시, `paid` 보존, `memo` 빈 문자열로 정규화, 오류 0건
- 320×568 / 375×667 / 390×844 / 430×932 × 4탭 = 16조합 가로 넘침 없음, 콘솔·페이지 에러 0건
- 서비스워커 등록·캐시 `couple-budget-v1.1.1` 확인, 설정 하단 `SSpay v1.1.1`

## 예전 검증 (v1.1.0)

- `node v20.18.0 --check app.js` · `node --check sw.js` 통과(문법 오류 0건)
- Playwright iPhone 뷰포트 390×844에서 4개 탭(홈·수입·고정·변동·자산·분석) 전환·항목 추가/수정·차트 렌더링 확인, 콘솔 에러 0건
- 분석 탭: 최근 4개월 SVG 차트(수입 · 고정비+변동비 스택 · 저축·투자), 이번 달 지출 구성, 변동비 중 생활비 추가 비율, 순자산·대출 요약
- 예시 데이터를 최근 4개월치로 확장(기본 생활비는 고정비, 생활비 추가는 변동비)
- 예전 `living` 데이터가 있는 상태를 강제로 넣어 마이그레이션(3건 → 고정비, 금액 유지)·오류 0건 확인

## 예전 검증 (v1.0.1)

- 앱 이름 **SSpay** · 로고 교체(흰바탕 검정 심볼 아이콘 512/192/180/maskable + 헤더용 투명 `budget-mark.png`)
- `node v20.18.0 --check app.js` · `node --check sw.js` 통과, Playwright iPhone 뷰포트 390×844 · 320×568 · 430×932에서 콘솔 에러 0건
- 예시 데이터 다시 넣기 동작 5건: 예시 상태 1번 탭 교체, 빈 가계부 1번 탭 교체, 실제 기록 있음 2번 탭 확인, 새로고침 후 유지, 로그인+원격 기록 있음 거부(유지)
- 헤더 로고 높이 30px · 상단 여백 26px 이상(상태바 블러 회피) · 아이콘·매니페스트 200
- Chromium 390×844(iPhone 14 뷰포트) · 320×568 · 375×667 · 430×932 레이아웃 확인, 가로 넘침 없음
- 27개 동작 체크 통과: 탭 전환, 생활비 추가(콤마 자동)·수정·두 번 눌러 삭제, 고정비 납부 토글, 다음 달 이동·전월 고정비 복사, 예산 수정, 메모 저장, 설정 열기, 새로고침 후 유지
- `node v20.18.0 --check app.js` · `node --check sw.js` 통과(문법 오류 0건), esprima 파싱도 통과
- 동기화 병합 가드 7건: 예시 데이터가 클라우드 값을 덮지 않음, 원격 updatedAt 채택, 샘플은 클라우드에 안 올림, 편집하면 저장
- 서비스 워커 등록·캐시 9개 항목·오프라인 재접속 렌더 확인
- 콘솔 에러 0건
- Firebase SDK 로드·초기화 확인(실제 gstatic에서 로드). Google 로그인은 `127.0.0.1`이 승인 도메인이 아니라 `auth/unauthorized-domain`으로 정상 거부됨.

## 남은 일

- GitHub 저장소 생성과 Pages 배포(권한상 사용자 확인 필요)
- 아내분 이메일 확정 → Firestore 규칙에 추가, 필요하면 이메일/비밀번호 로그인 방식 켜기
- 실사용 데이터 입력 시작(설정 › 예시 데이터 비우기)
