/* =========================================================
   GERMAN MASTER — script.js
   Vanilla JS, no framework, no backend.
   All questions are loaded from questions.json (no hardcoding).
   ========================================================= */

(() => {
  "use strict";

  /* ---------------------------------------------------------
     Constants / storage keys
  --------------------------------------------------------- */
  const STORAGE_SESSION = "gm_session_v1";
  const STORAGE_STATS   = "gm_stats_v1";
  const XP_PER_CORRECT  = 10;
  const PREPOSITIONS    = ["an","auf","mit","für","von","zu","über","um","vor","nach","aus","bei","gegen","in","sich","A","D"];

  /* ---------------------------------------------------------
     DOM references
  --------------------------------------------------------- */
  const $ = (id) => document.getElementById(id);

  const screens = {
    home:   $("screen-home"),
    quiz:   $("screen-quiz"),
    result: $("screen-result"),
  };

  const el = {
    // home
    statTotal: $("statTotal"),
    statBest: $("statBest"),
    homeProgressPct: $("homeProgressPct"),
    homeProgressFill: $("homeProgressFill"),
    btnStart: $("btnStart"),
    btnResume: $("btnResume"),
    // quiz
    qIndex: $("qIndex"),
    qTotal: $("qTotal"),
    xpVal: $("xpVal"),
    dotTrack: $("dotTrack"),
    qCard: $("qCard"),
    qSentence: $("qSentence"),
    btnHint: $("btnHint"),
    hintText: $("hintText"),
    answerInput: $("answerInput"),
    btnCheck: $("btnCheck"),
    feedback: $("feedback"),
    feedbackBadge: $("feedbackBadge"),
    diffBlock: $("diffBlock"),
    diffLine: $("diffLine"),
    btnNext: $("btnNext"),
    btnNextLabel: $("btnNextLabel"),
    btnQuitQuiz: $("btnQuitQuiz"),
    btnDarkToggle: $("btnDarkToggle"),
    // result
    resultTitle: $("resultTitle"),
    gaugeFill: $("gaugeFill"),
    gaugeScore: $("gaugeScore"),
    resAccuracy: $("resAccuracy"),
    resXp: $("resXp"),
    wrongList: $("wrongList"),
    wrongItems: $("wrongItems"),
    btnRetryWrong: $("btnRetryWrong"),
    btnShuffleRestart: $("btnShuffleRestart"),
    btnHome: $("btnHome"),
    tokenField: $("tokenField"),
    confettiCanvas: $("confettiCanvas"),
  };

  /* ---------------------------------------------------------
     Global state
  --------------------------------------------------------- */
  let ALL_QUESTIONS = [];   // full bank, straight from questions.json
  let order = [];           // array of question ids in play order for current run
  let currentPos = 0;       // index into `order`
  let score = 0;
  let xp = 0;
  let wrongLog = [];        // { id, yourAnswer, correctAnswer, indonesia }
  let answered = false;     // has current question been checked yet
  let hintRevealed = false;
  let retryPoolMode = false; // are we currently running a "retry wrong" session

  /* ---------------------------------------------------------
     Utilities
  --------------------------------------------------------- */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function showScreen(name) {
    Object.entries(screens).forEach(([key, node]) => {
      node.hidden = key !== name;
    });
  }

  function getQuestionById(id) {
    return ALL_QUESTIONS.find((q) => q.id === id);
  }

  function saveSession() {
    const payload = { order, currentPos, score, xp, wrongLog, retryPoolMode };
    try {
      localStorage.setItem(STORAGE_SESSION, JSON.stringify(payload));
    } catch (e) { /* storage unavailable — fail silently */ }
  }

  function clearSession() {
    try { localStorage.removeItem(STORAGE_SESSION); } catch (e) {}
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function getStats() {
    try {
      const raw = localStorage.getItem(STORAGE_STATS);
      return raw ? JSON.parse(raw) : { bestAccuracy: 0, totalXp: 0, attempts: 0 };
    } catch (e) { return { bestAccuracy: 0, totalXp: 0, attempts: 0 }; }
  }

  function saveStats(stats) {
    try { localStorage.setItem(STORAGE_STATS, JSON.stringify(stats)); } catch (e) {}
  }

  /* ---------------------------------------------------------
     Load questions.json (single source of truth for content)
  --------------------------------------------------------- */
  async function loadQuestions() {
    const res = await fetch("questions.json");
    if (!res.ok) throw new Error("Gagal memuat questions.json");
    const data = await res.json();
    return data;
  }

  /* ---------------------------------------------------------
     Ambient background tokens (visual signature — floats the
     actual prepositions from the lesson content)
  --------------------------------------------------------- */
  function spawnTokenField() {
    const count = window.innerWidth < 600 ? 10 : 18;
    let html = "";
    for (let i = 0; i < count; i++) {
      const word = PREPOSITIONS[Math.floor(Math.random() * PREPOSITIONS.length)];
      const left = Math.random() * 100;
      const size = 13 + Math.random() * 16;
      const duration = 22 + Math.random() * 26;
      const delay = -Math.random() * duration;
      const top = 100 + Math.random() * 20;
      html += `<span class="token" style="left:${left}%; top:${top}vh; font-size:${size}px; animation-duration:${duration}s; animation-delay:${delay}s;">${word}</span>`;
    }
    el.tokenField.innerHTML = html;
  }

  /* ---------------------------------------------------------
     HOME SCREEN
  --------------------------------------------------------- */
  function renderHome() {
    el.statTotal.textContent = ALL_QUESTIONS.length;
    const stats = getStats();
    el.statBest.textContent = `${stats.bestAccuracy}%`;

    const session = loadSession();
    if (session && session.order && session.currentPos < session.order.length) {
      const pct = Math.round((session.currentPos / session.order.length) * 100);
      el.homeProgressPct.textContent = `${pct}%`;
      el.homeProgressFill.style.width = `${pct}%`;
      el.btnResume.hidden = false;
    } else {
      el.homeProgressPct.textContent = "0%";
      el.homeProgressFill.style.width = "0%";
      el.btnResume.hidden = true;
    }
  }

  function startNewQuiz(shuffled = true, pool = null) {
    const ids = (pool || ALL_QUESTIONS.map((q) => q.id));
    order = shuffled ? shuffle(ids) : ids.slice();
    currentPos = 0;
    score = 0;
    xp = 0;
    wrongLog = [];
    retryPoolMode = !!pool;
    saveSession();
    beginQuizScreen();
  }

  function resumeQuiz() {
    const session = loadSession();
    if (!session) return startNewQuiz();
    order = session.order;
    currentPos = session.currentPos;
    score = session.score;
    xp = session.xp;
    wrongLog = session.wrongLog || [];
    retryPoolMode = !!session.retryPoolMode;
    beginQuizScreen();
  }

  /* ---------------------------------------------------------
     QUIZ SCREEN
  --------------------------------------------------------- */
  function beginQuizScreen() {
    showScreen("quiz");
    el.qTotal.textContent = order.length;
    buildDotTrack();
    renderQuestion();
  }

  function buildDotTrack() {
    let html = "";
    for (let i = 0; i < order.length; i++) {
      html += `<div class="seg" data-seg="${i}"></div>`;
    }
    el.dotTrack.innerHTML = html;
    syncDotTrack();
  }

  function syncDotTrack() {
    const segs = el.dotTrack.querySelectorAll(".seg");
    segs.forEach((seg, i) => {
      seg.classList.remove("is-done", "is-current", "is-correct", "is-wrong");
      if (i === currentPos) seg.classList.add("is-current");
    });
  }

  function markDot(index, correct) {
    const seg = el.dotTrack.querySelector(`.seg[data-seg="${index}"]`);
    if (!seg) return;
    seg.classList.remove("is-current");
    seg.classList.add("is-done", correct ? "is-correct" : "is-wrong");
  }

  function renderQuestion() {
    answered = false;
    hintRevealed = false;

    const qId = order[currentPos];
    const q = getQuestionById(qId);

    el.qIndex.textContent = currentPos + 1;
    el.xpVal.textContent = xp;
    el.qSentence.textContent = q.indonesia;
    el.hintText.textContent = "";
    el.answerInput.value = "";
    el.answerInput.disabled = false;
    el.btnCheck.hidden = false;
    el.btnCheck.disabled = false;
    el.feedback.hidden = true;
    el.qCard.classList.remove("is-correct", "is-wrong");
    syncDotTrack();

    el.answerInput.focus();
  }

  function revealHint() {
    const qId = order[currentPos];
    const q = getQuestionById(qId);
    hintRevealed = true;
    el.hintText.textContent = q.hint || "";
  }

  /* --- STRICT MODE comparison: pure, unmodified string equality --- */
  function isStrictlyCorrect(userInput, correctAnswer) {
    return userInput === correctAnswer; // no trim(), no toLowerCase(), no normalize()
  }

  /* --- Character-level diff renderer: the app's signature element ---
     Shows exactly where the typed answer diverges from the exact
     required syntax (case, spacing, "+", parentheses, "sich", A/D). */
  function renderDiff(userInput, correctAnswer) {
    let out = "";
    const len = Math.max(userInput.length, correctAnswer.length);
    for (let i = 0; i < correctAnswer.length; i++) {
      const c = correctAnswer[i];
      const match = i < userInput.length && userInput[i] === c;
      const safeChar = escapeHtml(c === " " ? "\u00A0" : c);
      out += `<span class="${match ? "ok" : "bad"}">${safeChar}</span>`;
    }
    if (userInput.length > correctAnswer.length) {
      const extra = userInput.slice(correctAnswer.length);
      out += `<span class="extra">${escapeHtml(extra)}</span>`;
    }
    return out;
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function checkAnswer() {
    if (answered) return;
    const qId = order[currentPos];
    const q = getQuestionById(qId);
    const userInput = el.answerInput.value; // untouched — no trim, per strict mode

    const correct = isStrictlyCorrect(userInput, q.answer);
    answered = true;
    el.answerInput.disabled = true;
    el.btnCheck.disabled = true;

    el.feedback.hidden = false;

    if (correct) {
      score += 1;
      xp += XP_PER_CORRECT;
      el.qCard.classList.add("is-correct");
      el.feedbackBadge.className = "feedback__badge correct";
      el.feedbackBadge.textContent = `✅ Correct! +${XP_PER_CORRECT} XP`;
      el.diffBlock.hidden = true;
      markDot(currentPos, true);
    } else {
      el.qCard.classList.add("is-wrong");
      el.feedbackBadge.className = "feedback__badge wrong";
      el.feedbackBadge.textContent = "❌ Wrong";
      el.diffBlock.hidden = false;
      el.diffLine.innerHTML = renderDiff(userInput, q.answer);
      wrongLog.push({
        id: q.id,
        indonesia: q.indonesia,
        yourAnswer: userInput,
        correctAnswer: q.answer,
      });
      markDot(currentPos, false);
    }

    el.xpVal.textContent = xp;
    el.btnNextLabel.textContent = currentPos === order.length - 1 ? "Finish" : "Next";
    saveSession();
    el.btnNext.focus();
  }

  function goNext() {
    if (!answered) return;
    if (currentPos < order.length - 1) {
      currentPos += 1;
      saveSession();
      renderQuestion();
    } else {
      finishQuiz();
    }
  }

  /* ---------------------------------------------------------
     RESULT SCREEN
  --------------------------------------------------------- */
  function finishQuiz() {
    const total = order.length;
    const accuracy = total > 0 ? Math.round((score / total) * 100) : 0;

    // persist best stats
    const stats = getStats();
    stats.attempts = (stats.attempts || 0) + 1;
    stats.totalXp = (stats.totalXp || 0) + xp;
    if (accuracy > (stats.bestAccuracy || 0)) stats.bestAccuracy = accuracy;
    saveStats(stats);

    clearSession();
    renderResult(total, accuracy);
    showScreen("result");
  }

  function renderResult(total, accuracy) {
    el.resultTitle.textContent = accuracy === 100 ? "Sempurna! 🎉" : "Quiz Selesai!";
    el.gaugeScore.textContent = `${score}/${total}`;
    el.resAccuracy.textContent = `${accuracy}%`;
    el.resXp.textContent = xp;

    // animate gauge
    const circumference = 2 * Math.PI * 70;
    const offset = circumference - (accuracy / 100) * circumference;
    el.gaugeFill.style.stroke = accuracy === 100 ? "var(--green)" : "var(--gold)";
    requestAnimationFrame(() => {
      el.gaugeFill.style.strokeDasharray = `${circumference}`;
      el.gaugeFill.style.strokeDashoffset = `${circumference}`;
      requestAnimationFrame(() => {
        el.gaugeFill.style.strokeDashoffset = `${offset}`;
      });
    });

    if (wrongLog.length > 0) {
      el.wrongList.hidden = false;
      el.btnRetryWrong.hidden = false;
      el.wrongItems.innerHTML = wrongLog
        .map(
          (w) => `
        <div class="wrong-item">
          <div class="wrong-item__q">${escapeHtml(w.indonesia)}</div>
          <div class="wrong-item__answers">
            <span class="wrong-item__your">Jawabanmu: ${escapeHtml(w.yourAnswer) || "<i>(kosong)</i>"}</span>
            <span class="wrong-item__correct">Jawaban benar: ${escapeHtml(w.correctAnswer)}</span>
          </div>
        </div>`
        )
        .join("");
    } else {
      el.wrongList.hidden = true;
      el.btnRetryWrong.hidden = true;
    }

    if (accuracy === 100) fireConfetti();
  }

  /* ---------------------------------------------------------
     Confetti (lightweight canvas, no deps)
  --------------------------------------------------------- */
  function fireConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.style.display = "block";

    const colors = ["#f2c14e", "#3ddc97", "#ef4a5f", "#edeff3"];
    const pieces = Array.from({ length: 140 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.5,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 10,
      vy: 2 + Math.random() * 3,
      vx: -1.5 + Math.random() * 3,
      rot: Math.random() * Math.PI,
      vr: -0.2 + Math.random() * 0.4,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    let frame = 0;
    const maxFrames = 220;

    function tick() {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pieces.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (frame < maxFrames) {
        requestAnimationFrame(tick);
      } else {
        canvas.style.display = "none";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(tick);
  }

  /* ---------------------------------------------------------
     Dark mode toggle (default is dark; toggle to light theme)
  --------------------------------------------------------- */
  function toggleTheme() {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    document.documentElement.setAttribute("data-theme", isLight ? "dark" : "light");
    try { localStorage.setItem("gm_theme", isLight ? "dark" : "light"); } catch (e) {}
  }

  function restoreTheme() {
    try {
      const saved = localStorage.getItem("gm_theme");
      if (saved) document.documentElement.setAttribute("data-theme", saved);
    } catch (e) {}
  }

  /* ---------------------------------------------------------
     Event wiring
  --------------------------------------------------------- */
  function wireEvents() {
    el.btnStart.addEventListener("click", () => startNewQuiz(true));
    el.btnResume.addEventListener("click", resumeQuiz);

    el.btnHint.addEventListener("click", revealHint);

    el.btnCheck.addEventListener("click", checkAnswer);
    el.answerInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        if (!answered) checkAnswer();
        else goNext();
      }
    });

    el.btnNext.addEventListener("click", goNext);

    el.btnQuitQuiz.addEventListener("click", () => {
      saveSession();
      showScreen("home");
      renderHome();
    });

    el.btnDarkToggle.addEventListener("click", toggleTheme);

    el.btnHome.addEventListener("click", () => {
      showScreen("home");
      renderHome();
    });

    el.btnShuffleRestart.addEventListener("click", () => startNewQuiz(true));

    el.btnRetryWrong.addEventListener("click", () => {
      const ids = wrongLog.map((w) => w.id);
      startNewQuiz(true, ids);
    });
  }

  /* ---------------------------------------------------------
     Boot
  --------------------------------------------------------- */
  async function boot() {
    restoreTheme();
    spawnTokenField();
    wireEvents();

    try {
      ALL_QUESTIONS = await loadQuestions();
    } catch (err) {
      el.qSentence.textContent =
        "Gagal memuat questions.json. Jika Anda membuka file ini langsung (file://) di Chrome, jalankan lewat server lokal (mis. VS Code Live Server) atau gunakan Firefox.";
      console.error(err);
      return;
    }

    renderHome();
    showScreen("home");
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
