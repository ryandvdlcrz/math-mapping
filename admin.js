import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  limit,
  query,
  updateDoc,
  where,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDelXji9HsTdn-NMKwsGxvYSyeqlqZ4I-A",
  authDomain: "math-mapping.firebaseapp.com",
  projectId: "math-mapping",
  storageBucket: "math-mapping.firebasestorage.app",
  messagingSenderId: "137193925130",
  appId: "1:137193925130:web:a782c2c92419b30d534df3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export const POLYA_STEPS = [
  { key: "step1", short: "Step 1: Understand", label: "1. Scout Base (Understand)" },
  { key: "step2", short: "Step 2: Devise Plan", label: "2. Map Route (Devise Plan)" },
  { key: "step3", short: "Step 3: Compute", label: "3. Deploy Troops (Compute)" },
  { key: "step4", short: "Step 4: Look Back", label: "4. Check Victory (Look Back)" }
];

const MISSIONS_ORDER = ["Easy Mission", "Average Mission", "Hard Mission", "Bonus Mission"];

let dbRef = db;
let toastTimeout = null;
let toastFn = showAdminToast;
let unsubPlayers = null;
let unsubAttempts = null;

let rawPlayers = [];
let rawAttempts = [];
let attemptsPermissionError = false;
let activeAdminTab = "overview";
let selectedReportUid = null;
let listenersBound = false;
const expandedQuestionIds = new Set();

function showAdminToast(message) {
  const toast = document.getElementById("coc-toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.add("hidden");
  }, 2600);
}

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts === "number") return ts;
  if (typeof ts === "string") {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  return 0;
}

function formatRelativeTime(ts) {
  const ms = toMillis(ts);
  if (!ms) return "Never";
  const diff = Math.max(0, Date.now() - ms);
  const sec = Math.floor(diff / 1000);
  if (sec < 30) return "Just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

function formatDateTime(ts) {
  const ms = toMillis(ts);
  if (!ms) return "—";
  return new Date(ms).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatDuration(ms) {
  if (!ms || ms <= 0) return "—";
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const remSec = Math.round(sec % 60);
  return `${mins}m ${remSec}s`;
}

function pct(correct, total) {
  if (!total) return null;
  return Math.round((correct / total) * 100);
}

function barTierClass(percent) {
  if (percent === null || percent === undefined) return "medium";
  if (percent >= 80) return "strong";
  if (percent >= 60) return "medium";
  return "weak";
}

function getQuestionsCatalog() {
  if (typeof gameQuestions !== "undefined" && Array.isArray(gameQuestions)) {
    return gameQuestions;
  }
  return Array.isArray(window.gameQuestions) ? window.gameQuestions : [];
}

function getQuestionMeta(questionId) {
  return getQuestionsCatalog().find(q => Number(q.id) === Number(questionId)) || null;
}

function getStudentAnalytics(player) {
  const base = {
    totalAttempts: 0,
    correctAttempts: 0,
    wrongAttempts: 0,
    firstTryCorrect: 0,
    firstTryTotal: 0,
    totalResponseTimeMs: 0,
    questionsCompleted: 0,
    questionsDefeated: 0,
    missionsCompleted: 0,
    hintsUsed: 0,
    freezesUsed: 0,
    ragesUsed: 0,
    byStep: {
      step1: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
      step2: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
      step3: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
      step4: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 }
    },
    byMission: {},
    byQuestion: {}
  };

  const a = player?.analytics;
  if (a && typeof a === "object" && (a.totalAttempts > 0 || a.questionsCompleted > 0 || a.questionsDefeated > 0)) {
    const merged = {
      ...base,
      ...a,
      byStep: { ...base.byStep },
      byMission: { ...(a.byMission || {}) },
      byQuestion: { ...(a.byQuestion || {}) }
    };
    POLYA_STEPS.forEach(s => {
      merged.byStep[s.key] = { ...base.byStep[s.key], ...(a.byStep?.[s.key] || {}) };
    });
    return merged;
  }

  // Fallback: compute from rawAttempts if analytics summary is absent
  const studentAttempts = rawAttempts.filter(att => att.uid === player.uid);
  studentAttempts.forEach(att => {
    base.totalAttempts += 1;
    if (att.isCorrect) base.correctAttempts += 1;
    else base.wrongAttempts += 1;
    if (att.attemptNumberOnStep === 1) {
      base.firstTryTotal += 1;
      if (att.isCorrect) base.firstTryCorrect += 1;
    }
    base.totalResponseTimeMs += att.responseTimeMs || 0;
    if (att.usedHint) base.hintsUsed += 1;

    if (base.byStep[att.stepKey]) {
      base.byStep[att.stepKey].attempts += 1;
      if (att.isCorrect) base.byStep[att.stepKey].correct += 1;
      else base.byStep[att.stepKey].wrong += 1;
      base.byStep[att.stepKey].totalTimeMs += att.responseTimeMs || 0;
    }

    const qKey = String(att.questionId);
    if (!base.byQuestion[qKey]) {
      base.byQuestion[qKey] = {
        attempts: 0,
        correct: 0,
        wrong: 0,
        completed: 0,
        defeated: 0,
        totalTimeMs: 0,
        hintsUsed: 0,
        stepMistakes: { step1: 0, step2: 0, step3: 0, step4: 0 },
        wrongChoices: {}
      };
    }
    const qEntry = base.byQuestion[qKey];
    qEntry.attempts += 1;
    if (att.isCorrect) qEntry.correct += 1;
    else {
      qEntry.wrong += 1;
      if (qEntry.stepMistakes[att.stepKey] !== undefined) {
        qEntry.stepMistakes[att.stepKey] += 1;
      }
      if (att.selectedOption) {
        qEntry.wrongChoices[att.selectedOption] = (qEntry.wrongChoices[att.selectedOption] || 0) + 1;
      }
    }
    qEntry.totalTimeMs += att.responseTimeMs || 0;
  });

  return base;
}

function getStudentLiveStatus(player) {
  const lastActiveMs = toMillis(player.lastActiveAt);
  const act = player.currentActivity || null;
  const actMs = toMillis(act?.updatedAt) || lastActiveMs;
  const recentThreshold = 5 * 60 * 1000;
  const isRecent = actMs > 0 && Date.now() - actMs < recentThreshold;

  if (act?.status === "playing" && isRecent) {
    const stepText = act.step ? ` • Step ${act.step}/4` : "";
    const itemText = act.questionId ? ` • Item ${act.questionId}` : "";
    return {
      state: "playing",
      badge: "Playing Now",
      detail: `${act.mission || "Mission"}${itemText}${stepText}`
    };
  }
  if (act?.status !== "offline" && isRecent) {
    return {
      state: "online",
      badge: "Online",
      detail: act?.location === "village" ? "In My Village & Spells" : "On Campaign Map"
    };
  }
  return {
    state: "offline",
    badge: "Offline",
    detail: lastActiveMs ? `Last active ${formatRelativeTime(lastActiveMs)}` : "No activity yet"
  };
}

function analyzeStudentStrengthsAndStruggles(player, analytics) {
  const stepStats = POLYA_STEPS.map(step => {
    const s = analytics.byStep[step.key] || { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 };
    return {
      ...step,
      attempts: s.attempts,
      correct: s.correct,
      wrong: s.wrong,
      accuracy: pct(s.correct, s.attempts),
      avgTimeMs: s.attempts ? Math.round(s.totalTimeMs / s.attempts) : 0
    };
  }).filter(s => s.attempts > 0);

  const sortedStepsBest = [...stepStats].sort((a, b) => (b.accuracy - a.accuracy) || (b.attempts - a.attempts));
  const sortedStepsWorst = [...stepStats].sort((a, b) => (a.accuracy - b.accuracy) || (b.wrong - a.wrong));

  const strongSteps = sortedStepsBest.filter(s => s.accuracy >= 75);
  const weakSteps = sortedStepsWorst.filter(s => s.accuracy < 75 || s.wrong > 0);

  const questionEntries = Object.entries(analytics.byQuestion || {})
    .map(([qId, qd]) => {
      const meta = getQuestionMeta(qId);
      const accuracy = pct(qd.correct, qd.attempts);
      return {
        questionId: Number(qId),
        mission: meta?.mission || "Mission",
        problem: meta?.problem || `Question #${qId}`,
        attempts: qd.attempts || 0,
        correct: qd.correct || 0,
        wrong: qd.wrong || 0,
        completed: qd.completed || 0,
        defeated: qd.defeated || 0,
        hintsUsed: qd.hintsUsed || 0,
        avgTimeMs: qd.attempts ? Math.round((qd.totalTimeMs || 0) / qd.attempts) : 0,
        accuracy,
        stepMistakes: qd.stepMistakes || {},
        wrongChoices: qd.wrongChoices || {}
      };
    })
    .filter(q => q.attempts > 0);

  const strongQuestions = [...questionEntries]
    .filter(q => q.accuracy >= 80 && q.defeated === 0)
    .sort((a, b) => (b.accuracy - a.accuracy) || (b.completed - a.completed));

  const struggledQuestions = [...questionEntries]
    .filter(q => q.wrong > 0 || q.defeated > 0 || (q.accuracy !== null && q.accuracy < 75))
    .sort((a, b) => (a.accuracy - b.accuracy) || (b.wrong - a.wrong));

  const missionStats = MISSIONS_ORDER.map(m => {
    const ms = analytics.byMission?.[m] || { attempts: 0, correct: 0, wrong: 0, completed: 0, defeated: 0 };
    return {
      mission: m,
      ...ms,
      accuracy: pct(ms.correct, ms.attempts)
    };
  }).filter(m => m.attempts > 0);

  return {
    stepStats,
    strongSteps: strongSteps.length ? strongSteps : sortedStepsBest.slice(0, 1),
    weakSteps: weakSteps.length ? weakSteps : [],
    strongQuestions,
    struggledQuestions,
    questionEntries,
    missionStats
  };
}

function buildStudentRows() {
  return rawPlayers
    .filter(p => p.role !== "admin")
    .map(player => {
      const analytics = getStudentAnalytics(player);
      const live = getStudentLiveStatus(player);
      const insights = analyzeStudentStrengthsAndStruggles(player, analytics);
      const accuracy = pct(analytics.correctAttempts, analytics.totalAttempts);
      const firstTryAcc = pct(analytics.firstTryCorrect, analytics.firstTryTotal);
      const avgTimeMs = analytics.totalAttempts
        ? Math.round(analytics.totalResponseTimeMs / analytics.totalAttempts)
        : 0;
      return {
        player,
        analytics,
        live,
        insights,
        accuracy,
        firstTryAcc,
        avgTimeMs
      };
    });
}

function buildQuestionAggregates(studentRows) {
  const catalog = getQuestionsCatalog();
  const map = new Map();

  catalog.forEach(q => {
    map.set(Number(q.id), {
      id: Number(q.id),
      mission: q.mission,
      problem: q.problem,
      attempts: 0,
      correct: 0,
      wrong: 0,
      completed: 0,
      defeated: 0,
      hintsUsed: 0,
      totalTimeMs: 0,
      stepTotals: {
        step1: { attempts: 0, correct: 0, wrong: 0 },
        step2: { attempts: 0, correct: 0, wrong: 0 },
        step3: { attempts: 0, correct: 0, wrong: 0 },
        step4: { attempts: 0, correct: 0, wrong: 0 }
      },
      wrongChoices: {},
      studentPerformance: []
    });
  });

  // Pull cumulative stats from each student's byQuestion summary
  studentRows.forEach(row => {
    Object.entries(row.analytics.byQuestion || {}).forEach(([qIdStr, qd]) => {
      const qId = Number(qIdStr);
      if (!map.has(qId)) {
        const meta = getQuestionMeta(qId);
        map.set(qId, {
          id: qId,
          mission: meta?.mission || "Custom Mission",
          problem: meta?.problem || `Question #${qId}`,
          attempts: 0,
          correct: 0,
          wrong: 0,
          completed: 0,
          defeated: 0,
          hintsUsed: 0,
          totalTimeMs: 0,
          stepTotals: {
            step1: { attempts: 0, correct: 0, wrong: 0 },
            step2: { attempts: 0, correct: 0, wrong: 0 },
            step3: { attempts: 0, correct: 0, wrong: 0 },
            step4: { attempts: 0, correct: 0, wrong: 0 }
          },
          wrongChoices: {},
          studentPerformance: []
        });
      }
      const agg = map.get(qId);
      agg.attempts += qd.attempts || 0;
      agg.correct += qd.correct || 0;
      agg.wrong += qd.wrong || 0;
      agg.completed += qd.completed || 0;
      agg.defeated += qd.defeated || 0;
      agg.hintsUsed += qd.hintsUsed || 0;
      agg.totalTimeMs += qd.totalTimeMs || 0;

      Object.entries(qd.wrongChoices || {}).forEach(([choice, cnt]) => {
        agg.wrongChoices[choice] = (agg.wrongChoices[choice] || 0) + cnt;
      });

      // Track step mistakes from player summary
      POLYA_STEPS.forEach(s => {
        const mistakes = qd.stepMistakes?.[s.key] || 0;
        agg.stepTotals[s.key].wrong += mistakes;
      });

      if ((qd.attempts || 0) > 0) {
        agg.studentPerformance.push({
          uid: row.player.uid,
          name: row.player.name || row.player.username || "Student",
          accuracy: pct(qd.correct || 0, qd.attempts || 0),
          wrong: qd.wrong || 0,
          defeated: qd.defeated || 0,
          attempts: qd.attempts || 0
        });
      }
    });
  });

  // Enrich per-question per-step attempt/correct counts from rawAttempts when available
  if (rawAttempts.length > 0) {
    const attemptStepCounts = new Map();
    rawAttempts.forEach(att => {
      const qId = Number(att.questionId);
      if (!attemptStepCounts.has(qId)) {
        attemptStepCounts.set(qId, {
          step1: { attempts: 0, correct: 0, wrong: 0 },
          step2: { attempts: 0, correct: 0, wrong: 0 },
          step3: { attempts: 0, correct: 0, wrong: 0 },
          step4: { attempts: 0, correct: 0, wrong: 0 }
        });
      }
      const bucket = attemptStepCounts.get(qId);
      if (bucket[att.stepKey]) {
        bucket[att.stepKey].attempts += 1;
        if (att.isCorrect) bucket[att.stepKey].correct += 1;
        else bucket[att.stepKey].wrong += 1;
      }
    });

    attemptStepCounts.forEach((stepsBucket, qId) => {
      const agg = map.get(qId);
      if (agg) {
        agg.stepTotals = stepsBucket;
      }
    });
  }

  return Array.from(map.values()).map(agg => ({
    ...agg,
    accuracy: pct(agg.correct, agg.attempts),
    avgTimeMs: agg.attempts ? Math.round(agg.totalTimeMs / agg.attempts) : 0
  }));
}

function renderSkillBarsHTML(items) {
  if (!items || items.length === 0) {
    return `<div class="empty-state-box">No step attempt data recorded yet.</div>`;
  }
  return `<div class="polya-bars-wrap">${items
    .map(item => {
      const acc = item.accuracy;
      const width = acc === null ? 0 : acc;
      const tier = barTierClass(acc);
      const badge = acc === null ? "No data" : `${acc}% (${item.correct}/${item.attempts})`;
      const timeNote = item.avgTimeMs ? ` • Avg ${formatDuration(item.avgTimeMs)}` : "";
      return `
        <div class="skill-bar-row">
          <div class="skill-bar-top">
            <span>${escapeHTML(item.label)}</span>
            <span>${escapeHTML(badge)}${escapeHTML(timeNote)}</span>
          </div>
          <div class="skill-bar-track">
            <div class="skill-bar-fill ${tier}" style="width: ${width}%"></div>
          </div>
        </div>
      `;
    })
    .join("")}</div>`;
}

function renderAdminDashboard() {
  const section = document.getElementById("admin-section");
  if (!section || section.classList.contains("hidden")) return;

  const studentRows = buildStudentRows();
  const questionAggs = buildQuestionAggregates(studentRows);

  const noticeEl = document.getElementById("admin-rules-notice");
  if (noticeEl) {
    if (attemptsPermissionError) {
      noticeEl.innerHTML = `<i class="fa-solid fa-circle-info"></i> <strong>Partial Rules Mode:</strong> Showing real-time player summaries from Firestore. Deploy the updated <code>firestore.rules</code> file to Firebase to unlock the live answer-by-answer attempt feed.`;
      noticeEl.classList.remove("hidden");
    } else {
      noticeEl.classList.add("hidden");
    }
  }

  const lastUpdatedEl = document.getElementById("admin-last-updated");
  if (lastUpdatedEl) {
    lastUpdatedEl.textContent = `Last updated: ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  }

  renderOverviewPanel(studentRows, questionAggs);
  renderStudentsRosterPanel(studentRows);
  renderQuestionsInsightsPanel(studentRows, questionAggs);
  renderAttemptFeedPanel();

  if (selectedReportUid) {
    const modal = document.getElementById("student-report-modal");
    if (modal && !modal.classList.contains("hidden")) {
      openStudentReport(selectedReportUid);
    }
  }
}

function renderOverviewPanel(studentRows, questionAggs) {
  const kpiGrid = document.getElementById("admin-kpi-grid");
  const liveListEl = document.getElementById("admin-live-players-list");
  const activeCountEl = document.getElementById("admin-active-count");
  const polyaBarsEl = document.getElementById("admin-overview-polya-bars");
  const strengthsEl = document.getElementById("admin-class-strengths");
  const strugglesEl = document.getElementById("admin-class-struggles");

  const totalStudents = studentRows.length;
  const activeStudents = studentRows.filter(r => r.live.state === "playing" || r.live.state === "online");
  const playingStudents = studentRows.filter(r => r.live.state === "playing");

  let classAttempts = 0;
  let classCorrect = 0;
  let classFirstCorrect = 0;
  let classFirstTotal = 0;
  let classCompletedQ = 0;
  let classDefeatedQ = 0;

  const classStepTotals = {
    step1: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
    step2: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
    step3: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
    step4: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 }
  };

  studentRows.forEach(r => {
    const a = r.analytics;
    classAttempts += a.totalAttempts || 0;
    classCorrect += a.correctAttempts || 0;
    classFirstCorrect += a.firstTryCorrect || 0;
    classFirstTotal += a.firstTryTotal || 0;
    classCompletedQ += a.questionsCompleted || 0;
    classDefeatedQ += a.questionsDefeated || 0;

    POLYA_STEPS.forEach(s => {
      const st = a.byStep[s.key];
      if (st) {
        classStepTotals[s.key].attempts += st.attempts || 0;
        classStepTotals[s.key].correct += st.correct || 0;
        classStepTotals[s.key].wrong += st.wrong || 0;
        classStepTotals[s.key].totalTimeMs += st.totalTimeMs || 0;
      }
    });
  });

  const classAcc = pct(classCorrect, classAttempts);
  const firstTryAcc = pct(classFirstCorrect, classFirstTotal);

  const attemptedQuestions = questionAggs.filter(q => q.attempts > 0);
  const hardestQuestion = [...attemptedQuestions].sort((a, b) => (a.accuracy - b.accuracy) || (b.wrong - a.wrong))[0] || null;
  const easiestQuestion = [...attemptedQuestions].sort((a, b) => (b.accuracy - a.accuracy) || (b.completed - a.completed))[0] || null;

  const stepSummary = POLYA_STEPS.map(s => {
    const t = classStepTotals[s.key];
    return {
      ...s,
      attempts: t.attempts,
      correct: t.correct,
      wrong: t.wrong,
      accuracy: pct(t.correct, t.attempts),
      avgTimeMs: t.attempts ? Math.round(t.totalTimeMs / t.attempts) : 0
    };
  });
  const attemptedSteps = stepSummary.filter(s => s.attempts > 0);
  const weakestStep = [...attemptedSteps].sort((a, b) => a.accuracy - b.accuracy)[0] || null;
  const strongestStep = [...attemptedSteps].sort((a, b) => b.accuracy - a.accuracy)[0] || null;

  if (kpiGrid) {
    const accClass = classAcc === null ? "" : classAcc >= 80 ? "good" : classAcc >= 60 ? "warn" : "bad";
    kpiGrid.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Registered Students</div>
        <div class="kpi-value">${totalStudents}</div>
        <div class="kpi-sub">${studentRows.filter(r => r.analytics.totalAttempts > 0).length} have started playing</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Playing Right Now</div>
        <div class="kpi-value good">${playingStudents.length}</div>
        <div class="kpi-sub">${activeStudents.length} total online (last 5 min)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Class Accuracy</div>
        <div class="kpi-value ${accClass}">${classAcc !== null ? `${classAcc}%` : "—"}</div>
        <div class="kpi-sub">${firstTryAcc !== null ? `${firstTryAcc}% first-try accuracy` : "No attempts yet"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Questions Cleared</div>
        <div class="kpi-value">${classCompletedQ}</div>
        <div class="kpi-sub">${classAttempts} step answers • ${classDefeatedQ} defeats</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Top Class Struggle</div>
        <div class="kpi-value bad">${hardestQuestion ? `Item ${hardestQuestion.id}` : "—"}</div>
        <div class="kpi-sub">${hardestQuestion ? `${hardestQuestion.accuracy}% acc (${hardestQuestion.wrong} mistakes)` : "Waiting for attempts"}</div>
      </div>
    `;
  }

  if (activeCountEl) {
    activeCountEl.textContent = `${activeStudents.length} active`;
  }

  if (liveListEl) {
    const sortedLive = [...studentRows]
      .sort((a, b) => {
        const rank = { playing: 0, online: 1, offline: 2 };
        if (rank[a.live.state] !== rank[b.live.state]) return rank[a.live.state] - rank[b.live.state];
        return toMillis(b.player.lastActiveAt) - toMillis(a.player.lastActiveAt);
      })
      .slice(0, 12);

    if (sortedLive.length === 0) {
      liveListEl.innerHTML = `<div class="empty-state-box">No students have signed up yet. Once students log in and play, you will see them here live!</div>`;
    } else {
      liveListEl.innerHTML = sortedLive
        .map(r => {
          const accText = r.accuracy !== null ? `${r.accuracy}% acc` : "No attempts";
          return `
            <div class="live-player-row" data-uid="${escapeHTML(r.player.uid)}">
              <div class="live-player-main">
                <div class="live-player-name">
                  ${escapeHTML(r.player.name || r.player.username || "Student")}
                  ${r.player.section ? `<span class="student-cell-sub">(${escapeHTML(r.player.section)})</span>` : ""}
                </div>
                <div class="live-player-activity">${escapeHTML(r.live.detail)} • ⭐ ${r.player.totalStars || 0} • ${escapeHTML(accText)}</div>
              </div>
              <span class="status-pill ${r.live.state}">${escapeHTML(r.live.badge)}</span>
            </div>
          `;
        })
        .join("");

      liveListEl.querySelectorAll(".live-player-row").forEach(el => {
        el.addEventListener("click", () => openStudentReport(el.dataset.uid));
      });
    }
  }

  if (polyaBarsEl) {
    polyaBarsEl.innerHTML = renderSkillBarsHTML(stepSummary);
  }

  if (strengthsEl) {
    const items = [];
    if (strongestStep) {
      items.push(`
        <div class="insight-item">
          <strong>Strongest Polya Skill: ${escapeHTML(strongestStep.label)}</strong>
          <div class="insight-sub">${strongestStep.accuracy}% accuracy (${strongestStep.correct}/${strongestStep.attempts}) • Avg ${formatDuration(strongestStep.avgTimeMs)} per step</div>
        </div>
      `);
    }
    if (easiestQuestion) {
      items.push(`
        <div class="insight-item">
          <strong>Best Mastered Question: Item ${easiestQuestion.id} (${escapeHTML(easiestQuestion.mission)})</strong>
          <div class="insight-sub">${easiestQuestion.accuracy}% accuracy • ${easiestQuestion.completed} completions</div>
        </div>
      `);
    }
    const topStudents = [...studentRows]
      .filter(r => r.analytics.totalAttempts >= 4 && r.accuracy >= 80)
      .sort((a, b) => (b.accuracy - a.accuracy) || ((b.player.totalStars || 0) - (a.player.totalStars || 0)))
      .slice(0, 3);
    if (topStudents.length > 0) {
      items.push(`
        <div class="insight-item">
          <strong>Top Performing Students</strong>
          <div class="insight-sub">${topStudents.map(s => `${escapeHTML(s.player.name)} (${s.accuracy}%)`).join(", ")}</div>
        </div>
      `);
    }
    strengthsEl.innerHTML = items.length
      ? `<div class="insight-list">${items.join("")}</div>`
      : `<div class="empty-state-box">Strength insights will appear once students answer questions.</div>`;
  }

  if (strugglesEl) {
    const items = [];
    if (weakestStep && weakestStep.accuracy < 85) {
      items.push(`
        <div class="insight-item struggle">
          <strong>Most Struggled Polya Step: ${escapeHTML(weakestStep.label)}</strong>
          <div class="insight-sub">${weakestStep.accuracy}% accuracy • ${weakestStep.wrong} mistakes out of ${weakestStep.attempts} tries</div>
        </div>
      `);
    }
    const toughQuestions = [...attemptedQuestions]
      .filter(q => q.wrong > 0 || q.defeated > 0)
      .sort((a, b) => (a.accuracy - b.accuracy) || (b.wrong - a.wrong))
      .slice(0, 2);
    toughQuestions.forEach(q => {
      const topWrong = Object.entries(q.wrongChoices || {}).sort((a, b) => b[1] - a[1])[0];
      items.push(`
        <div class="insight-item struggle">
          <strong>Struggled Question: Item ${q.id} (${escapeHTML(q.mission)}) — ${q.accuracy}% acc</strong>
          <div class="insight-sub">
            ${q.wrong} mistakes, ${q.defeated} defeats${topWrong ? ` • Common wrong answer: "${escapeHTML(topWrong[0])}" (${topWrong[1]}x)` : ""}
          </div>
        </div>
      `);
    });
    const strugglingStudents = [...studentRows]
      .filter(r => r.analytics.totalAttempts >= 3 && (r.accuracy < 65 || r.analytics.questionsDefeated > 0))
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 3);
    if (strugglingStudents.length > 0) {
      items.push(`
        <div class="insight-item struggle">
          <strong>Students Needing Support</strong>
          <div class="insight-sub">${strugglingStudents.map(s => `${escapeHTML(s.player.name)} (${s.accuracy}% acc, ${s.analytics.wrongAttempts} mistakes)`).join(" • ")}</div>
        </div>
      `);
    }
    strugglesEl.innerHTML = items.length
      ? `<div class="insight-list">${items.join("")}</div>`
      : `<div class="empty-state-box">No struggle hotspots detected yet.</div>`;
  }
}

function renderStudentsRosterPanel(studentRows) {
  const tbody = document.getElementById("students-roster-tbody");
  const sectionFilterEl = document.getElementById("student-section-filter");
  if (!tbody) return;

  // Populate section dropdown dynamically while preserving current selection
  if (sectionFilterEl) {
    const prevVal = sectionFilterEl.value;
    const sections = Array.from(
      new Set(studentRows.map(r => (r.player.section || "").trim()).filter(Boolean))
    ).sort();
    sectionFilterEl.innerHTML = `<option value="all">All Sections</option>` +
      sections.map(sec => `<option value="${escapeHTML(sec)}">${escapeHTML(sec)}</option>`).join("");
    if (sections.includes(prevVal)) sectionFilterEl.value = prevVal;
  }

  const search = (document.getElementById("student-search-input")?.value || "").trim().toLowerCase();
  const secFilter = sectionFilterEl?.value || "all";
  const statusFilter = document.getElementById("student-status-filter")?.value || "all";
  const sortBy = document.getElementById("student-sort-select")?.value || "lastActive";

  let filtered = studentRows.filter(r => {
    const p = r.player;
    if (search) {
      const hay = `${p.name || ""} ${p.username || ""} ${p.email || ""} ${p.section || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (secFilter !== "all" && (p.section || "").trim() !== secFilter) return false;
    if (statusFilter === "playing" && r.live.state === "offline") return false;
    if (statusFilter === "struggling" && (r.accuracy === null || r.accuracy >= 65)) return false;
    if (statusFilter === "strong" && (r.accuracy === null || r.accuracy < 80)) return false;
    if (statusFilter === "inactive" && r.analytics.totalAttempts > 0) return false;
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === "accuracyAsc") return (a.accuracy ?? 999) - (b.accuracy ?? 999);
    if (sortBy === "accuracyDesc") return (b.accuracy ?? -1) - (a.accuracy ?? -1);
    if (sortBy === "starsDesc") return (b.player.totalStars || 0) - (a.player.totalStars || 0);
    if (sortBy === "mistakesDesc") return (b.analytics.wrongAttempts || 0) - (a.analytics.wrongAttempts || 0);
    if (sortBy === "nameAsc") return (a.player.name || "").localeCompare(b.player.name || "");
    return toMillis(b.player.lastActiveAt) - toMillis(a.player.lastActiveAt);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state-box">No students match the current filter.</div></td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(r => {
      const p = r.player;
      const a = r.analytics;
      const baseStars = Array.isArray(p.baseBestStars) ? p.baseBestStars : [0, 0, 0, 0];
      const basesCleared = baseStars.filter(s => s > 0).length;

      const goodTags = [];
      if (r.insights.strongSteps[0]) {
        const st = r.insights.strongSteps[0];
        goodTags.push(`<span class="tag-chip good">${escapeHTML(st.short)} (${st.accuracy}%)</span>`);
      }
      if (r.insights.strongQuestions[0]) {
        const sq = r.insights.strongQuestions[0];
        goodTags.push(`<span class="tag-chip good">Item ${sq.questionId} (${sq.accuracy}%)</span>`);
      }
      if (goodTags.length === 0) goodTags.push(`<span class="tag-chip neutral">Not enough data</span>`);

      const badTags = [];
      if (r.insights.weakSteps[0]) {
        const ws = r.insights.weakSteps[0];
        badTags.push(`<span class="tag-chip bad">${escapeHTML(ws.short)} (${ws.accuracy}%)</span>`);
      }
      if (r.insights.struggledQuestions[0]) {
        const sq = r.insights.struggledQuestions[0];
        badTags.push(`<span class="tag-chip bad">Item ${sq.questionId} (${sq.wrong} err)</span>`);
      }
      if (badTags.length === 0) {
        badTags.push(a.totalAttempts > 0
          ? `<span class="tag-chip good">No struggles yet</span>`
          : `<span class="tag-chip neutral">—</span>`);
      }

      const accDisplay = r.accuracy !== null
        ? `<strong>${r.accuracy}%</strong><div class="student-cell-sub">${a.correctAttempts}/${a.totalAttempts} • 1st-try: ${r.firstTryAcc ?? 0}%</div>`
        : `<span class="student-cell-sub">No attempts</span>`;

      const spellsUsed = (a.hintsUsed || 0) + (a.freezesUsed || 0) + (a.ragesUsed || 0);

      return `
        <tr>
          <td>
            <div class="student-cell-name">${escapeHTML(p.name || p.username || "Student")}</div>
            <div class="student-cell-sub">${escapeHTML(p.section || "No Section")} • ${escapeHTML(p.username || p.email || "")}</div>
          </td>
          <td>
            <span class="status-pill ${r.live.state}">${escapeHTML(r.live.badge)}</span>
            <div class="student-cell-sub">${escapeHTML(r.live.detail)}</div>
          </td>
          <td>
            <strong>⭐ ${p.totalStars || 0}/80</strong>
            <div class="student-cell-sub">${basesCleared}/4 bases • ${a.questionsCompleted} cleared</div>
          </td>
          <td>${accDisplay}</td>
          <td>${goodTags.join("")}</td>
          <td>${badTags.join("")}</td>
          <td>
            <div>${formatDuration(r.avgTimeMs)} / step</div>
            <div class="student-cell-sub">${a.hintsUsed || 0} hints • ${spellsUsed} spells</div>
          </td>
          <td>
            <button type="button" class="btn-inspect" data-uid="${escapeHTML(p.uid)}">INSPECT</button>
          </td>
        </tr>
      `;
    })
    .join("");

  tbody.querySelectorAll(".btn-inspect").forEach(btn => {
    btn.addEventListener("click", () => openStudentReport(btn.dataset.uid));
  });
}

function renderQuestionsInsightsPanel(studentRows, questionAggs) {
  const detailedPolyaEl = document.getElementById("admin-detailed-polya-bars");
  const missionBreakEl = document.getElementById("admin-mission-breakdown");
  const listEl = document.getElementById("questions-analytics-list");

  // Polya Steps
  const classSteps = POLYA_STEPS.map(s => {
    let attempts = 0, correct = 0, totalTimeMs = 0;
    studentRows.forEach(r => {
      const st = r.analytics.byStep[s.key];
      if (st) {
        attempts += st.attempts || 0;
        correct += st.correct || 0;
        totalTimeMs += st.totalTimeMs || 0;
      }
    });
    return {
      ...s,
      attempts,
      correct,
      accuracy: pct(correct, attempts),
      avgTimeMs: attempts ? Math.round(totalTimeMs / attempts) : 0
    };
  });
  if (detailedPolyaEl) detailedPolyaEl.innerHTML = renderSkillBarsHTML(classSteps);

  // Mission Difficulty
  if (missionBreakEl) {
    const missionItems = MISSIONS_ORDER.map(m => {
      let attempts = 0, correct = 0, completed = 0, defeated = 0;
      studentRows.forEach(r => {
        const ms = r.analytics.byMission?.[m];
        if (ms) {
          attempts += ms.attempts || 0;
          correct += ms.correct || 0;
          completed += ms.completed || 0;
          defeated += ms.defeated || 0;
        }
      });
      return {
        label: `${m} (${completed} cleared, ${defeated} defeats)`,
        attempts,
        correct,
        accuracy: pct(correct, attempts),
        avgTimeMs: 0
      };
    });
    missionBreakEl.innerHTML = renderSkillBarsHTML(missionItems);
  }

  if (!listEl) return;

  const missionFilter = document.getElementById("question-mission-filter")?.value || "all";
  const sortBy = document.getElementById("question-sort-select")?.value || "struggleDesc";

  let list = questionAggs.filter(q => missionFilter === "all" || q.mission === missionFilter);

  list.sort((a, b) => {
    if (sortBy === "accuracyDesc") return (b.accuracy ?? -1) - (a.accuracy ?? -1);
    if (sortBy === "idAsc") return a.id - b.id;
    if (sortBy === "attemptsDesc") return b.attempts - a.attempts;
    // struggleDesc: lowest accuracy first, unattempted at bottom
    const aScore = a.attempts === 0 ? 999 : a.accuracy;
    const bScore = b.attempts === 0 ? 999 : b.accuracy;
    return (aScore - bScore) || (b.wrong - a.wrong);
  });

  if (list.length === 0) {
    listEl.innerHTML = `<div class="empty-state-box">No questions match this filter.</div>`;
    return;
  }

  listEl.innerHTML = list
    .map(q => {
      const acc = q.accuracy;
      const statusClass = acc === null ? "" : acc < 65 ? "struggling" : acc >= 80 ? "strong" : "";
      const accBadge = acc === null
        ? `<span class="tag-chip neutral">Not attempted yet</span>`
        : acc < 65
          ? `<span class="tag-chip bad">Struggling • ${acc}% Accuracy</span>`
          : acc >= 80
            ? `<span class="tag-chip good">Strong • ${acc}% Accuracy</span>`
            : `<span class="tag-chip neutral">Moderate • ${acc}% Accuracy</span>`;

      const stepBoxes = POLYA_STEPS.map(s => {
        const st = q.stepTotals[s.key] || { attempts: 0, correct: 0, wrong: 0 };
        const sAcc = pct(st.correct, st.attempts);
        const info = st.attempts > 0
          ? `${sAcc}% (${st.wrong} err)`
          : st.wrong > 0
            ? `${st.wrong} mistakes`
            : "—";
        return `
          <div class="q-step-mini-box">
            <div style="color:#f1c40f;font-weight:700;">${escapeHTML(s.short)}</div>
            <div style="color:#cbd5e1;">${escapeHTML(info)}</div>
          </div>
        `;
      }).join("");

      const isExpanded = expandedQuestionIds.has(q.id);
      const topWrongChoices = Object.entries(q.wrongChoices || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
      const struggledStudents = [...q.studentPerformance]
        .filter(sp => sp.wrong > 0 || sp.defeated > 0)
        .sort((a, b) => (a.accuracy - b.accuracy) || (b.wrong - a.wrong));

      return `
        <div class="question-diag-card ${statusClass}">
          <div class="q-diag-top">
            <div>
              <span class="coc-tag">Item ${q.id}</span>
              <span class="coc-tag difficulty">${escapeHTML(q.mission)}</span>
              ${accBadge}
            </div>
            <div class="student-cell-sub">
              ${q.attempts} attempts • ${q.wrong} mistakes • ${q.completed} cleared • ${q.defeated} defeats • Avg ${formatDuration(q.avgTimeMs)} • ${q.hintsUsed} hints
            </div>
          </div>
          <p class="q-diag-problem">${escapeHTML(q.problem)}</p>
          <div class="q-step-mini-grid">${stepBoxes}</div>

          <button type="button" class="q-diag-details-btn" data-qid="${q.id}">
            ${isExpanded ? "▲ Hide Mistake & Student Breakdown" : "▼ View Mistake & Student Breakdown"}
          </button>

          <div class="q-diag-expanded ${isExpanded ? "" : "hidden"}">
            <div>
              <strong style="color:#ff7675;">Most Frequent Wrong Choices</strong>
              <div style="margin-top:6px;">
                ${topWrongChoices.length
                  ? topWrongChoices.map(([choice, cnt]) => `<div class="wrong-choice-item">${escapeHTML(choice)} <strong>(${cnt}x)</strong></div>`).join("")
                  : `<div class="student-cell-sub">No wrong choices recorded yet.</div>`}
              </div>
            </div>
            <div>
              <strong style="color:#f1c40f;">Students Who Struggled on Item ${q.id}</strong>
              <div style="margin-top:6px;">
                ${struggledStudents.length
                  ? struggledStudents.map(sp => `<div class="wrong-choice-item">${escapeHTML(sp.name)} — ${sp.accuracy ?? 0}% acc (${sp.wrong} mistakes, ${sp.defeated} defeats)</div>`).join("")
                  : `<div class="student-cell-sub">No student mistakes on this item yet.</div>`}
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".q-diag-details-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const qId = Number(btn.dataset.qid);
      if (expandedQuestionIds.has(qId)) expandedQuestionIds.delete(qId);
      else expandedQuestionIds.add(qId);
      renderQuestionsInsightsPanel(buildStudentRows(), buildQuestionAggregates(buildStudentRows()));
    });
  });
}

function renderAttemptFeedPanel() {
  const tbody = document.getElementById("admin-attempt-feed-tbody");
  if (!tbody) return;

  if (attemptsPermissionError) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state-box">Individual attempt feed requires deploying the updated <code>firestore.rules</code> so teachers can read the <code>attempts</code> collection.</div></td></tr>`;
    return;
  }

  const search = (document.getElementById("feed-search-input")?.value || "").trim().toLowerCase();
  const resultFilter = document.getElementById("feed-result-filter")?.value || "all";

  const filtered = rawAttempts.filter(att => {
    if (resultFilter === "wrong" && att.isCorrect) return false;
    if (resultFilter === "correct" && !att.isCorrect) return false;
    if (search) {
      const hay = `${att.studentName || ""} item ${att.questionId || ""} ${att.mission || ""} ${att.stepTitle || ""} ${att.selectedOption || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  }).slice(0, 150);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7"><div class="empty-state-box">No attempts logged yet matching this filter.</div></td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(att => {
      const spells = [];
      if (att.usedHint) spells.push("🧪 Hint");
      if (att.usedFreeze) spells.push("❄️ Freeze");
      if (att.usedRage) spells.push("⚡ Rage");
      return `
        <tr>
          <td><span class="student-cell-sub">${escapeHTML(formatDateTime(att.createdAt))}</span></td>
          <td><strong>${escapeHTML(att.studentName || "Student")}</strong></td>
          <td>Item ${escapeHTML(att.questionId)} <div class="student-cell-sub">${escapeHTML(att.mission || "")}</div></td>
          <td>${escapeHTML(att.stepName || att.stepKey)} <div class="student-cell-sub">Try #${att.attemptNumberOnStep || 1}</div></td>
          <td>${escapeHTML(att.selectedOption || "—")}</td>
          <td>${att.isCorrect ? `<span class="tag-chip good">✅ Correct</span>` : `<span class="tag-chip bad">❌ Wrong</span>`}</td>
          <td>${formatDuration(att.responseTimeMs)} ${spells.length ? `<div class="student-cell-sub">${escapeHTML(spells.join(", "))}</div>` : ""}</td>
        </tr>
      `;
    })
    .join("");
}

function openStudentReport(uid) {
  const modal = document.getElementById("student-report-modal");
  const nameEl = document.getElementById("report-student-name");
  const metaEl = document.getElementById("report-student-meta");
  const bodyEl = document.getElementById("student-report-body");
  if (!modal || !bodyEl) return;

  const row = buildStudentRows().find(r => r.player.uid === uid);
  if (!row) return;
  const isSameOpen = selectedReportUid === uid && !modal.classList.contains("hidden");
  const prevScrollTop = isSameOpen ? bodyEl.scrollTop : 0;
  selectedReportUid = uid;

  const p = row.player;
  const a = row.analytics;
  const ins = row.insights;

  nameEl.textContent = p.name || p.username || "Student Report";
  metaEl.textContent = `${p.section || "No Section"} • ${p.username || p.email || ""} • ${row.live.badge} (${row.live.detail})`;

  const studentAttempts = rawAttempts.filter(att => att.uid === uid).slice(0, 40);

  const strengthHTML = [];
  if (ins.strongSteps.length) {
    strengthHTML.push(`<div class="insight-item"><strong>Best Polya Step(s):</strong> ${ins.strongSteps.map(s => `${escapeHTML(s.short)} (${s.accuracy}%)`).join(", ")}</div>`);
  }
  if (ins.strongQuestions.length) {
    strengthHTML.push(`<div class="insight-item"><strong>Mastered Questions:</strong> ${ins.strongQuestions.map(q => `Item ${q.questionId} (${q.accuracy}%)`).join(", ")}</div>`);
  }
  const strongMissions = ins.missionStats.filter(m => m.accuracy >= 80);
  if (strongMissions.length) {
    strengthHTML.push(`<div class="insight-item"><strong>Strong Missions:</strong> ${strongMissions.map(m => `${escapeHTML(m.mission)} (${m.accuracy}%)`).join(", ")}</div>`);
  }

  const struggleHTML = [];
  if (ins.weakSteps.length) {
    struggleHTML.push(`<div class="insight-item struggle"><strong>Polya Step(s) to Coach:</strong> ${ins.weakSteps.map(s => `${escapeHTML(s.short)} (${s.accuracy}%, ${s.wrong} err)`).join(", ")}</div>`);
  }
  if (ins.struggledQuestions.length) {
    ins.struggledQuestions.slice(0, 4).forEach(q => {
      const topWrong = Object.entries(q.wrongChoices || {}).sort((x, y) => y[1] - x[1])[0];
      struggleHTML.push(`
        <div class="insight-item struggle">
          <strong>Item ${q.questionId} (${escapeHTML(q.mission)}) — ${q.accuracy ?? 0}% acc</strong>
          <div class="insight-sub">${q.wrong} mistakes, ${q.defeated} defeats${topWrong ? ` • Picked "${escapeHTML(topWrong[0])}" (${topWrong[1]}x)` : ""}</div>
        </div>
      `);
    });
  }

  const questionRowsHTML = ins.questionEntries
    .sort((x, y) => x.questionId - y.questionId)
    .map(q => {
      const sm = q.stepMistakes || {};
      const stepSummary = `1A:${sm.step1 || 0} • 1B:${sm.step2 || 0} • 1C:${sm.step3 || 0} • 1D:${sm.step4 || 0}`;
      const accTag = q.accuracy >= 80
        ? `<span class="tag-chip good">${q.accuracy}%</span>`
        : q.accuracy >= 60
          ? `<span class="tag-chip neutral">${q.accuracy}%</span>`
          : `<span class="tag-chip bad">${q.accuracy}%</span>`;
      return `
        <tr>
          <td><strong>Item ${q.questionId}</strong><div class="student-cell-sub">${escapeHTML(q.mission)}</div></td>
          <td>${accTag}</td>
          <td>${q.correct}/${q.attempts} (${q.wrong} err)</td>
          <td><span class="student-cell-sub">${escapeHTML(stepSummary)}</span></td>
          <td>${q.completed} cleared / ${q.defeated} lost</td>
          <td>${formatDuration(q.avgTimeMs)} • ${q.hintsUsed} hints</td>
        </tr>
      `;
    }).join("");

  const recentAttemptsHTML = studentAttempts.length
    ? studentAttempts.map(att => `
        <tr>
          <td><span class="student-cell-sub">${escapeHTML(formatDateTime(att.createdAt))}</span></td>
          <td>Item ${att.questionId}</td>
          <td>${escapeHTML(att.stepName || att.stepKey)}</td>
          <td>${escapeHTML(att.selectedOption || "—")}</td>
          <td>${att.isCorrect ? `<span class="tag-chip good">✅</span>` : `<span class="tag-chip bad">❌</span>`}</td>
          <td>${formatDuration(att.responseTimeMs)}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="6"><div class="empty-state-box">No individual answer log entries loaded.</div></td></tr>`;

  bodyEl.innerHTML = `
    <div class="admin-kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Overall Accuracy</div>
        <div class="kpi-value ${barTierClass(row.accuracy) === "strong" ? "good" : barTierClass(row.accuracy) === "weak" ? "bad" : "warn"}">${row.accuracy !== null ? `${row.accuracy}%` : "—"}</div>
        <div class="kpi-sub">${a.correctAttempts} right / ${a.wrongAttempts} wrong</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">First-Try Mastery</div>
        <div class="kpi-value">${row.firstTryAcc !== null ? `${row.firstTryAcc}%` : "—"}</div>
        <div class="kpi-sub">${a.firstTryCorrect}/${a.firstTryTotal} steps solved on 1st try</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stars &amp; Missions</div>
        <div class="kpi-value">⭐ ${p.totalStars || 0}/80</div>
        <div class="kpi-sub">${a.questionsCompleted} Qs cleared • ${a.questionsDefeated} defeats</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Speed &amp; Help Used</div>
        <div class="kpi-value">${formatDuration(row.avgTimeMs)}</div>
        <div class="kpi-sub">${a.hintsUsed || 0} hints • ${a.freezesUsed || 0} freezes • ${a.ragesUsed || 0} rages</div>
      </div>
    </div>

    <div class="admin-two-col">
      <div class="admin-card strength-card">
        <div class="admin-card-header"><h3><i class="fa-solid fa-trophy"></i> Good With</h3></div>
        ${strengthHTML.length ? `<div class="insight-list">${strengthHTML.join("")}</div>` : `<div class="empty-state-box">No strong topics recorded yet.</div>`}
      </div>
      <div class="admin-card struggle-card">
        <div class="admin-card-header"><h3><i class="fa-solid fa-triangle-exclamation"></i> Struggles With</h3></div>
        ${struggleHTML.length ? `<div class="insight-list">${struggleHTML.join("")}</div>` : `<div class="empty-state-box">No struggles detected!</div>`}
      </div>
    </div>

    <div class="admin-card">
      <div class="admin-card-header"><h3><i class="fa-solid fa-stairs"></i> Polya 4-Step Breakdown</h3></div>
      ${renderSkillBarsHTML(POLYA_STEPS.map(s => {
        const st = a.byStep[s.key] || { attempts: 0, correct: 0, totalTimeMs: 0 };
        return {
          ...s,
          attempts: st.attempts,
          correct: st.correct,
          accuracy: pct(st.correct, st.attempts),
          avgTimeMs: st.attempts ? Math.round(st.totalTimeMs / st.attempts) : 0
        };
      }))}
    </div>

    <div class="admin-card">
      <div class="admin-card-header"><h3><i class="fa-solid fa-list-check"></i> Performance by Question</h3></div>
      <div class="admin-table-wrap">
        <table class="admin-table" style="min-width:650px;">
          <thead>
            <tr>
              <th>Question</th>
              <th>Accuracy</th>
              <th>Step Score</th>
              <th>Mistakes by Step</th>
              <th>Outcomes</th>
              <th>Avg Time / Hints</th>
            </tr>
          </thead>
          <tbody>
            ${questionRowsHTML || `<tr><td colspan="6"><div class="empty-state-box">No questions attempted yet.</div></td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="admin-card">
      <div class="admin-card-header"><h3><i class="fa-solid fa-clock-rotate-left"></i> Recent Answer Log</h3></div>
      <div class="admin-table-wrap">
        <table class="admin-table" style="min-width:650px;">
          <thead>
            <tr>
              <th>Time</th>
              <th>Item</th>
              <th>Step</th>
              <th>Selected Choice</th>
              <th>Result</th>
              <th>Speed</th>
            </tr>
          </thead>
          <tbody>${recentAttemptsHTML}</tbody>
        </table>
      </div>
    </div>
  `;

  modal.classList.remove("hidden");
  bodyEl.scrollTop = prevScrollTop;
}

function closeStudentReport() {
  selectedReportUid = null;
  const modal = document.getElementById("student-report-modal");
  if (modal) modal.classList.add("hidden");
}

function csvCell(val) {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(csvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportClassCSV() {
  const studentRows = buildStudentRows();
  const headers = [
    "Student Name",
    "Username / Email",
    "Section",
    "Stars",
    "Total Attempts",
    "Correct",
    "Wrong",
    "Accuracy (%)",
    "First-Try Accuracy (%)",
    "Questions Cleared",
    "Questions Defeated",
    "Avg Step Time (s)",
    "Hints Used",
    "Strongest Polya Step",
    "Weakest Polya Step",
    "Struggled Questions",
    "Last Active"
  ];

  const rows = [headers];
  studentRows.forEach(r => {
    const p = r.player;
    const a = r.analytics;
    const strongest = r.insights.strongSteps[0]?.short || "N/A";
    const weakest = r.insights.weakSteps[0]?.short || "None";
    const struggled = r.insights.struggledQuestions.map(q => `Item ${q.questionId} (${q.accuracy}%)`).join("; ") || "None";
    rows.push([
      p.name || "",
      p.username || p.email || "",
      p.section || "",
      p.totalStars || 0,
      a.totalAttempts,
      a.correctAttempts,
      a.wrongAttempts,
      r.accuracy ?? "N/A",
      r.firstTryAcc ?? "N/A",
      a.questionsCompleted,
      a.questionsDefeated,
      r.avgTimeMs ? (r.avgTimeMs / 1000).toFixed(1) : "0",
      a.hintsUsed || 0,
      strongest,
      weakest,
      struggled,
      formatDateTime(p.lastActiveAt)
    ]);
  });

  downloadCSV(`clash-math-class-report-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  toastFn("📊 Class CSV report downloaded!");
}

function exportSingleStudentCSV() {
  if (!selectedReportUid) return;
  const row = buildStudentRows().find(r => r.player.uid === selectedReportUid);
  if (!row) return;
  const p = row.player;
  const attempts = rawAttempts.filter(att => att.uid === selectedReportUid);

  const rows = [];
  if (attempts.length > 0) {
    rows.push(["Timestamp", "Question ID", "Mission", "Polya Step", "Selected Option", "Correct", "Attempt #", "Response Time (s)", "Used Hint", "Used Freeze", "Used Rage"]);
    attempts.forEach(att => {
      rows.push([
        formatDateTime(att.createdAt),
        att.questionId,
        att.mission,
        att.stepName || att.stepKey,
        att.selectedOption || "",
        att.isCorrect ? "Yes" : "No",
        att.attemptNumberOnStep || 1,
        att.responseTimeMs ? (att.responseTimeMs / 1000).toFixed(1) : "0",
        att.usedHint ? "Yes" : "No",
        att.usedFreeze ? "Yes" : "No",
        att.usedRage ? "Yes" : "No"
      ]);
    });
  } else {
    rows.push(["Question ID", "Mission", "Attempts", "Correct", "Wrong", "Accuracy (%)", "Completed", "Defeated", "Hints Used"]);
    row.insights.questionEntries.forEach(q => {
      rows.push([q.questionId, q.mission, q.attempts, q.correct, q.wrong, q.accuracy ?? "N/A", q.completed, q.defeated, q.hintsUsed]);
    });
  }

  const safeName = (p.name || "student").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  downloadCSV(`${safeName}-math-report.csv`, rows);
  toastFn("📊 Student CSV report downloaded!");
}

async function resetSelectedStudentProgress() {
  if (!selectedReportUid || !dbRef) return;
  const row = buildStudentRows().find(r => r.player.uid === selectedReportUid);
  if (!row) return;

  const ok = window.confirm(
    `Reset all game progress and analytics for "${row.player.name}"? This cannot be undone.`
  );
  if (!ok) return;

  try {
    await updateDoc(doc(dbRef, "players", selectedReportUid), {
      totalStars: 0,
      goldCount: 0,
      elixirCount: 0,
      gemCount: 0,
      highestUnlockedBaseIndex: 0,
      baseBestStars: [0, 0, 0, 0],
      villageLevels: { townHall: 1, goldMine: 1, elixirCollector: 1, spellFactory: 1 },
      spellInventory: { freeze: 1, rage: 1, hint: 1 },
      analytics: {
        totalAttempts: 0,
        correctAttempts: 0,
        wrongAttempts: 0,
        firstTryCorrect: 0,
        firstTryTotal: 0,
        totalResponseTimeMs: 0,
        questionsCompleted: 0,
        questionsDefeated: 0,
        missionsCompleted: 0,
        hintsUsed: 0,
        freezesUsed: 0,
        ragesUsed: 0,
        byStep: {
          step1: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
          step2: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
          step3: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 },
          step4: { attempts: 0, correct: 0, wrong: 0, totalTimeMs: 0 }
        },
        byMission: {},
        byQuestion: {}
      }
    });

    // Best-effort cleanup of student's attempt logs
    try {
      const attSnap = await getDocs(query(collection(dbRef, "attempts"), where("uid", "==", selectedReportUid)));
      if (!attSnap.empty) {
        const batch = writeBatch(dbRef);
        attSnap.docs.slice(0, 450).forEach(d => batch.delete(d.ref));
        await batch.commit();
      }
    } catch {
      // Ignore if rules block attempt deletion
    }

    toastFn(`🔄 Reset progress for ${row.player.name}.`);
    closeStudentReport();
  } catch (err) {
    console.error("Failed to reset student:", err);
    toastFn("Could not reset student progress (check Firestore rules).");
  }
}

function bindAdminUIListeners() {
  if (listenersBound) return;
  listenersBound = true;

  document.querySelectorAll(".admin-subtab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      activeAdminTab = btn.dataset.adminTab;
      document.querySelectorAll(".admin-subtab-btn").forEach(b => b.classList.toggle("active", b === btn));
      ["overview", "students", "questions", "feed"].forEach(tab => {
        const panel = document.getElementById(`admin-panel-${tab}`);
        if (panel) panel.classList.toggle("hidden", tab !== activeAdminTab);
      });
    });
  });

  ["student-search-input", "student-section-filter", "student-status-filter", "student-sort-select"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", () => renderStudentsRosterPanel(buildStudentRows()));
    document.getElementById(id)?.addEventListener("change", () => renderStudentsRosterPanel(buildStudentRows()));
  });

  ["question-mission-filter", "question-sort-select"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", () => {
      const sr = buildStudentRows();
      renderQuestionsInsightsPanel(sr, buildQuestionAggregates(sr));
    });
  });

  ["feed-search-input", "feed-result-filter"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", renderAttemptFeedPanel);
    document.getElementById(id)?.addEventListener("change", renderAttemptFeedPanel);
  });

  document.getElementById("admin-refresh-btn")?.addEventListener("click", manualRefreshAdminData);
  document.getElementById("admin-export-csv-btn")?.addEventListener("click", exportClassCSV);
  document.getElementById("report-close-btn")?.addEventListener("click", closeStudentReport);
  document.getElementById("report-export-csv-btn")?.addEventListener("click", exportSingleStudentCSV);
  document.getElementById("report-reset-btn")?.addEventListener("click", resetSelectedStudentProgress);

  document.getElementById("student-report-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "student-report-modal") closeStudentReport();
  });
}

async function manualRefreshAdminData() {
  if (!dbRef) return;
  try {
    const pSnap = await getDocs(collection(dbRef, "players"));
    rawPlayers = pSnap.docs.map(d => ({ uid: d.id, ...d.data() }));
    try {
      const aSnap = await getDocs(query(collection(dbRef, "attempts"), orderBy("createdAt", "desc"), limit(1000)));
      rawAttempts = aSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      attemptsPermissionError = false;
    } catch (err) {
      if (err?.code === "permission-denied") attemptsPermissionError = true;
    }
    renderAdminDashboard();
    toastFn("🔄 Teacher dashboard refreshed!");
  } catch (err) {
    console.error("Refresh error:", err);
    toastFn("Failed to refresh dashboard data.");
  }
}

export function startAdminRealtimeListeners(db, showToastCb) {
  dbRef = db;
  if (showToastCb) toastFn = showToastCb;
  bindAdminUIListeners();
  stopAdminRealtimeListeners();

  unsubPlayers = onSnapshot(
    collection(db, "players"),
    (snapshot) => {
      rawPlayers = snapshot.docs.map(d => ({ uid: d.id, ...d.data() }));
      renderAdminDashboard();
    },
    (err) => {
      console.error("Players listener error:", err);
    }
  );

  unsubAttempts = onSnapshot(
    query(collection(db, "attempts"), orderBy("createdAt", "desc"), limit(1000)),
    (snapshot) => {
      rawAttempts = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      attemptsPermissionError = false;
      renderAdminDashboard();
    },
    (err) => {
      console.warn("Attempts listener error:", err?.code || err);
      if (err?.code === "permission-denied") {
        attemptsPermissionError = true;
        renderAdminDashboard();
      }
    }
  );
}

export function stopAdminRealtimeListeners() {
  if (unsubPlayers) {
    unsubPlayers();
    unsubPlayers = null;
  }
  if (unsubAttempts) {
    unsubAttempts();
    unsubAttempts = null;
  }
  closeStudentReport();
}

export function refreshAdminView() {
  renderAdminDashboard();
}

/* =========================================================
   STANDALONE ADMIN AUTH & INITIALIZATION (admin.html)
   ========================================================= */

function showAdminAuthError(msg) {
  const banner = document.getElementById("admin-auth-error");
  if (!banner) return;
  if (!msg) {
    banner.textContent = "";
    banner.classList.add("hidden");
  } else {
    banner.textContent = msg;
    banner.classList.remove("hidden");
  }
}

function formatAdminAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Incorrect teacher email or password.";
  }
  if (code === "auth/operation-not-allowed") {
    return "Email/Password sign-in is not enabled in Firebase Authentication Console yet.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many login attempts. Please wait a moment and try again.";
  }
  return err?.message || "Failed to sign in.";
}

async function verifyIsAuthorizedAdmin(user) {
  // Check dedicated admins/{uid} allowlist first
  try {
    const adminSnap = await getDoc(doc(db, "admins", user.uid));
    if (adminSnap.exists()) {
      return { authorized: true, name: adminSnap.data()?.name || user.displayName || user.email };
    }
  } catch {
    // Continue to players check
  }

  // Fallback check: players/{uid} with role === "admin" (set via Firebase Console)
  try {
    const playerSnap = await getDoc(doc(db, "players", user.uid));
    if (playerSnap.exists() && playerSnap.data()?.role === "admin") {
      return { authorized: true, name: playerSnap.data()?.name || user.displayName || user.email };
    }
  } catch {
    // Ignore
  }

  return { authorized: false, name: "" };
}

function setAdminPageView(state, adminName = "") {
  const loadingEl = document.getElementById("admin-auth-loading");
  const authEl = document.getElementById("admin-auth-section");
  const dashEl = document.getElementById("admin-section");
  const sessionBarEl = document.getElementById("admin-session-bar");
  const nameEl = document.getElementById("admin-header-name");

  if (state === "loading") {
    loadingEl?.classList.remove("hidden");
    authEl?.classList.add("hidden");
    dashEl?.classList.add("hidden");
    sessionBarEl?.classList.add("hidden");
    return;
  }

  loadingEl?.classList.add("hidden");

  if (state === "dashboard") {
    authEl?.classList.add("hidden");
    dashEl?.classList.remove("hidden");
    sessionBarEl?.classList.remove("hidden");
    if (nameEl) nameEl.textContent = adminName || "Teacher";
    return;
  }

  // "login"
  authEl?.classList.remove("hidden");
  dashEl?.classList.add("hidden");
  sessionBarEl?.classList.add("hidden");
}

function bindAdminAuthControls() {
  document.querySelectorAll(".toggle-pw-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const isPassword = input.type === "password";
      input.type = isPassword ? "text" : "password";
      const icon = btn.querySelector("i");
      if (icon) {
        icon.className = isPassword ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
      }
    });
  });

  document.getElementById("admin-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    showAdminAuthError("");
    const email = (document.getElementById("admin-login-email")?.value || "").trim().toLowerCase();
    const password = document.getElementById("admin-login-password")?.value || "";
    const submitBtn = document.getElementById("admin-login-submit");

    try {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> VERIFYING...';
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      showAdminAuthError(formatAdminAuthError(err));
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-lock-open"></i> SIGN IN TO ADMIN PANEL';
    }
  });

  document.getElementById("admin-logout-btn")?.addEventListener("click", async () => {
    stopAdminRealtimeListeners();
    await signOut(auth);
    showAdminToast("👋 Logged out of Admin Portal.");
  });
}

document.addEventListener("DOMContentLoaded", () => {
  // Only bootstrap standalone portal when running on admin.html
  if (!document.getElementById("admin-auth-section")) return;

  setAdminPageView("loading");
  bindAdminAuthControls();
  bindAdminUIListeners();

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      stopAdminRealtimeListeners();
      setAdminPageView("login");
      return;
    }

    const check = await verifyIsAuthorizedAdmin(user);
    if (!check.authorized) {
      stopAdminRealtimeListeners();
      await signOut(auth);
      setAdminPageView("login");
      showAdminAuthError("Access denied: This account is not an authorized Teacher/Admin.");
      return;
    }

    showAdminAuthError("");
    setAdminPageView("dashboard", check.name);
    startAdminRealtimeListeners(db, showAdminToast);
  });
});
