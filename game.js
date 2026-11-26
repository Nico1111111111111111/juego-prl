const TOTAL_ROUNDS = 5;
const DECISIONS_PER_ROUND = 4;
const TOTAL_DECISIONS = TOTAL_ROUNDS * DECISIONS_PER_ROUND;
const GAME_DURATION_MS = 15 * 60 * 1000;

const intro = document.querySelector("#intro");
const game = document.querySelector("#game");
const summary = document.querySelector("#summary");
const startButton = document.querySelector("#start-button");
const restartButton = document.querySelector("#restart-button");
const timerElement = document.querySelector("#timer");
const timerCard = document.querySelector("#timer-card");
const optionsElement = document.querySelector("#options");
const feedbackElement = document.querySelector("#feedback");
const nextButton = document.querySelector("#next-button");
const takeawayElement = document.querySelector("#round-takeaway");

let scenarios = [];
let currentRound = 0;
let currentStep = 0;
let score = 0;
let answers = [];
let gameStartTime = 0;
let timerInterval = null;
let decisionLocked = false;
let correctAnswerOffsets = [];

async function loadScenarios() {
  try {
    const response = await fetch("./scenarios.json");
    if (!response.ok) throw new Error(`No se pudo cargar scenarios.json (${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data) || data.length !== TOTAL_ROUNDS ||
        data.some((scenario) => !scenario.title || !hasSingleCorrectOption(scenario.options) ||
          !Array.isArray(scenario.followUps) || scenario.followUps.length !== DECISIONS_PER_ROUND - 1 ||
          scenario.followUps.some((step) => !step.prompt || !step.discussion || !hasSingleCorrectOption(step.options)))) {
      throw new Error("El archivo scenarios.json no contiene los cinco retos de cuatro decisiones.");
    }
    scenarios = data;
    startButton.disabled = false;
  } catch (error) {
    startButton.disabled = true;
    startButton.textContent = "No se pudieron cargar los retos";
    const message = document.createElement("p");
    message.className = "load-error";
    message.setAttribute("role", "alert");
    message.textContent = "Para cargar scenarios.json, abre esta carpeta con un servidor local (por ejemplo: python -m http.server) y vuelve a cargar la página.";
    startButton.insertAdjacentElement("afterend", message);
    console.error(error);
  }
}

function hasSingleCorrectOption(options) {
  return Array.isArray(options) &&
    options.filter((option) => option.correct === true).length === 1;
}

function startGame() {
  currentRound = 0;
  currentStep = 0;
  score = 0;
  answers = [];
  correctAnswerOffsets = scenarios.map(() => Math.floor(Math.random() * 3));
  gameStartTime = performance.now();
  intro.classList.add("hidden");
  summary.classList.add("hidden");
  game.classList.remove("hidden");
  renderDecision();
  updateTimer();
  timerInterval = window.setInterval(updateTimer, 250);
}

function renderDecision() {
  const scenario = scenarios[currentRound];
  const decision = currentStep === 0
    ? { prompt: scenario.prompt, discussion: scenario.discussion, options: scenario.options }
    : scenario.followUps[currentStep - 1];
  decisionLocked = false;
  document.querySelector("#round-title").textContent = `Decisión ${currentRound * DECISIONS_PER_ROUND + currentStep + 1} de ${TOTAL_DECISIONS}`;
  document.querySelector("#category").textContent = scenario.category;
  document.querySelector("#scenario-title").textContent = scenario.title;
  document.querySelector("#scenario-description").textContent = scenario.description;
  document.querySelector("#discussion-title").textContent = "Antes de decidir";
  document.querySelector("#discussion-prompt").textContent = decision.discussion;
  document.querySelector("#score").textContent = score;
  document.querySelector("#progress-label").textContent = `PREGUNTA ${currentRound * DECISIONS_PER_ROUND + currentStep + 1} DE ${TOTAL_DECISIONS} · SITUACIÓN ${currentRound + 1} DE ${TOTAL_ROUNDS}`;
  document.querySelector("#question-prompt").textContent = decision.prompt;
  document.querySelector("#round-status").textContent = "Debatid la situación y elegid por consenso. Después podréis pasar a la siguiente decisión.";
  updateProgress();
  feedbackElement.className = "feedback hidden";
  feedbackElement.replaceChildren();
  takeawayElement.classList.add("hidden");
  nextButton.classList.add("hidden");
  optionsElement.replaceChildren();

  getOrderedOptions(decision.options, currentRound, currentStep).forEach(({ option, originalIndex }, index) => {
    const button = document.createElement("button");
    button.className = "option-button";
    button.type = "button";
    button.dataset.index = String(index);

    const marker = document.createElement("span");
    marker.className = "option-marker";
    marker.setAttribute("aria-hidden", "true");
    marker.textContent = String.fromCharCode(65 + index);
    const text = document.createElement("span");
    text.textContent = option.text;

    button.append(marker, text);
    const roundNumber = currentRound;
    const stepNumber = currentStep;
    button.addEventListener("click", () => chooseOption(originalIndex, index, roundNumber, stepNumber));
    optionsElement.append(button);
  });
}

function getOrderedOptions(options, roundIndex, stepIndex) {
  const correctIndex = options.findIndex((option) => option.correct === true);
  const correct = { option: options[correctIndex], originalIndex: correctIndex };
  const distractors = options
    .map((option, originalIndex) => ({ option, originalIndex }))
    .filter((choice) => choice.originalIndex !== correctIndex);

  for (let index = distractors.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [distractors[index], distractors[swapIndex]] = [distractors[swapIndex], distractors[index]];
  }

  const ordered = new Array(options.length);
  const correctPosition = (correctAnswerOffsets[roundIndex] + stepIndex) % options.length;
  ordered[correctPosition] = correct;
  let distractorIndex = 0;
  for (let index = 0; index < ordered.length; index += 1) {
    if (!ordered[index]) ordered[index] = distractors[distractorIndex++];
  }
  return ordered;
}

function renderFinalHuddle() {
  decisionLocked = true;
  document.querySelector("#round-title").textContent = "Repaso final";
  document.querySelector("#category").textContent = "CIERRE DEL TURNO";
  document.querySelector("#scenario-title").textContent = "Las 20 preguntas están completas";
  document.querySelector("#scenario-description").textContent = "El juego terminará al llegar a cero el contador de 15 minutos. Mientras tanto, revisad las ideas clave del equipo.";
  document.querySelector("#discussion-title").textContent = "Puesta en común";
  document.querySelector("#discussion-prompt").textContent = "Comentad cuál de estas medidas aplicaríais primero y cómo la compartiríais con el equipo.";
  document.querySelector("#progress-label").textContent = "20 PREGUNTAS COMPLETADAS · TURNO EN CURSO";
  document.querySelector("#question-prompt").textContent = "IDEAS CLAVE DEL TURNO";
  document.querySelector("#round-status").textContent = "El resumen final aparecerá cuando termine el temporizador.";
  document.querySelector("#round-takeaway-text").textContent = scenarios
    .map((scenario) => `${scenario.title}: ${scenario.takeaway}`)
    .join("\n\n");
  document.querySelector("#score").textContent = score;
  updateProgress();
  optionsElement.replaceChildren();
  feedbackElement.className = "feedback hidden";
  feedbackElement.replaceChildren();
  takeawayElement.classList.remove("hidden");
  nextButton.classList.add("hidden");
}

function chooseOption(originalIndex, displayIndex, roundNumber, stepNumber) {
  if (decisionLocked || roundNumber !== currentRound || stepNumber !== currentStep) return;
  decisionLocked = true;
  const scenario = scenarios[currentRound];
  const decision = currentStep === 0 ? scenario : scenario.followUps[currentStep - 1];
  const selected = decision.options[originalIndex];
  const correct = selected.correct === true;
  if (correct) score += 1;
  answers[currentRound * DECISIONS_PER_ROUND + currentStep] = { correct };
  const isLastQuestion = currentStep === DECISIONS_PER_ROUND - 1;
  const nextText = isLastQuestion
    ? currentRound === TOTAL_ROUNDS - 1 ? "Ir al repaso final" : "Siguiente situación"
    : "Siguiente pregunta";

  [...optionsElement.children].forEach((button, optionIndex) => {
    button.disabled = true;
    if (optionIndex === displayIndex) {
      button.classList.add(correct ? "selected-good" : "selected-bad");
      button.querySelector(".option-marker").textContent = correct ? "✓" : "×";
    }
  });
  document.querySelector("#score").textContent = score;
  document.querySelector("#round-status").textContent = `Decisión registrada. Comentadla y pulsad «${nextText}» para continuar.`;
  updateProgress();

  const heading = document.createElement("strong");
  heading.textContent = correct ? "¡Buena decisión de equipo!" : "Hay una opción más segura.";
  const explanation = document.createElement("span");
  explanation.textContent = selected.feedback;
  feedbackElement.replaceChildren(heading, explanation);
  feedbackElement.className = `feedback${correct ? "" : " incorrect"}`;
  nextButton.firstChild.textContent = `${nextText} `;
  nextButton.classList.remove("hidden");
}

function advanceDecision() {
  if (!decisionLocked || currentRound >= TOTAL_ROUNDS) return;
  if (currentStep < DECISIONS_PER_ROUND - 1) {
    currentStep += 1;
    renderDecision();
    return;
  }

  currentRound += 1;
  currentStep = 0;
  if (currentRound === TOTAL_ROUNDS) renderFinalHuddle();
  else renderDecision();
}

function updateProgress() {
  const completed = answers.filter(Boolean).length;
  document.querySelector("#progress-fill").style.width = `${(completed / TOTAL_DECISIONS) * 100}%`;
  document.querySelector("#progress-track").setAttribute("aria-valuenow", completed);
}

function updateTimer() {
  const elapsed = performance.now() - gameStartTime;
  if (elapsed >= GAME_DURATION_MS) {
    finishGame();
    return;
  }

  const gameSecondsLeft = Math.ceil((GAME_DURATION_MS - elapsed) / 1000);
  timerElement.textContent = formatTime(gameSecondsLeft);
  timerElement.setAttribute("aria-label", `${Math.floor(gameSecondsLeft / 60)} minutos y ${gameSecondsLeft % 60} segundos de juego restantes`);
  timerCard.classList.toggle("urgent", gameSecondsLeft <= 30);
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function finishGame() {
  if (performance.now() - gameStartTime < GAME_DURATION_MS) return;
  window.clearInterval(timerInterval);
  timerInterval = null;
  game.classList.add("hidden");
  summary.classList.remove("hidden");
  document.querySelector("#progress-fill").style.width = "100%";
  document.querySelector("#progress-track").setAttribute("aria-valuenow", TOTAL_DECISIONS);
  document.querySelector("#final-score").textContent = score;
  document.querySelector("#summary-title").textContent = score >= 16 ? "Buen trabajo, equipo." : "Cada reto os hace más fuertes.";
  document.querySelector("#summary-message").textContent = `Habéis completado los 15 minutos con ${score} de ${TOTAL_DECISIONS} decisiones seguras.`;

  const reviewList = document.querySelector("#review-list");
  reviewList.replaceChildren();
  scenarios.forEach((scenario, index) => {
    const roundScore = answers.slice(index * DECISIONS_PER_ROUND, (index + 1) * DECISIONS_PER_ROUND)
      .filter((answer) => answer && answer.correct).length;
    const item = document.createElement("article");
    item.className = "review-item";
    const icon = document.createElement("span");
    icon.className = "review-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = roundScore === DECISIONS_PER_ROUND ? "✓" : "↗";
    const copy = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = scenario.title;
    const text = document.createElement("p");
    text.textContent = `${roundScore} de ${DECISIONS_PER_ROUND} decisiones seguras. ${scenario.takeaway}`;
    copy.append(title, text);
    item.append(icon, copy);
    reviewList.append(item);
  });
}

startButton.addEventListener("click", startGame);
nextButton.addEventListener("click", advanceDecision);
restartButton.addEventListener("click", () => {
  summary.classList.add("hidden");
  intro.classList.remove("hidden");
});
loadScenarios();