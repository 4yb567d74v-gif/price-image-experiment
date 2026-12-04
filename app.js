/* =====================================================================
   "이 옷, 얼마일까요?" — 가격 맞히기 실험
   데이터리터러시 기말발표 · 수업 과제용

   저장하는 것   : 익명 participant_id(브라우저가 만든 난수), A/B 그룹,
                   추정가, 구매 의향, 퍼널 이벤트, 응시 시간, 버튼 클릭 수
   저장하지 않는 것: 이름, 이메일, IP, User-Agent, 화면 정보
   ===================================================================== */
(function () {
  "use strict";

  // index.html 의 ?v= 와 같이 올린다. 푸터와 콘솔에 찍혀서
  // "옛 버전이 캐시돼 있는지"를 눈으로 확인할 수 있다.
  var APP_VERSION = "4";

  // ── 조용히 죽지 않게 한다 ────────────────────────────────────────
  // 스크립트가 에러로 멈추면 버튼이 아무 반응을 하지 않는다.
  // 참여자에게는 "먹통"으로만 보이므로, 무슨 일인지 화면에 띄운다.
  function showFatal(msg) {
    var b = document.getElementById("banner-error");
    if (!b) return;
    b.textContent = "⚠ " + msg;
    b.hidden = false;
  }
  window.addEventListener("error", function (e) {
    showFatal("오류가 발생했습니다 (" + (e.message || "알 수 없음") +
              "). 새로고침해 주세요 — Windows: Ctrl+Shift+R / Mac: Cmd+Shift+R");
  });

  var CONFIG = window.EXPERIMENT_CONFIG || {};
  var STATE_KEY = "pricequiz.state.v1";
  var QUEUE_KEY = "pricequiz.queue.v1";
  var MAX_PRICE = 100000000;      // schema.sql 의 CHECK 와 같은 값
  var MIN_VIEW_MS = 3000;         // 최소 응시 시간
  var LOAD_TIMEOUT_MS = 8000;     // 이미지가 끝내 응답하지 않을 때의 한계

  // ── HTML 과 JS 의 버전이 어긋났는지 먼저 본다 ────────────────────
  // (브라우저가 옛 app.js 를 캐시한 채 새 index.html 을 받은 경우)
  var REQUIRED_IDS = ["step-intro", "step-image", "step-price", "step-buy", "step-done",
                      "stimulus", "price", "btn-start", "btn-image-next",
                      "btn-price-next", "btn-submit"];
  var missingIds = REQUIRED_IDS.filter(function (id) {
    return !document.getElementById(id);
  });
  if (missingIds.length) {
    showFatal("페이지의 옛 버전이 캐시돼 있습니다. 새로고침해 주세요 — " +
              "Windows: Ctrl+Shift+R / Mac: Cmd+Shift+R  (없는 요소: " +
              missingIds.join(", ") + ")");
    return;
  }

  // ── localStorage 는 사생활 보호 모드 등에서 막힐 수 있다 ──────────
  var memoryStore = {};
  var storage = {
    get: function (k) {
      try { return window.localStorage.getItem(k); }
      catch (e) { return k in memoryStore ? memoryStore[k] : null; }
    },
    set: function (k, v) {
      try { window.localStorage.setItem(k, v); }
      catch (e) { memoryStore[k] = v; }
    }
  };

  // ── 난수 ──────────────────────────────────────────────────────────
  function randomUUID() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    var b = new Uint8Array(16);
    window.crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;                 // version 4
    b[8] = (b[8] & 0x3f) | 0x80;                 // variant
    var hex = [].map.call(b, function (x) {
      return ("0" + x.toString(16)).slice(-2);
    }).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16),
            hex.slice(16, 20), hex.slice(20)].join("-");
  }

  // 50:50 배정. Math.random() 대신 암호학적 난수를 쓴다.
  // 2^32 는 2로 나누어떨어지므로 나머지 연산에 치우침이 없다.
  function assignVariant() {
    var a = new Uint32Array(1);
    window.crypto.getRandomValues(a);
    return (a[0] % 2) === 0 ? "A" : "B";
  }

  // ── 참여자 상태: 한 번 정해지면 새로고침해도 유지된다 ─────────────
  function loadState() {
    var raw = storage.get(STATE_KEY);
    if (raw) {
      try {
        var s = JSON.parse(raw);
        if (s && (s.variant === "A" || s.variant === "B") && s.participantId) return s;
      } catch (e) { /* 깨진 값이면 새로 만든다 */ }
    }
    return null;
  }

  var params = new URLSearchParams(window.location.search);

  // ?reset=1 — 테스트하다 제출해 버려서 완료 화면에 갇혔을 때 빠져나오는 길.
  // 배정된 그룹과 제출 기록을 지우고 처음부터 다시 시작한다.
  if (params.get("reset") === "1") {
    try {
      window.localStorage.removeItem(STATE_KEY);
      window.localStorage.removeItem(QUEUE_KEY);
    } catch (e) { /* 무시 */ }
    memoryStore = {};
    params.delete("reset");
    var q = params.toString();
    window.location.replace(window.location.pathname + (q ? "?" + q : ""));
    return;
  }

  var isTest = params.get("test") === "1";
  var state = loadState();
  if (!state) {
    state = {
      participantId: randomUUID(),
      variant: assignVariant(),
      isTest: isTest,
      submitted: false
    };
  }
  // ?test=1 로 다시 들어오면 테스트로 승격 (강등은 하지 않는다)
  if (isTest) state.isTest = true;
  function saveState() { storage.set(STATE_KEY, JSON.stringify(state)); }
  saveState();

  // ── 전송 ──────────────────────────────────────────────────────────
  var configured = Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);

  function readQueue() {
    try { return JSON.parse(storage.get(QUEUE_KEY) || "[]"); }
    catch (e) { return []; }
  }
  function writeQueue(q) { storage.set(QUEUE_KEY, JSON.stringify(q)); }

  function postRows(table, rows) {
    return fetch(CONFIG.SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/" + table, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": CONFIG.SUPABASE_ANON_KEY,
        "Authorization": "Bearer " + CONFIG.SUPABASE_ANON_KEY,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify(rows),
      keepalive: true            // 창을 닫아도 마지막 전송이 살아남게
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          throw new Error(table + " " + res.status + " " + t.slice(0, 200));
        });
      }
    });
  }

  // 실패한 전송은 큐에 쌓아두고 다음 기회에 다시 보낸다.
  // 수업 중 37명이 동시에 들어올 때 한 명이라도 막히면 그 응답이 사라지므로.
  function enqueue(table, row) {
    var q = readQueue();
    q.push({ table: table, row: row });
    if (q.length > 200) q = q.slice(-200);
    writeQueue(q);
  }

  var flushing = false;
  function flush() {
    if (!configured || flushing) return Promise.resolve();
    var q = readQueue();
    if (!q.length) return Promise.resolve();
    flushing = true;

    var byTable = {};
    q.forEach(function (item) {
      (byTable[item.table] = byTable[item.table] || []).push(item.row);
    });

    var jobs = Object.keys(byTable).map(function (t) {
      return postRows(t, byTable[t]).then(
        function () { return { table: t, ok: true }; },
        function (err) { console.warn("[전송 실패]", err.message); return { table: t, ok: false }; }
      );
    });

    return Promise.all(jobs).then(function (results) {
      var failed = results.filter(function (r) { return !r.ok; })
                          .map(function (r) { return r.table; });
      writeQueue(readQueue().filter(function (item) {
        return failed.indexOf(item.table) !== -1;
      }));
      flushing = false;
      updateDoneStatus();
    });
  }

  // ── 이벤트 기록 ───────────────────────────────────────────────────
  var buttonClicks = {};

  function track(eventName, detail) {
    enqueue("events", {
      participant_id: state.participantId,
      variant: state.variant,
      event_name: eventName,
      detail: detail || {},
      is_test: state.isTest,
      client_ts: new Date().toISOString()
    });
    flush();
  }

  // ── 화면 전환 ─────────────────────────────────────────────────────
  var steps = ["intro", "image", "price", "buy", "done"];
  function show(name) {
    steps.forEach(function (s) {
      var el = document.getElementById("step-" + s);
      if (el) el.hidden = (s !== name);
    });
    window.scrollTo(0, 0);
  }

  // ── 요소 ──────────────────────────────────────────────────────────
  var $ = function (id) { return document.getElementById(id); };
  var stimulus     = $("stimulus");
  var imageError   = $("image-error");
  var imageHint    = $("image-hint");
  var btnImageNext = $("btn-image-next");
  var priceInput   = $("price");
  var priceError   = $("price-error");
  var btnPriceNext = $("btn-price-next");
  var btnSubmit    = $("btn-submit");
  var submitError  = $("submit-error");
  var doneStatus   = $("done-status");

  // ── 배너 ──────────────────────────────────────────────────────────
  if (state.isTest) $("banner-test").hidden = false;
  if (!configured) {
    var b = $("banner-setup");
    b.textContent = "⚠ 설정 전입니다 — config.js 에 Supabase 값을 넣기 전까지 응답이 저장되지 않습니다";
    b.hidden = false;
  }

  // ── 버튼 클릭 횟수 (모든 버튼 공통) ───────────────────────────────
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-track-id]");
    if (!btn || btn.disabled) return;
    var id = btn.getAttribute("data-track-id");
    buttonClicks[id] = (buttonClicks[id] || 0) + 1;
    track("button_click", { button: id, count: buttonClicks[id] });
  });

  // ── 1. 안내 → 영상 ────────────────────────────────────────────────
  $("btn-start").addEventListener("click", function () {
    show("image");
    loadStimulus();
  });

  // ── 2. 자극 이미지 ────────────────────────────────────────────────
  //
  //  최소 응시 시간을 두는 이유:
  //  영상은 "끝까지 보기"로 노출 시간이 자동으로 같아졌지만, 이미지는 0.1초 만에
  //  넘길 수 있다. A 그룹은 오래 보고 B 그룹은 스쳐 지나가면, 추정가 차이가
  //  "이미지가 달라서"인지 "본 시간이 달라서"인지 구분할 수 없다.
  //  그래서 양쪽 모두 최소 MIN_VIEW_MS 동안 보게 맞춘다.
  var IMAGE_EXTS = ["png", "jpg", "jpeg", "webp"];   // 확장자를 순서대로 시도한다

  var extIndex = 0;
  var viewStart = null;
  var viewedTracked = false;
  var gateStarted = false;
  var loadTimer = null;

  // load 도 error 도 끝내 오지 않는 경우(네트워크가 멈춘 채 매달린 경우)
  // 다음 버튼이 영영 잠긴다. 한계 시간을 두어 반드시 빠져나가게 한다.
  function releaseGate(hintText) {
    if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
    btnImageNext.disabled = false;
    imageHint.textContent = hintText;
  }

  function stimulusPath(ext) {
    return "images/image_" + state.variant + "." + ext;
  }

  function loadStimulus() {
    extIndex = 0;
    imageError.hidden = true;
    stimulus.src = stimulusPath(IMAGE_EXTS[extIndex]);
    loadTimer = setTimeout(function () {
      if (gateStarted) return;              // 이미 정상 경로로 들어갔으면 그만둔다
      stimulus.hidden = true;
      showImageError();
      releaseGate("이미지를 불러오지 못했습니다. 다음으로 넘어갈 수 있습니다.");
    }, LOAD_TIMEOUT_MS);
  }

  stimulus.addEventListener("load", function () {
    if (gateStarted) return;                     // 이미 시작했으면 다시 재지 않는다
    gateStarted = true;
    if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
    viewStart = Date.now();
    track("image_view", { file: stimulus.getAttribute("src") });
    startViewGate();
  });

  stimulus.addEventListener("error", function () {
    extIndex += 1;
    if (extIndex < IMAGE_EXTS.length) {          // 다음 확장자로 시도
      stimulus.src = stimulusPath(IMAGE_EXTS[extIndex]);
      return;
    }
    // 전부 실패 — 참여를 막지는 않는다.
    // 데이터에 image_view 가 없으면 나중에 걸러낼 수 있다.
    stimulus.hidden = true;          // 깨진 이미지 아이콘을 보이지 않게
    showImageError();
    releaseGate("이미지를 불러오지 못했습니다. 다음으로 넘어갈 수 있습니다.");
  });

  // 실패 원인은 둘 중 하나다: 파일이 아직 안 올라갔거나, 네트워크 문제거나.
  // "네트워크를 확인하세요"만 띄우면 운영자가 원인을 못 찾는다.
  function showImageError() {
    var detail = $("image-error-detail");
    if (detail) {
      detail.textContent = state.isTest
        ? " 찾아본 경로: " + IMAGE_EXTS.map(stimulusPath).join(", ")
        : " 잠시 후 다시 시도해 주세요.";
    }
    imageError.hidden = false;
  }

  function startViewGate() {
    var remain = Math.ceil(MIN_VIEW_MS / 1000);
    imageHint.textContent = remain + "초 후 다음으로 넘어갈 수 있습니다.";
    var timer = setInterval(function () {
      remain -= 1;
      if (remain > 0) {
        imageHint.textContent = remain + "초 후 다음으로 넘어갈 수 있습니다.";
      } else {
        clearInterval(timer);
        releaseGate("충분히 보셨다면 다음으로 넘어가 주세요.");
      }
    }, 1000);
  }

  btnImageNext.addEventListener("click", function () {
    if (!viewedTracked) {
      viewedTracked = true;
      track("image_viewed", {
        dwell_ms: viewStart === null ? null : Date.now() - viewStart
      });
    }
    show("price");
  });

  // ── 3. 가격 입력 ──────────────────────────────────────────────────
  var priceTracked = false;

  function parsePrice(text) {
    var digits = String(text).replace(/[^0-9]/g, "");
    if (!digits) return null;
    var n = parseInt(digits, 10);
    return Number.isFinite(n) ? n : null;
  }

  function formatPrice(n) { return n.toLocaleString("ko-KR"); }

  priceInput.addEventListener("input", function () {
    var n = parsePrice(priceInput.value);
    priceInput.value = (n === null) ? "" : formatPrice(Math.min(n, MAX_PRICE));

    var valid = n !== null && n > 0 && n <= MAX_PRICE;
    btnPriceNext.disabled = !valid;
    priceError.hidden = true;

    if (valid && !priceTracked) { priceTracked = true; track("price_input", {}); }
  });

  btnPriceNext.addEventListener("click", function () {
    var n = parsePrice(priceInput.value);
    if (n === null || n <= 0) {
      priceError.textContent = "가격을 숫자로 입력해 주세요.";
      priceError.hidden = false;
      return;
    }
    show("buy");
  });

  // ── 4. 구매 의향 ──────────────────────────────────────────────────
  var wouldBuy = null;

  Array.prototype.forEach.call(document.querySelectorAll(".choice"), function (btn) {
    btn.addEventListener("click", function () {
      wouldBuy = btn.getAttribute("data-value") === "yes";
      Array.prototype.forEach.call(document.querySelectorAll(".choice"), function (b) {
        b.setAttribute("aria-checked", String(b === btn));
      });
      btnSubmit.disabled = false;
      submitError.hidden = true;
    });
  });

  // ── 5. 제출 ───────────────────────────────────────────────────────
  btnSubmit.addEventListener("click", function () {
    var price = parsePrice(priceInput.value);
    if (price === null || price <= 0 || wouldBuy === null) {
      submitError.textContent = "가격과 구매 의향을 모두 입력해 주세요.";
      submitError.hidden = false;
      return;
    }
    if (state.submitted) { show("done"); return; }

    btnSubmit.disabled = true;
    state.submitted = true;
    saveState();

    enqueue("responses", {
      participant_id: state.participantId,
      variant: state.variant,
      price_krw: price,
      would_buy: wouldBuy,
      is_test: state.isTest,
      button_clicks: buttonClicks,
      client_ts: new Date().toISOString()
    });
    track("submit", {});
    show("done");
    flush();
  });

  // ── 완료 화면의 전송 상태 ─────────────────────────────────────────
  function updateDoneStatus() {
    if (!doneStatus) return;
    var pending = readQueue().length;
    if (!configured) {
      doneStatus.textContent = "※ 설정 전이라 응답이 서버에 저장되지 않았습니다.";
    } else if (pending > 0) {
      doneStatus.textContent = "전송 중입니다. 잠시 창을 열어 두세요.";
    } else {
      doneStatus.textContent = "";
    }
  }

  // ── 버전 표시 (옛 캐시가 도는지 눈으로 확인하는 용도) ─────────────
  var versionEl = $("version");
  if (versionEl) versionEl.textContent = "· v" + APP_VERSION;

  // ── 완료 화면에서 빠져나오는 길 (테스트할 때만 보인다) ────────────
  var btnReset = $("btn-reset");
  if (btnReset) {
    btnReset.hidden = !state.isTest;
    btnReset.addEventListener("click", function () {
      var p2 = new URLSearchParams(window.location.search);
      p2.set("reset", "1");
      window.location.search = p2.toString();
    });
  }

  // ── 시작 ──────────────────────────────────────────────────────────
  track("page_view", {});
  flush();

  // 창을 닫거나 탭을 가릴 때 남은 전송을 시도한다
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("online", flush);

  // 이미 제출한 사람이 다시 들어오면 완료 화면으로
  if (state.submitted) show("done");
  updateDoneStatus();

  console.log("[실험] v" + APP_VERSION, "| 그룹", state.variant,
              "| 테스트", state.isTest, "| 전송설정", configured);
})();
