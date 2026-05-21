import {
  findQuizById,
  getCurrentRoom,
  getLeaderboard,
  getSession,
  getUserResult,
  initializeAppData
} from "./data.js";

initializeAppData();

const gateCard = document.getElementById("resultLockCard");
const gateTitle = document.getElementById("resultGateTitle");
const gateMessage = document.getElementById("resultGateMessage");
const board = document.getElementById("resultBoard");
const resultQuizTitle = document.getElementById("resultQuizTitle");
const scoreSummary = document.getElementById("scoreSummary");
const leaderboardList = document.getElementById("leaderboardList");

function setGate(title, message) {
  if (gateTitle) gateTitle.textContent = title;
  if (gateMessage) gateMessage.textContent = message;
}

function renderLeaderboard(entries) {
  if (!leaderboardList) return;
  leaderboardList.innerHTML = entries.length
    ? `
      <div class="table-wrap">
        <table class="leaderboard-table">
          <thead>
            <tr><th>Rank</th><th>Name</th><th>Email</th><th>Score</th></tr>
          </thead>
          <tbody>
            ${entries.map((entry) => {
              const medal = entry.rank === 1 ? "🥇" : entry.rank === 2 ? "🥈" : entry.rank === 3 ? "🥉" : `#${entry.rank}`;
              return `
                <tr class="${entry.rank <= 3 ? `top-${entry.rank}` : ""}">
                  <td>${medal}</td>
                  <td>${entry.full_name || "Unknown"}</td>
                  <td>${entry.email || "No Email"}</td>
                  <td>${entry.score}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `
    : `<article class="quiz-card"><p>No results submitted yet.</p></article>`;
}

function renderScoreSummary(result, quiz) {
  if (!scoreSummary) return;
  const totalQuestions = Number(result?.totalQuestions) || quiz.questions.length || 0;
  const score = Number(result?.score) || 0;
  const maxScore = Math.max(1, totalQuestions * 10);
  const scorePercent = Math.round((score / maxScore) * 100);
  const correctAnswers = Math.round(score / 10);
  const incorrectAnswers = Math.max(0, totalQuestions - correctAnswers);

  scoreSummary.innerHTML = `
    <article class="stat-card panel">
      <strong>Your Score: ${score}/${maxScore}</strong>
      <span>${correctAnswers} correct out of ${totalQuestions}</span>
      <div class="result-progress-track"><i style="width: ${scorePercent}%;"></i></div>
    </article>
    <article class="stat-card panel"><strong>${correctAnswers}</strong><span>Correct answers</span></article>
    <article class="stat-card panel"><strong>${incorrectAnswers}</strong><span>Incorrect answers</span></article>
  `;
}

async function initResultPage() {
  const session = await getSession();
  if (!session?.id) {
    window.location.href = "./login.html?role=user";
    return;
  }

  const queryQuizId = new URLSearchParams(window.location.search).get("quiz");
  const room = getCurrentRoom();
  const quizId = queryQuizId || room?.quizId;
  if (!quizId) {
    setGate("Result unavailable", "Missing quiz ID. Rejoin room and submit again.");
    return;
  }

  const quiz = await findQuizById(quizId);
  if (!quiz) {
    setGate("Quiz not found", "We could not find this quiz record.");
    return;
  }

  const isPublished = Boolean(quiz.isResultPublished ?? quiz.host?.resultsVisible);
  console.log("Visibility:", isPublished);

  if (!isPublished) {
    setGate("Results not published yet", "Wait for admin to publish results.");
    board?.classList.add("hidden-block");
    gateCard?.classList.remove("hidden-block");
    return;
  }

  const resultData = await getUserResult(quiz.id, session.id);
  console.log("Result:", resultData);
  if (!resultData) {
    setGate("No submission found", "Submit the quiz first to see your score.");
    return;
  }

  const leaderboard = await getLeaderboard(quiz.id);
  if (resultQuizTitle) resultQuizTitle.textContent = quiz.title || "Quiz Results";
  renderScoreSummary(resultData, quiz);
  renderLeaderboard(leaderboard);

  gateCard?.classList.add("hidden-block");
  board?.classList.remove("hidden-block");
}

initResultPage().catch((error) => {
  console.error("[result.js] init failed:", error);
  setGate("Unable to load results", error?.message || "Unexpected error.");
});
