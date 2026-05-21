import { dbGet, dbPush, dbSet } from "./db.js";
import { getUserRole } from "./auth.js";
import {
  findQuizById,
  getCurrentRoom,
  getSession,
  initializeAppData,
  scoreQuiz,
  submitAttempt
} from "./data.js";

function normalizeAnswers(answerInput) {
  if (Array.isArray(answerInput)) return answerInput;
  if (answerInput && typeof answerInput === "object") {
    return Object.keys(answerInput)
      .sort((a, b) => Number(a) - Number(b))
      .map((key) => answerInput[key]);
  }
  return [];
}

function calculateScore(correctAnswers, submittedAnswers) {
  const expected = normalizeAnswers(correctAnswers);
  const received = normalizeAnswers(submittedAnswers);
  let score = 0;

  for (let i = 0; i < expected.length; i += 1) {
    if (String(received[i] ?? "").trim().toUpperCase() === String(expected[i] ?? "").trim().toUpperCase()) {
      score += 1;
    }
  }
  return score;
}

export async function createQuiz(adminId, quizData) {
  console.log("[quiz.js] createQuiz() start:", { adminId, title: quizData?.title });
  const role = await getUserRole(adminId);
  if (role !== "admin" && role !== "superadmin") {
    throw new Error("Only admin or superadmin can create quizzes.");
  }

  const quizRef = dbPush("quizzes");
  const quizId = quizRef.key;
  const safeQuiz = {
    quizId,
    adminId,
    title: String(quizData?.title || "").trim(),
    questions: Array.isArray(quizData?.questions) ? quizData.questions : [],
    correctAnswers: normalizeAnswers(quizData?.correctAnswers),
    createdAt: Date.now()
  };

  if (!safeQuiz.title || safeQuiz.questions.length === 0) {
    throw new Error("Quiz title and at least one question are required.");
  }

  await dbSet(`quizzes/${quizId}`, safeQuiz);
  console.log("[quiz.js] createQuiz() success:", { quizId });
  return safeQuiz;
}

export async function joinQuiz(roomCode, userId) {
  console.log("[quiz.js] joinQuiz() start:", { roomCode, userId });
  const role = await getUserRole(userId);
  if (role !== "user" && role !== "admin" && role !== "superadmin") {
    throw new Error("User role not found. Login first.");
  }

  const room = await dbGet(`rooms/${roomCode}`);
  if (!room) {
    throw new Error("Room not found.");
  }

  await dbSet(`rooms/${roomCode}/participants/${userId}`, {
    joinedAt: Date.now(),
    role
  });

  console.log("[quiz.js] joinQuiz() success:", { roomCode, userId });
  return { roomCode, userId, joined: true };
}

export async function submitQuiz(quizId, userId, answers) {
  console.log("[quiz.js] submitQuiz() start:", { quizId, userId });
  const quiz = await dbGet(`quizzes/${quizId}`);
  if (!quiz) {
    throw new Error("Quiz not found.");
  }

  const score = calculateScore(quiz.correctAnswers, answers);
  const payload = {
    userId,
    quizId,
    answers: normalizeAnswers(answers),
    score,
    totalQuestions: normalizeAnswers(quiz.correctAnswers).length,
    submittedAt: Date.now()
  };

  await dbSet(`results/${quizId}/${userId}`, payload);
  console.log("[quiz.js] submitQuiz() success:", { quizId, userId, score });
  return payload;
}

export async function getLeaderboard(quizId) {
  console.log("[quiz.js] getLeaderboard() start:", { quizId });
  const results = await dbGet(`results/${quizId}`);
  if (!results) {
    console.log("[quiz.js] getLeaderboard() no results");
    return [];
  }

  const leaderboard = Object.values(results)
    .sort((a, b) => {
      if ((b?.score || 0) !== (a?.score || 0)) return (b?.score || 0) - (a?.score || 0);
      return (a?.submittedAt || 0) - (b?.submittedAt || 0);
    })
    .slice(0, 10);

  console.log("[quiz.js] getLeaderboard() success:", { count: leaderboard.length });
  return leaderboard;
}

export async function getAllUsers(requesterId) {
  console.log("[quiz.js] getAllUsers() start:", { requesterId });
  const role = await getUserRole(requesterId);
  if (role !== "superadmin") {
    throw new Error("Only superadmin can view all users.");
  }
  const users = await dbGet("users");
  console.log("[quiz.js] getAllUsers() success");
  return users || {};
}

export async function getAllQuizzes(requesterId) {
  console.log("[quiz.js] getAllQuizzes() start:", { requesterId });
  const role = await getUserRole(requesterId);
  if (role !== "superadmin") {
    throw new Error("Only superadmin can view all quizzes.");
  }
  const quizzes = await dbGet("quizzes");
  console.log("[quiz.js] getAllQuizzes() success");
  return quizzes || {};
}

let activeQuiz = null;
let activeSession = null;
let currentQuestionIndex = 0;
let answerMap = {};
let quizStartMs = 0;
let pollingTimer = null;

function setQuizPageMessage(text, isError = false) {
  const message = document.getElementById("quizMessage");
  if (!message) return;
  message.textContent = text;
  message.style.color = isError ? "var(--danger)" : "var(--muted)";
}

function setQuizWaitingState(text) {
  const title = document.getElementById("quizQuestionTitle");
  const progress = document.getElementById("quizProgress");
  const answerArea = document.getElementById("quizAnswerArea");
  const nextButton = document.getElementById("nextQuestionBtn");
  if (title) title.textContent = text;
  if (progress) progress.textContent = "Waiting room";
  if (answerArea) answerArea.innerHTML = `<p class="muted-copy">You are connected. The quiz will appear when host starts it.</p>`;
  if (nextButton) nextButton.disabled = true;
}

function renderCurrentQuestion() {
  if (!activeQuiz?.questions?.length) {
    setQuizPageMessage("This quiz has no questions yet.", true);
    return;
  }

  const question = activeQuiz.questions[currentQuestionIndex];
  const progress = document.getElementById("quizProgress");
  const title = document.getElementById("quizQuestionTitle");
  const answerArea = document.getElementById("quizAnswerArea");
  const typeBadge = document.getElementById("questionTypeBadge");
  const nextButton = document.getElementById("nextQuestionBtn");
  const roomCodeBadge = document.getElementById("quizRoomCodeBadge");
  const optionName = `question-${question.id}`;

  if (progress) progress.textContent = `Question ${currentQuestionIndex + 1} of ${activeQuiz.questions.length}`;
  if (title) title.textContent = question.prompt || "Untitled question";
  if (typeBadge) typeBadge.textContent = String(question.type || "mcq").toUpperCase();
  if (roomCodeBadge) roomCodeBadge.textContent = `Room ${activeQuiz.host?.roomCode || ""}`;

  if (answerArea) {
    answerArea.innerHTML = `<div class="quiz-options">${(question.options || []).map((option, index) => {
      const choice = String.fromCharCode(65 + index);
      const inputId = `${optionName}-${choice}`;
      const checked = answerMap[question.id] === choice ? "checked" : "";
      return `
        <label class="quiz-option" for="${inputId}">
          <input id="${inputId}" type="radio" name="${optionName}" value="${choice}" ${checked}>
          <span class="quiz-option-text"><strong>${choice}.</strong> ${option}</span>
        </label>
      `;
    }).join("")}</div>`;

    const optionInputs = [...answerArea.querySelectorAll(`input[name="${optionName}"]`)];
    const syncSelectedState = () => {
      optionInputs.forEach((input) => {
        input.closest(".quiz-option")?.classList.toggle("selected", input.checked);
      });
      if (nextButton) nextButton.disabled = !optionInputs.some((input) => input.checked);
    };

    optionInputs.forEach((input) => {
      input.addEventListener("change", () => {
        if (input.checked) {
          answerMap[question.id] = input.value;
        }
        syncSelectedState();
      });
    });
    syncSelectedState();
  }

  if (nextButton) {
    nextButton.textContent = currentQuestionIndex === activeQuiz.questions.length - 1 ? "Submit Quiz" : "Next Question";
  }
}

async function submitParticipantAttempt() {
  if (!activeQuiz || !activeSession) return;
  const score = scoreQuiz(activeQuiz, answerMap);
  const totalTime = Math.max(1, Math.floor((Date.now() - quizStartMs) / 1000));

  await submitAttempt({
    quizId: activeQuiz.id,
    userId: activeSession.id,
    userName: activeSession.name || "",
    userEmail: activeSession.email || "",
    answers: answerMap,
    score,
    totalQuestions: activeQuiz.questions.length,
    totalTime
  });

  window.location.href = `./result.html?quiz=${encodeURIComponent(activeQuiz.id)}`;
}

async function syncQuizStatus() {
  if (!activeQuiz?.id) return;
  const latestQuiz = await findQuizById(activeQuiz.id);
  if (!latestQuiz) {
    setQuizPageMessage("Quiz session not found.", true);
    return;
  }

  activeQuiz = latestQuiz;
  const status = String(activeQuiz.host?.status || "draft").toLowerCase();

  if (status === "draft") {
    setQuizWaitingState("Waiting for host to start quiz...");
    setQuizPageMessage("Host has not started yet.");
    return;
  }

  if (status === "ended") {
    setQuizPageMessage("Quiz has ended. Redirecting to results...");
    await submitParticipantAttempt();
    return;
  }

  setQuizPageMessage("");
  renderCurrentQuestion();
}

async function setupQuizPage() {
  initializeAppData();

  activeSession = await getSession();
  if (!activeSession?.id) {
    window.location.href = "./login.html?role=user";
    return;
  }

  const room = getCurrentRoom();
  const quizId = room?.quizId || new URLSearchParams(window.location.search).get("quiz");
  if (!quizId) {
    setQuizPageMessage("Missing quiz session. Rejoin with room code.", true);
    return;
  }

  activeQuiz = await findQuizById(quizId);
  if (!activeQuiz) {
    setQuizPageMessage("Quiz not found. Rejoin with a valid room code.", true);
    return;
  }

  quizStartMs = Date.now();
  answerMap = {};
  currentQuestionIndex = 0;

  const nextButton = document.getElementById("nextQuestionBtn");
  nextButton?.addEventListener("click", async () => {
    const question = activeQuiz.questions[currentQuestionIndex];
    const selected = document.querySelector(`input[name="question-${question.id}"]:checked`);
    if (!selected) {
      setQuizPageMessage("Select an option to continue.", true);
      return;
    }

    answerMap[question.id] = selected.value;
    setQuizPageMessage("");

    if (currentQuestionIndex >= activeQuiz.questions.length - 1) {
      await submitParticipantAttempt();
      return;
    }

    currentQuestionIndex += 1;
    renderCurrentQuestion();
  });

  await syncQuizStatus();
  pollingTimer = setInterval(syncQuizStatus, 2000);
}

if (document.body?.dataset?.page === "quiz") {
  setupQuizPage().catch((error) => {
    console.error("[quiz.js] setupQuizPage() failed:", error);
    setQuizPageMessage(error?.message || "Unable to load quiz.");
  });
}

window.addEventListener("beforeunload", () => {
  if (pollingTimer) clearInterval(pollingTimer);
});
