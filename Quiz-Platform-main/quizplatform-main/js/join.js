import {
  addParticipantToQuiz,
  clearCurrentRoom,
  findQuizByRoomCode,
  getSession,
  initializeAppData
} from "./data.js";

initializeAppData();

const form = document.getElementById("joinForm");
const roomCodeInput = document.getElementById("roomCodeInput");
const message = document.getElementById("joinMessage");
const waitingCard = document.getElementById("waitingCard");
const waitingQuizTitle = document.getElementById("waitingQuizTitle");
const waitingDescription = document.getElementById("waitingDescription");
const waitingStatusBadge = document.getElementById("waitingStatusBadge");
const waitingParticipantName = document.getElementById("waitingParticipantName");
const leaveRoomBtn = document.getElementById("leaveRoomBtn");

function setMessage(text, isError = false) {
  if (!message) return;
  message.textContent = text;
  message.style.color = isError ? "var(--danger)" : "var(--muted)";
}

function normalizeRoomCode(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 6);
}

async function redirectToQuizByRoomCode(roomCode) {
  const session = await getSession();
  if (!session?.id) {
    window.location.href = "./login.html?role=user";
    return;
  }

  const quiz = await findQuizByRoomCode(roomCode);
  if (!quiz) {
    throw new Error("Room not found. Please check the 6-digit code.");
  }

  await addParticipantToQuiz(quiz.id, {
    userId: session.id,
    name: session.name || "Participant"
  });

  if (waitingQuizTitle) waitingQuizTitle.textContent = quiz.title || "Quiz Room";
  if (waitingDescription) waitingDescription.textContent = quiz.description || "You have joined successfully.";
  if (waitingStatusBadge) waitingStatusBadge.textContent = quiz.host?.status || "joined";
  if (waitingParticipantName) waitingParticipantName.textContent = session.name || "Participant";
  waitingCard?.classList.remove("hidden-block");

  window.location.href = `./quiz.html?quiz=${encodeURIComponent(quiz.id)}`;
}

const params = new URLSearchParams(window.location.search);
const codeFromUrl = normalizeRoomCode(params.get("code"));
if (roomCodeInput && codeFromUrl) {
  roomCodeInput.value = codeFromUrl;
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const roomCode = normalizeRoomCode(roomCodeInput?.value);

  if (roomCode.length !== 6) {
    setMessage("Enter a valid 6-digit room code.", true);
    return;
  }

  try {
    setMessage("Joining room...");
    await redirectToQuizByRoomCode(roomCode);
  } catch (error) {
    console.error("[join.js] join failed:", error);
    setMessage(error?.message || "Unable to join room.", true);
  }
});

leaveRoomBtn?.addEventListener("click", () => {
  clearCurrentRoom();
  waitingCard?.classList.add("hidden-block");
  setMessage("You left the room.");
});
