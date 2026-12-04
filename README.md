# 이 옷, 얼마일까요? — 가격 맞히기 실험 페이지

데이터리터러시 기말발표의 `실험` 파트. 방문자를 A/B 두 영상 중 하나에 무작위 배정하고,
추정가와 구매 의향, 퍼널 이벤트를 익명으로 수집합니다.

## 파일

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 (안내 → 이미지 → 가격 → 구매 의향 → 완료) |
| `styles.css` | 무채색 전용 스타일 (`DESIGN.md` 의 실험 페이지 토큰) |
| `app.js` | A/B 배정 · 퍼널 기록 · 전송 |
| `config.js` | **Supabase URL / anon 키를 여기에 넣습니다** |
| `schema.sql` | 테이블 + RLS 정책 (Supabase SQL Editor에 붙여넣기) |
| `images/` | `image_A.png`, `image_B.png` |
| `add-images.sh` | 자극 이미지 두 장을 넣고 통제 조건을 점검 |
| `deploy.sh` | 별도 공개 리포로 GitHub Pages 배포 |
| `set-config.sh` | Supabase 값 입력 → 배포 → 점검을 한 번에 |
| `preflight.sh` | **공유 전 점검** — 통과해야 링크를 뿌린다 |
| `make_stimuli.py` | 원본 사진 1장에서 A/B 자극을 만든다 (픽셀 동일성 검증 포함) |

---

## 설정 순서

### 1. Supabase 테이블 만들기
Supabase 대시보드 → **SQL Editor** → `schema.sql` 전체를 붙여넣고 **Run**.

만들어지는 것:
- `responses` — 참여자당 1행 (추정가, 구매 의향, 버튼 클릭 집계)
- `events` — 퍼널 이벤트 (`page_view`, `image_view`, `image_viewed`, `price_input`, `submit`, `button_click`)
- RLS: **익명(anon)은 INSERT만** 가능. 읽기·수정·삭제 전부 차단

### 2. 키 넣기 + 배포 + 점검 (한 줄)

```bash
./set-config.sh https://xxxxx.supabase.co eyJhbGciOi...
```

`config.js` 에 값을 넣고 → `deploy.sh` 로 배포하고 → Pages 반영을 기다린 뒤 → `preflight.sh` 까지 돌립니다.

**비밀 키는 넣기 전에 거부합니다** (`sb_secret_...` 또는 role=service_role 이면 멈춤).
직접 `config.js` 를 고쳐도 되지만, 그럴 땐 `./deploy.sh && ./preflight.sh` 를 잊지 마세요.

> 🚫 **`service_role` 키는 절대 넣지 마세요.** 전체 데이터를 읽고 지울 수 있는 키이고,
> 웹페이지에 넣으면 누구나 볼 수 있습니다. `anon` 키는 공개 전제로 만들어진 키라 괜찮습니다.

### 3. 이미지 넣기

```bash
./add-images.sh ~/Downloads/내A이미지.png ~/Downloads/내B이미지.png
```

파일을 `images/image_A.*`, `images/image_B.*` 로 복사하고 **통제 조건을 점검**합니다
(해상도 일치, 용량 차이, 확장자 일치). 직접 복사해도 되지만 파일명은 정확히 맞춰야 합니다.

두 이미지는 **한 가지 변수만** 달라야 하고 해상도·밝기·배경·구도·용량은 똑같아야 합니다.
자세한 내용은 `images/README.md`.

### 4. 배포
```bash
./deploy.sh                      # 기본 리포 이름: price-image-experiment
./deploy.sh 원하는-리포-이름        # 다른 이름으로
```
리포가 없으면 만들고, GitHub Pages를 켜고, 주소를 알려줍니다.
`deploy.sh` 와 `schema.sql` 은 공개 사이트에 올리지 않습니다.

---

## 🚦 링크 공유 전 — 반드시 통과시킬 것

```bash
./preflight.sh
```

실제 라이브 페이지를 받아보고, **실제로 한 건 넣어보고**, 읽기가 막혔는지까지 확인합니다.

| 점검 | 내용 |
|---|---|
| 페이지 파일 | index/app/styles/config/이미지 2장이 전부 200 |
| 자극 이미지 | 두 장의 해상도가 같은가, 용량 차이가 3배 미만인가 |
| config.js | 비어 있지 않은가 |
| 키 | **service_role 키가 공개돼 있지 않은가** (JWT 역할을 읽어 확인) |
| 쓰기 | anon 키로 `events`·`responses` 에 실제로 INSERT 되는가 |
| 읽기 | anon 으로 SELECT 가 **막혀 있는가** (RLS 정상) |

`✅ 공유해도 됩니다` 가 나와야 링크를 뿌립니다.
이 점검이 막는 사고는 하나입니다 — **37명이 참여했는데 데이터가 0건.**

> 점검이 넣는 행은 `is_test=true` 입니다. 분석할 때 `where is_test = false` 로 거르세요.

### 공유할 링크

| 용도 | 주소 |
|---|---|
| **참여자 37명** | `https://<아이디>.github.io/price-image-experiment/` |
| 내 테스트 | 위 주소 + `?test=1` |
| 내 테스트 초기화 | 위 주소 + `?test=1&reset=1` |

---

## 페이지가 안 넘어갈 때

### 1. 먼저 푸터의 버전을 보세요
화면 맨 아래에 `· v3` 처럼 버전이 적혀 있습니다. 이 숫자가 `app.js` 의 `APP_VERSION` 과
다르면 **브라우저가 옛 파일을 캐시**하고 있는 것입니다.

**강제 새로고침**: Windows `Ctrl+Shift+R` · Mac `Cmd+Shift+R`

GitHub Pages 는 `cache-control: max-age=600` 으로 응답하므로, 배포 후 최대 10분간
옛 파일이 남을 수 있습니다. 그 사이 브라우저가 **새 HTML + 옛 JS** 를 섞어 들면
스크립트가 죽어 버튼이 아무 반응을 하지 않습니다.
그래서 `index.html` 은 `app.js?v=3` 처럼 버전을 붙여 부릅니다 —
**파일을 고치면 `index.html` 의 `?v=` 와 `app.js` 의 `APP_VERSION` 을 같이 올리세요.**

### 2. 화면 위의 검은 배너를 읽으세요
스크립트가 죽으면 조용히 멈추지 않고 배너로 알려줍니다:
- *"페이지의 옛 버전이 캐시돼 있습니다"* → 강제 새로고침
- *"설정 전입니다"* → `config.js` 가 비어 있음
- *"오류가 발생했습니다 (…)"* → 그 메시지를 알려주세요

### 3. 완료 화면에 갇혔다면
이미 제출한 브라우저입니다. 주소에 `?reset=1` 을 붙이세요.

### 4. 이미지가 안 뜬다면
**가장 흔한 원인은 파일이 아직 없는 것입니다.** 확인:

```bash
ls 03_deck/experiment/images/          # image_A.*, image_B.* 가 있어야 합니다
curl -s -o /dev/null -w "%{http_code}\n" \
  https://<아이디>.github.io/price-image-experiment/images/image_A.png   # 200 이어야 합니다
```

`?test=1` 로 들어가면 화면에 **찾아본 경로가 그대로 표시**됩니다.
파일을 넣은 뒤에는 `./deploy.sh` 를 **다시 실행**해야 반영됩니다 — 로컬에만 넣으면 사이트에는 없습니다.

### 5. 이미지에서 "다음" 이 안 열린다면
- 최소 응시 **3초**가 지나야 열립니다 (카운트다운이 보입니다)
- 이미지를 못 불러오면 안내 문구가 뜨고 바로 열립니다
- 네트워크가 멈춰 응답이 없으면 **8초 후 자동으로** 열립니다

---

## 동작 방식

### 최소 응시 시간 (3초)

영상이었을 때는 "끝까지 보기"가 노출 시간을 자동으로 맞춰줬지만, 이미지는 0.1초 만에 넘길 수 있습니다.
A 그룹은 오래 보고 B 그룹은 스쳐 지나가면, 추정가 차이가 **"이미지가 달라서"인지 "본 시간이 달라서"인지
구분할 수 없습니다.** 그래서 양쪽 모두 최소 3초를 보게 하고, 실제 응시 시간을
`image_viewed` 이벤트의 `detail.dwell_ms` 에 기록합니다.

분석할 때 두 그룹의 응시 시간 분포가 비슷한지 먼저 확인하세요 (`schema.sql` 아래쪽에 쿼리가 있습니다).

### A/B 배정
첫 방문 시 `crypto.getRandomValues` 로 50:50 배정 → `localStorage` 에 저장.
**새로고침·재방문해도 같은 그룹**이 나옵니다. `Math.random()` 대신 암호학적 난수를 쓴 이유는
배정이 한쪽으로 치우치지 않게 하기 위함입니다.

### 내 테스트 응답 구분하기
주소 끝에 `?test=1` 을 붙여 들어가면 `is_test = true` 로 저장되고 상단에 **테스트 모드** 띠가 보입니다.

```
https://<아이디>.github.io/price-image-experiment/?test=1
```

분석할 때는 `where is_test = false` 로 거르세요.

이미 제출한 브라우저로 다시 들어가면 **완료 화면이 바로 뜹니다**(중복 제출 방지).
다시 처음부터 하려면:

```
https://<아이디>.github.io/price-image-experiment/?test=1&reset=1
```

`?reset=1` 은 저장된 A/B 배정과 제출 기록을 지웁니다. 테스트 모드에서는 완료 화면에
**"다시 하기 (테스트용)"** 버튼도 보입니다.

### 전송 실패 대비
Supabase 전송이 실패하면 `localStorage` 큐에 쌓고 재시도합니다
(탭을 가릴 때, 네트워크가 돌아올 때). 수업 중 한 명이 막혀도 응답이 사라지지 않게 하기 위함입니다.

---

## 개인정보

**저장하는 것**: 익명 `participant_id`(브라우저가 만든 난수 UUID), A/B 그룹, 추정가,
구매 의향, 퍼널 이벤트, **이미지 응시 시간**, 버튼 클릭 수, 클라이언트 시각

**저장하지 않는 것**: 이름, 이메일, 연락처, IP, User-Agent, 화면 해상도

> ⚠️ 우리 테이블에는 IP를 넣지 않지만 **Supabase 인프라의 요청 로그에는 IP가 남습니다**
> (우리가 끌 수 없는 영역). 발표에서는 "완전 익명"이 아니라 **"개인정보를 수집하지 않음"** 이라고
> 쓰는 것이 정확합니다.

---

## 데이터 내려받기

대시보드 → Table Editor → `responses` / `events` → Export CSV →
`02_content/data/raw/` 에 저장 → `01_references/library.md` 에 등록 (링크 + 확인 날짜).

`schema.sql` 아래쪽에 집계 쿼리 예시(그룹별 평균·중앙값, 퍼널, 버튼 클릭)가 주석으로 들어 있습니다.

---

## 디자인이 무채색인 이유

실험에서 바꾸는 변수는 **자극 이미지 하나뿐**이어야 합니다. 페이지에 파란 버튼이 있으면 그 색이
가격 인상에 영향을 줄 수 있고, 그러면 "이미지가 추정가를 움직였다"고 말할 수 없게 됩니다.

같은 이유로 **다크 모드도 끕니다**(`color-scheme: light`). 기기 설정에 따라 배경색이 달라지면
그 자체가 통제되지 않은 변수입니다. 참여자 37명이 전부 같은 화면을 봐야 합니다.

토큰은 `DESIGN.md` → "실험 페이지 전용 — 무채색 팔레트" 에 정의돼 있습니다.
