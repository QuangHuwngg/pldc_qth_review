(function () {
  "use strict";

  /* ===== Decode Protected Question Bank & Clear Global ===== */
  function decodeBank(b64) {
    if (!b64 || typeof b64 !== "string") return { qth: {}, pldc: {} };
    const key = "NQH-EL-2026-QUIZ";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i) ^ key.charCodeAt(i % key.length);
    }
    return JSON.parse(new TextDecoder("utf-8").decode(bytes));
  }

  const DATA = decodeBank(window.__QDB__);
  try { delete window.__QDB__; } catch (e) { window.__QDB__ = null; }

  /* ===== Anti-Copy & Shortcut Deterrent (F12, Ctrl+U, Right-Click) ===== */
  document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });

  document.addEventListener("copy", (e) => {
    e.preventDefault();
  });

  document.addEventListener("cut", (e) => {
    e.preventDefault();
  });

  document.addEventListener("keydown", (e) => {
    const k = (e.key || "").toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    const isDevShortcut =
      e.key === "F12" ||
      (ctrlOrMeta && (k === "u" || k === "s")) ||
      (ctrlOrMeta && e.shiftKey && (k === "i" || k === "j" || k === "c")) ||
      (e.metaKey && e.altKey && (k === "i" || k === "j" || k === "c" || k === "u"));
    if (isDevShortcut) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  const SUBJECTS = {
    qth: {
      name: "Quản trị học",
      hasLevels: true,
      chapters: [
        { id: "ALL", label: "Tất cả 4 chương (400 câu)" },
        { id: "C1", label: "Chương 1: Tổng quan quản trị (100 câu)" },
        { id: "C2", label: "Chương 2: Ra quyết định quản trị (100 câu)" },
        { id: "C3", label: "Chương 3: Môi trường hoạt động (100 câu)" },
        { id: "C4", label: "Chương 4: Lập kế hoạch & Chiến lược (100 câu)" }
      ]
    },
    pldc: {
      name: "Pháp luật đại cương",
      hasLevels: false,
      chapters: [
        { id: "ALL", label: "Tất cả 5 chương (250 câu)" },
        { id: "C1", label: "Chương 1: Những vấn đề cơ bản về Nhà nước (50 câu)" },
        { id: "C2", label: "Chương 2: Những vấn đề cơ bản về Pháp luật (50 câu)" },
        { id: "C3", label: "Chương 3: Quy phạm & Văn bản QPPL (50 câu)" },
        { id: "C4", label: "Chương 4: Quan hệ pháp luật (50 câu)" },
        { id: "C5", label: "Chương 5: Vi phạm pháp luật & Trách nhiệm pháp lý (50 câu)" }
      ]
    }
  };

  const LETTERS = ["A", "B", "C", "D"];
  const RING_CIRCUMFERENCE = 2 * Math.PI * 42;

  const state = {
    subject: "qth",
    chapter: "ALL",
    level: "ALL",
    limit: "25",      // "25" | "ALL"
    mode: "practice", // "practice" | "exam"
    view: "single",   // "single" | "list"
    shuffleQ: false,
    shuffleOpt: false,
    questions: [],
    answers: {},
    currentIdx: 0,
    submitted: false,
    reviewFilter: "all",
    toastTimer: null
  };

  let navPills = [];

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffleArr(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.classList.add("hidden");
    }, 2000);
  }

  /* ===== Theme & Preferences ===== */
  function savePrefs() {
    try {
      localStorage.setItem(
        "quiz_prefs_v3",
        JSON.stringify({
          mode: state.mode,
          view: state.view,
          shuffleQ: state.shuffleQ,
          shuffleOpt: state.shuffleOpt
        })
      );
    } catch (e) {}
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem("quiz_prefs_v3");
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.mode === "practice" || p.mode === "exam") state.mode = p.mode;
      if (p.view === "single" || p.view === "list") state.view = p.view;
      state.shuffleQ = !!p.shuffleQ;
      state.shuffleOpt = !!p.shuffleOpt;
      $("viewSelect").value = state.view;
      $("shuffleQ").checked = state.shuffleQ;
      $("shuffleOpt").checked = state.shuffleOpt;
    } catch (e) {}
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    $("themeIcon").textContent = theme === "dark" ? "☀️" : "🌙";
    $("themeLabel").textContent = theme === "dark" ? "Sáng" : "Tối";
    try {
      localStorage.setItem("quiz_theme", theme);
    } catch (e) {}
  }

  function initTheme() {
    let saved = "light";
    try {
      saved = localStorage.getItem("quiz_theme") || "light";
    } catch (e) {}
    applyTheme(saved);
  }

  /* ===== Data Pool ===== */
  function getRawPool() {
    const out = [];
    if (state.subject === "qth") {
      const chs = state.chapter === "ALL" ? ["C1", "C2", "C3", "C4"] : [state.chapter];
      const lvs = state.level === "ALL" ? ["cb", "nc"] : [state.level];
      chs.forEach((ch) => {
        lvs.forEach((lv) => {
          const key = ch.toLowerCase() + "_" + lv;
          const arr = DATA && DATA.qth && Array.isArray(DATA.qth[key]) ? DATA.qth[key] : [];
          arr.forEach((x) => {
            out.push({
              cau: x.cau,
              phan: x.phan,
              cau_hoi: x.cau_hoi,
              A: x.A,
              B: x.B,
              C: x.C,
              D: x.D,
              dap_an: x.dap_an,
              source: "Chương " + ch.slice(1) + " – " + (lv === "cb" ? "Cơ bản" : "Nâng cao"),
              uid: "qth_" + key + "_" + x.cau
            });
          });
        });
      });
    } else {
      const chs = state.chapter === "ALL" ? ["C1", "C2", "C3", "C4", "C5"] : [state.chapter];
      chs.forEach((ch) => {
        const key = ch.toLowerCase();
        const arr = DATA && DATA.pldc && Array.isArray(DATA.pldc[key]) ? DATA.pldc[key] : [];
        arr.forEach((x) => {
          out.push({
            cau: x.cau,
            phan: x.phan,
            cau_hoi: x.cau_hoi,
            A: x.A,
            B: x.B,
            C: x.C,
            D: x.D,
            dap_an: x.dap_an,
            source: "Chương " + ch.slice(1),
            uid: "pldc_" + key + "_" + x.cau
          });
        });
      });
    }
    return out;
  }

  function syncTopControls() {
    $("subBtn_qth").classList.toggle("active", state.subject === "qth");
    $("subBtn_pldc").classList.toggle("active", state.subject === "pldc");
    $("subBtn_qth").setAttribute("aria-selected", String(state.subject === "qth"));
    $("subBtn_pldc").setAttribute("aria-selected", String(state.subject === "pldc"));

    $("presetRandom25").classList.toggle("active", state.limit === "25");
    $("presetAll").classList.toggle("active", state.limit === "ALL");
    $("modePracticeBtn").classList.toggle("active", state.mode === "practice");
    $("modeExamBtn").classList.toggle("active", state.mode === "exam");
    $("levelWrap").classList.toggle("hidden", !SUBJECTS[state.subject].hasLevels);
  }

  function populateChapters() {
    const sel = $("chapterSelect");
    sel.innerHTML = "";
    SUBJECTS[state.subject].chapters.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.label;
      sel.appendChild(opt);
    });
    state.chapter = "ALL";
    sel.value = "ALL";
  }

  function prepareQuestions(customList, toastMsg) {
    let pool = customList || getRawPool();
    const isRandom25 = !customList && state.limit === "25";
    if (state.shuffleQ || isRandom25) {
      pool = shuffleArr(pool);
    }
    if (isRandom25) {
      pool = pool.slice(0, 25);
    }

    state.questions = pool.map((q) => {
      const opts = LETTERS.map((l) => ({ key: l, text: q[l], isCorrect: q.dap_an === l }));
      const finalOpts = state.shuffleOpt ? shuffleArr(opts) : opts;
      const mappedOpts = finalOpts.map((o, idx) => ({
        letter: LETTERS[idx],
        text: o.text,
        isCorrect: o.isCorrect
      }));
      const correctLetter = mappedOpts.find((o) => o.isCorrect).letter;
      return {
        uid: q.uid,
        origCau: q.cau,
        source: q.source,
        phan: q.phan,
        cau_hoi: q.cau_hoi,
        options: mappedOpts,
        correct: correctLetter
      };
    });

    state.answers = {};
    state.currentIdx = 0;
    state.submitted = false;
    state.reviewFilter = "all";
    $("resultBanner").classList.add("hidden");
    syncTopControls();
    buildNavGrid();
    updateStats();
    renderQuiz();
    if (toastMsg) showToast(toastMsg);
  }

  function isRevealed(q) {
    if (state.submitted) return true;
    if (state.mode === "practice" && state.answers[q.uid]) return true;
    return false;
  }

  function getVisibleIndices() {
    if (!state.submitted || state.reviewFilter === "all") {
      return state.questions.map((_, i) => i);
    }
    return state.questions.reduce((acc, q, i) => {
      const ok = state.answers[q.uid] === q.correct;
      if (state.reviewFilter === "correct" && ok) acc.push(i);
      if (state.reviewFilter === "wrong" && !ok) acc.push(i);
      return acc;
    }, []);
  }

  /* ===== Surgical Updates ===== */
  function selectAnswer(idx, letter) {
    const q = state.questions[idx];
    if (!q || state.submitted) return;
    if (state.mode === "practice" && state.answers[q.uid]) return;

    state.answers[q.uid] = letter;
    updateSingleCard(idx);
    updateNavPill(idx);
    updateStats();
  }

  function goToIndex(newIdx) {
    const oldIdx = state.currentIdx;
    state.currentIdx = newIdx;
    if (state.view === "single") {
      renderQuiz();
      if (oldIdx !== newIdx) {
        updateNavPill(oldIdx);
        updateNavPill(newIdx);
      }
      if (navPills[newIdx]) {
        navPills[newIdx].scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    } else {
      const el = document.getElementById("qcard_" + newIdx);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function buildQuestionCard(q, idx, total) {
    const selected = state.answers[q.uid];
    const revealed = isRevealed(q);
    const isRight = selected === q.correct;

    const card = document.createElement("article");
    card.id = "qcard_" + idx;
    card.className = "q-card";

    let statusHtml = "";
    if (revealed) {
      if (selected) {
        statusHtml = isRight
          ? '<span class="text-correct">✓ Chính xác</span>'
          : '<span class="text-wrong">✗ Sai · Đáp án: ' + q.correct + "</span>";
      } else {
        statusHtml = '<span class="text-warning">Chưa làm · Đáp án: ' + q.correct + "</span>";
      }
    }

    const meta = document.createElement("div");
    meta.className = "q-meta";
    meta.innerHTML =
      '<div class="q-tags">' +
      '<span class="q-num tabular">Câu ' + (idx + 1) + "/" + total + "</span>" +
      '<span class="q-source">' + escapeHtml(q.source) + " · #" + q.origCau + "</span>" +
      '<span class="q-section">' + escapeHtml(q.phan) + "</span>" +
      "</div>" +
      statusHtml;
    card.appendChild(meta);

    const title = document.createElement("h2");
    title.className = "q-title";
    title.textContent = q.cau_hoi;
    card.appendChild(title);

    const optsWrap = document.createElement("div");
    optsWrap.className = "options-list";

    q.options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";

      const isOptCorrect = revealed && opt.letter === q.correct;
      const isOptWrong = revealed && selected === opt.letter && opt.letter !== q.correct;
      const isOptSelected = !revealed && selected === opt.letter;

      let btnCls = "opt-btn";
      if (revealed) btnCls += " locked";
      if (isOptCorrect) btnCls += " opt-correct";
      else if (isOptWrong) btnCls += " opt-wrong";
      else if (isOptSelected) btnCls += " opt-selected";
      btn.className = btnCls;

      let badgeCls = "opt-letter";
      if (isOptCorrect) badgeCls += " badge-correct";
      else if (isOptWrong) badgeCls += " badge-wrong";
      else if (isOptSelected) badgeCls += " badge-selected";

      let tagHtml = "";
      if (isOptCorrect) {
        tagHtml = '<span class="opt-tag opt-tag-correct">✓ Đúng</span>';
      } else if (isOptWrong) {
        tagHtml = '<span class="opt-tag opt-tag-wrong">✗ Sai</span>';
      }

      btn.innerHTML =
        '<span class="' + badgeCls + '">' + opt.letter + "</span>" +
        '<span class="opt-text">' + escapeHtml(opt.text) + "</span>" +
        tagHtml;

      btn.addEventListener("click", () => selectAnswer(idx, opt.letter));
      optsWrap.appendChild(btn);
    });

    card.appendChild(optsWrap);
    return card;
  }

  function updateSingleCard(idx) {
    const oldEl = document.getElementById("qcard_" + idx);
    if (!oldEl) return;
    oldEl.replaceWith(buildQuestionCard(state.questions[idx], idx, state.questions.length));
  }

  function renderQuiz() {
    const container = $("quizContainer");
    container.innerHTML = "";

    const visible = getVisibleIndices();
    if (visible.length === 0) {
      container.innerHTML = '<div class="card"><p class="subtitle">Không có câu hỏi nào khớp với bộ lọc hiện tại.</p></div>';
      return;
    }

    if (state.view === "single") {
      if (!visible.includes(state.currentIdx)) {
        state.currentIdx = visible[0];
      }
      const pos = visible.indexOf(state.currentIdx);
      const q = state.questions[state.currentIdx];
      container.appendChild(buildQuestionCard(q, state.currentIdx, state.questions.length));

      const pager = document.createElement("div");
      pager.className = "pager-row";
      pager.innerHTML =
        '<button id="prevBtn" type="button" class="btn btn-outline"' + (pos === 0 ? " disabled" : "") + ">← Câu trước</button>" +
        '<span class="shortcut-hint">Phím tắt: A/B/C/D chọn · ←/→ chuyển câu</span>' +
        '<button id="nextBtn" type="button" class="btn btn-primary"' + (pos === visible.length - 1 ? " disabled" : "") + ">Câu tiếp →</button>";
      container.appendChild(pager);

      $("prevBtn").addEventListener("click", () => {
        if (pos > 0) goToIndex(visible[pos - 1]);
      });
      $("nextBtn").addEventListener("click", () => {
        if (pos < visible.length - 1) goToIndex(visible[pos + 1]);
      });
    } else {
      const frag = document.createDocumentFragment();
      visible.forEach((idx) => {
        frag.appendChild(buildQuestionCard(state.questions[idx], idx, state.questions.length));
      });
      container.appendChild(frag);
    }
  }

  function getPillClass(idx) {
    const q = state.questions[idx];
    const ans = state.answers[q.uid];
    const revealed = isRevealed(q);
    let cls = "nav-pill tabular";
    if (revealed && ans) {
      cls += ans === q.correct ? " pill-correct" : " pill-wrong";
    } else if (revealed && !ans) {
      cls += " pill-wrong";
    } else if (ans) {
      cls += " pill-selected";
    }
    if (state.view === "single" && idx === state.currentIdx) {
      cls += " pill-current";
    }
    return cls;
  }

  function buildNavGrid() {
    const grid = $("navGrid");
    grid.innerHTML = "";
    navPills = [];
    const frag = document.createDocumentFragment();
    state.questions.forEach((_, idx) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = getPillClass(idx);
      pill.textContent = idx + 1;
      pill.addEventListener("click", () => goToIndex(idx));
      navPills.push(pill);
      frag.appendChild(pill);
    });
    grid.appendChild(frag);
  }

  function updateNavPill(idx) {
    if (navPills[idx]) {
      navPills[idx].className = getPillClass(idx);
    }
  }

  function updateAllNavPills() {
    for (let i = 0; i < navPills.length; i++) {
      navPills[i].className = getPillClass(i);
    }
  }

  function updateStats() {
    const total = state.questions.length;
    let answered = 0;
    let correct = 0;
    let wrong = 0;

    state.questions.forEach((q) => {
      const ans = state.answers[q.uid];
      if (ans) {
        answered++;
        if (isRevealed(q)) {
          if (ans === q.correct) correct++;
          else wrong++;
        }
      }
    });

    $("statAnswered").textContent = answered + " / " + total;
    $("statCorrect").textContent = correct;
    $("statWrong").textContent = wrong;
    $("navCount").textContent = answered + "/" + total;

    const showLiveScore = state.mode === "practice" || state.submitted;
    $("statCorrectWrap").classList.toggle("hidden", !showLiveScore);
    $("statWrongWrap").classList.toggle("hidden", !showLiveScore);
    $("statScoreWrap").classList.toggle("hidden", !showLiveScore);
    if (showLiveScore && total > 0) {
      $("statScore").textContent = ((correct / total) * 10).toFixed(2) + " / 10";
    }

    const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
    $("progressBar").style.width = pct + "%";
  }

  /* ===== Submit & Grading ===== */
  function requestSubmit() {
    if (state.questions.length === 0 || state.submitted) return;
    const answered = Object.keys(state.answers).length;
    const remaining = state.questions.length - answered;
    if (remaining > 0) {
      $("confirmDesc").textContent =
        "Bạn còn " + remaining + "/" + state.questions.length + " câu chưa trả lời. Bạn có muốn nộp bài và chấm điểm ngay không?";
      $("confirmModal").classList.remove("hidden");
    } else {
      finalizeSubmit();
    }
  }

  function finalizeSubmit() {
    $("confirmModal").classList.add("hidden");
    state.submitted = true;

    const total = state.questions.length;
    let correct = 0;
    const wrongItems = [];
    const groupStats = {};
    const groupByChapter = state.chapter === "ALL";

    state.questions.forEach((q) => {
      const gKey = groupByChapter ? q.source : q.phan;
      if (!groupStats[gKey]) groupStats[gKey] = { total: 0, correct: 0 };
      groupStats[gKey].total++;
      if (state.answers[q.uid] === q.correct) {
        correct++;
        groupStats[gKey].correct++;
      } else {
        wrongItems.push(q);
      }
    });

    const ratio = total > 0 ? correct / total : 0;
    const score10 = (ratio * 10).toFixed(2);
    $("resultScoreBig").textContent = (ratio * 10).toFixed(1);

    const ring = $("scoreRingFill");
    ring.classList.remove("good", "mid", "low");
    ring.classList.add(ratio >= 0.8 ? "good" : ratio >= 0.5 ? "mid" : "low");
    ring.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
    requestAnimationFrame(() => {
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    });

    const badge = $("resultRankBadge");
    badge.className = "rank-badge " + (ratio >= 0.8 ? "rank-good" : ratio >= 0.5 ? "rank-mid" : "rank-low");
    badge.textContent =
      ratio >= 0.85 ? "🏆 Xuất sắc" : ratio >= 0.7 ? "👍 Khá tốt" : ratio >= 0.5 ? "✓ Đạt" : "📚 Cần ôn thêm";

    $("resultSubtitle").textContent =
      SUBJECTS[state.subject].name +
      " · Đạt " + score10 + " / 10 điểm (" + correct + "/" + total + " câu đúng)";
    $("resultBanner").classList.remove("hidden");

    const retryWrongBtn = $("retryWrongBtn");
    if (wrongItems.length > 0) {
      retryWrongBtn.textContent = "Ôn lại " + wrongItems.length + " câu sai";
      retryWrongBtn.classList.remove("hidden");
    } else {
      retryWrongBtn.classList.add("hidden");
    }

    const bd = $("sectionBreakdown");
    bd.innerHTML = "";
    Object.keys(groupStats).forEach((sec) => {
      const st = groupStats[sec];
      const pct = Math.round((st.correct / st.total) * 100);
      const tCls = pct >= 80 ? "good" : pct >= 50 ? "mid" : "low";
      const txtCls = pct >= 80 ? "text-correct" : pct >= 50 ? "text-warning" : "text-wrong";
      const div = document.createElement("div");
      div.className = "breakdown-item";
      div.innerHTML =
        '<div class="breakdown-top">' +
        '<span class="breakdown-name" title="' + escapeHtml(sec) + '">' + escapeHtml(sec) + "</span>" +
        '<span class="tabular ' + txtCls + '">' + st.correct + "/" + st.total + " (" + pct + "%)</span>" +
        "</div>" +
        '<div class="mini-bar"><div class="mini-bar-fill ' + tCls + '" style="width:' + pct + '%"></div></div>';
      bd.appendChild(div);
    });

    updateReviewFilterButtons();
    updateAllNavPills();
    updateStats();
    renderQuiz();
    $("resultBanner").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function updateReviewFilterButtons() {
    document.querySelectorAll(".rfilter-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.rfilter === state.reviewFilter);
    });
  }

  function switchSubject(sub) {
    if (state.subject === sub) return;
    state.subject = sub;
    state.level = "ALL";
    $("levelSelect").value = "ALL";
    populateChapters();
    prepareQuestions(null, "Đã chuyển sang môn " + SUBJECTS[sub].name);
  }

  /* ===== Events ===== */
  $("themeToggleBtn").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  $("subBtn_qth").addEventListener("click", () => switchSubject("qth"));
  $("subBtn_pldc").addEventListener("click", () => switchSubject("pldc"));

  $("presetRandom25").addEventListener("click", () => {
    state.limit = "25";
    prepareQuestions(null, "🎲 Đã tạo đề ngẫu nhiên 25 câu!");
  });
  $("presetAll").addEventListener("click", () => {
    state.limit = "ALL";
    prepareQuestions(null, "📚 Đang làm tất cả câu hỏi");
  });
  $("newRandom25Btn").addEventListener("click", () => {
    state.limit = "25";
    prepareQuestions(null, "🎲 Đã tạo đề ngẫu nhiên 25 câu mới!");
  });

  $("modePracticeBtn").addEventListener("click", () => {
    if (state.mode !== "practice") {
      state.mode = "practice";
      savePrefs();
      prepareQuestions(null, "⚡ Chế độ: Chấm điểm ngay");
    }
  });
  $("modeExamBtn").addEventListener("click", () => {
    if (state.mode !== "exam") {
      state.mode = "exam";
      savePrefs();
      prepareQuestions(null, "📝 Chế độ: Nộp bài mới chấm");
    }
  });

  $("chapterSelect").addEventListener("change", (e) => {
    state.chapter = e.target.value;
    prepareQuestions();
  });
  $("levelSelect").addEventListener("change", (e) => {
    state.level = e.target.value;
    prepareQuestions();
  });
  $("viewSelect").addEventListener("change", (e) => {
    state.view = e.target.value;
    savePrefs();
    updateAllNavPills();
    renderQuiz();
  });
  $("shuffleQ").addEventListener("change", (e) => {
    state.shuffleQ = e.target.checked;
    savePrefs();
    prepareQuestions();
  });
  $("shuffleOpt").addEventListener("change", (e) => {
    state.shuffleOpt = e.target.checked;
    savePrefs();
    prepareQuestions();
  });

  $("restartBtn").addEventListener("click", () => prepareQuestions(null, "↻ Đã làm mới đề!"));
  $("retryAllBtn").addEventListener("click", () => prepareQuestions(null, "↻ Bắt đầu làm lại!"));
  $("submitBtn").addEventListener("click", requestSubmit);

  $("confirmCancelBtn").addEventListener("click", () => $("confirmModal").classList.add("hidden"));
  $("confirmOkBtn").addEventListener("click", finalizeSubmit);
  $("confirmModal").addEventListener("click", (e) => {
    if (e.target === $("confirmModal")) $("confirmModal").classList.add("hidden");
  });

  $("retryWrongBtn").addEventListener("click", () => {
    const wrongUids = new Set(
      state.questions.filter((q) => state.answers[q.uid] !== q.correct).map((q) => q.uid)
    );
    const pool = getRawPool().filter((q) => wrongUids.has(q.uid));
    if (pool.length > 0) prepareQuestions(pool, "🎯 Ôn lại " + pool.length + " câu sai");
  });

  document.querySelectorAll(".rfilter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.reviewFilter = btn.dataset.rfilter;
      updateReviewFilterButtons();
      renderQuiz();
    });
  });

  document.addEventListener("keydown", (e) => {
    if (!$("confirmModal").classList.contains("hidden")) {
      if (e.key === "Escape") $("confirmModal").classList.add("hidden");
      return;
    }
    if (state.view !== "single") return;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    const visible = getVisibleIndices();
    const pos = visible.indexOf(state.currentIdx);
    if (e.key === "ArrowLeft" && pos > 0) {
      goToIndex(visible[pos - 1]);
    } else if (e.key === "ArrowRight" && pos < visible.length - 1) {
      goToIndex(visible[pos + 1]);
    } else {
      const keyMap = { a: "A", b: "B", c: "C", d: "D", "1": "A", "2": "B", "3": "C", "4": "D" };
      const letter = keyMap[e.key.toLowerCase()];
      if (letter && state.questions[state.currentIdx]) {
        selectAnswer(state.currentIdx, letter);
      }
    }
  });

  /* ===== Init ===== */
  initTheme();
  loadPrefs();
  populateChapters();
  prepareQuestions();
})();
