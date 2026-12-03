(() => {
  "use strict";

  const STORAGE_KEY = "haru-focus-v1";
  const RING_LENGTH = 2 * Math.PI * 142;
  const MODES = {
    focus: {
      minutes: 25,
      stateKo: "집중할 시간",
      stateZh: "专注时间",
      subKo: "25분 집중",
      subZh: "专注 25 分钟",
      runningKo: "집중 중",
      runningZh: "专注中"
    },
    short: {
      minutes: 5,
      stateKo: "짧은 휴식",
      stateZh: "短休息",
      subKo: "5분 휴식",
      subZh: "休息 5 分钟",
      runningKo: "휴식 중",
      runningZh: "休息中"
    },
    long: {
      minutes: 15,
      stateKo: "긴 휴식",
      stateZh: "长休息",
      subKo: "15분 휴식",
      subZh: "休息 15 分钟",
      runningKo: "휴식 중",
      runningZh: "休息中"
    }
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    today: $("todayLabel"),
    resetStats: $("resetStatsBtn"),
    ring: $("ringProgress"),
    digits: $("timerDigits"),
    state: $("timerState"),
    sub: $("timerSub"),
    start: $("startBtn"),
    startLabel: $("startLabel"),
    reset: $("resetBtn"),
    modes: Array.from(document.querySelectorAll(".mode")),
    taskForm: $("taskForm"),
    taskInput: $("taskInput"),
    taskList: $("taskList"),
    taskCount: $("taskCount"),
    empty: $("emptyState"),
    formError: $("formError"),
    statSessions: $("statSessions"),
    statMinutes: $("statMinutes"),
    statTasks: $("statTasks"),
    toast: $("toast")
  };

  let state = loadState();
  let mode = "focus";
  let running = false;
  let remaining = MODES.focus.minutes * 60;
  let endAt = 0;
  let ticker = null;
  let toastTimer = null;
  let audioCtx = null;

  function localDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function defaultState() {
    return {
      tasks: [],
      stats: { date: localDateKey(), sessions: 0, focusMinutes: 0 }
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      return {
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks.filter(t => t && typeof t.text === "string") : [],
        stats: {
          date: parsed.stats && parsed.stats.date ? parsed.stats.date : base.stats.date,
          sessions: Number(parsed.stats && parsed.stats.sessions) || 0,
          focusMinutes: Number(parsed.stats && parsed.stats.focusMinutes) || 0
        }
      };
    } catch {
      return defaultState();
    }
  }

  function ensureToday() {
    const today = localDateKey();
    if (state.stats.date !== today) {
      state.stats = { date: today, sessions: 0, focusMinutes: 0 };
      saveState();
    }
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
  }

  function setDateLabel() {
    const now = new Date();
    const ko = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short" }).format(now);
    const zh = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", weekday: "short" }).format(now);
    els.today.textContent = `${ko} · ${zh}`;
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function activeMode() { return MODES[mode]; }

  function renderTimer() {
    const cfg = activeMode();
    els.digits.textContent = formatTime(remaining);
    els.sub.textContent = `${cfg.subKo} · ${cfg.subZh}`;
    els.state.textContent = running
      ? `${cfg.runningKo} · ${cfg.runningZh}`
      : `${cfg.stateKo} · ${cfg.stateZh}`;
    els.startLabel.innerHTML = running
      ? '일시정지 <span class="zh">暂停</span>'
      : '시작 <span class="zh">开始</span>';
    els.start.querySelector(".play-icon").textContent = running ? "Ⅱ" : "▶";
    const total = cfg.minutes * 60;
    const progress = Math.max(0, Math.min(1, remaining / total));
    els.ring.style.strokeDashoffset = String(RING_LENGTH * (1 - progress));
    document.title = running
      ? `${formatTime(remaining)} · 하루 집중 每日专注`
      : "하루 집중 · 每日专注";
  }

  function updateModeButtons() {
    els.modes.forEach(btn => {
      const on = btn.dataset.mode === mode;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", String(on));
    });
  }

  function setMode(next, silent = false) {
    if (!MODES[next]) return;
    stopTicker();
    running = false;
    mode = next;
    remaining = MODES[mode].minutes * 60;
    updateModeButtons();
    renderTimer();
    if (!silent) toast(`모드를 변경했습니다. <span class="zh">已切换模式。</span>`);
  }

  function startPause() {
    if (running) {
      pauseTimer();
      return;
    }
    if (remaining <= 0) remaining = activeMode().minutes * 60;
    running = true;
    endAt = Date.now() + remaining * 1000;
    ticker = window.setInterval(tick, 250);
    renderTimer();
  }

  function pauseTimer() {
    if (!running) return;
    remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    running = false;
    stopTicker();
    renderTimer();
    if (remaining > 0) toast(`일시정지했습니다. <span class="zh">已暂停。</span>`);
  }

  function stopTicker() {
    if (ticker !== null) {
      window.clearInterval(ticker);
      ticker = null;
    }
  }

  function tick() {
    ensureToday();
    remaining = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    renderTimer();
    if (remaining <= 0) completeTimer();
  }

  function completeTimer() {
    stopTicker();
    running = false;
    const cfg = activeMode();
    if (mode === "focus") {
      ensureToday();
      state.stats.sessions += 1;
      state.stats.focusMinutes += cfg.minutes;
      saveState();
      renderStats();
      playChime();
      toast(`집중 완료! <span class="zh">专注完成！</span>`);
      setMode("short", true);
    } else {
      playChime();
      toast(`휴식 완료! <span class="zh">休息结束！</span>`);
      setMode("focus", true);
    }
    remaining = activeMode().minutes * 60;
    renderTimer();
  }

  function resetTimer() {
    stopTicker();
    running = false;
    remaining = activeMode().minutes * 60;
    renderTimer();
    toast(`타이머를 초기화했습니다. <span class="zh">计时器已重置。</span>`);
  }

  function renderTasks() {
    els.taskList.innerHTML = "";
    els.empty.classList.toggle("hidden", state.tasks.length > 0);
    const done = state.tasks.filter(t => t.done).length;
    els.taskCount.textContent = `${done} / ${state.tasks.length}`;

    state.tasks.forEach(task => {
      const li = document.createElement("li");
      li.className = `task-item${task.done ? " done" : ""}`;
      li.dataset.id = task.id;

      const check = document.createElement("button");
      check.type = "button";
      check.className = "task-check";
      check.textContent = task.done ? "✓" : "";
      check.setAttribute("aria-label", task.done
        ? "완료 취소 / 取消完成"
        : "완료 표시 / 标记完成");
      check.addEventListener("click", () => toggleTask(task.id));

      const span = document.createElement("span");
      span.className = "task-text";
      span.textContent = task.text;

      const del = document.createElement("button");
      del.type = "button";
      del.className = "task-delete";
      del.textContent = "×";
      del.title = "삭제 / 删除";
      del.setAttribute("aria-label", "삭제 / 删除");
      del.addEventListener("click", () => deleteTask(task.id));

      li.append(check, span, del);
      els.taskList.appendChild(li);
    });
  }

  function renderStats() {
    ensureToday();
    els.statSessions.textContent = String(state.stats.sessions);
    els.statMinutes.textContent = String(state.stats.focusMinutes);
    els.statTasks.textContent = String(state.tasks.filter(t => t.done).length);
  }

  function addTask(text) {
    state.tasks.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      text,
      done: false
    });
    saveState();
    renderTasks();
    renderStats();
  }

  function toggleTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    task.done = !task.done;
    saveState();
    renderTasks();
    renderStats();
    toast(task.done
      ? `완료했습니다. <span class="zh">已完成。</span>`
      : `다시 할 일로 표시했습니다. <span class="zh">已标记为未完成。</span>`);
  }

  function deleteTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    state.tasks = state.tasks.filter(t => t.id !== id);
    saveState();
    renderTasks();
    renderStats();
    toast(`삭제했습니다. <span class="zh">已删除。</span>`);
  }

  function showFormError(message) {
    els.formError.textContent = message;
  }

  function toast(message) {
    els.toast.innerHTML = message;
    els.toast.classList.add("show");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove("show"), 2400);
  }

  function playChime() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      [880, 1174, 1480].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.3);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.34);
      });
    } catch { /* audio is optional */ }
  }

  // Events
  els.start.addEventListener("click", startPause);
  els.reset.addEventListener("click", resetTimer);
  els.modes.forEach(btn => btn.addEventListener("click", () => setMode(btn.dataset.mode)));

  els.taskForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = els.taskInput.value.trim();
    if (!value) {
      showFormError("할 일을 입력해 주세요. / 请输入任务。");
      els.taskInput.focus();
      return;
    }
    if (value.length > 80) {
      showFormError("80자 이내로 입력해 주세요. / 请输入 80 个字符以内。");
      return;
    }
    showFormError("");
    els.taskInput.value = "";
    addTask(value);
    toast(`할 일을 추가했습니다. <span class="zh">已添加任务。</span>`);
  });

  els.taskInput.addEventListener("input", () => {
    if (els.formError.textContent) showFormError("");
  });

  els.resetStats.addEventListener("click", () => {
    const ok = window.confirm("오늘 기록을 초기화할까요? / 要重置今日记录吗？");
    if (!ok) return;
    ensureToday();
    state.stats = { date: localDateKey(), sessions: 0, focusMinutes: 0 };
    saveState();
    renderStats();
    toast(`오늘 기록을 초기화했습니다. <span class="zh">今日记录已重置。</span>`);
  });

  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space") return;
    const tag = (event.target && event.target.tagName) || "";
    if (["INPUT", "TEXTAREA", "BUTTON", "SELECT"].includes(tag)) return;
    event.preventDefault();
    startPause();
  });

  // Init
  const demoMode = new URLSearchParams(window.location.search).has("demo");
  if (demoMode && state.tasks.length === 0) {
    state.tasks = [
      { id: "demo-1", text: "포트폴리오 초안 작성 / 起草作品集初稿", done: false },
      { id: "demo-2", text: "운동 30분 / 运动 30 分钟", done: true },
      { id: "demo-3", text: "책 20페이지 읽기 / 阅读 20 页", done: false }
    ];
  }
  ensureToday();
  setDateLabel();
  updateModeButtons();
  renderTimer();
  renderTasks();
  renderStats();
  els.ring.style.strokeDasharray = String(RING_LENGTH);
})();
