import { wireShareGroup } from "/assets/family-social.js";
import { speak, canSpeak } from "/assets/spelling-test.js?v=20261215";
import { getFamilyPreferences, saveFamilyPreferences, getBestScore, setBestScore } from "/assets/family-storage.js";

const DATA_URL = "/data/spelling-games.json?v=20261215";

const MODE_META = {
  beginner: {
    title: "Little Learner",
    copy: "Simple clues, gentle encouragement, and quick wins.",
    rounds: 8,
  },
  easy: {
    title: "Word Explorer",
    copy: "Playful spelling practice with friendly hints.",
    rounds: 8,
  },
  challenge: {
    title: "Spelling Star",
    copy: "A bigger brain workout with stronger clues.",
    rounds: 8,
  },
};

const CATEGORY_LABELS = {
  all: "All Categories",
  animals: "Animals",
  food: "Food",
  school: "School",
  nature: "Nature",
  family: "Family",
  colors: "Colors",
  space: "Space",
};

const state = {
  data: null,
  queue: [],
  index: 0,
  score: 0,
  best: getBestScore(),
  streak: 0,
  hints: 0,
  finished: false,
  settings: {
    category: "all",
    difficulty: "beginner",
  },
};

const els = {};

function $(id) { return document.getElementById(id); }
function shuffle(items) { return [...items].sort(() => Math.random() - 0.5); }

function trackWFL(eventName, data = {}) {
  const tracker = typeof window.trackWFL === "function"
    ? window.trackWFL
    : (window.WFLMeasurement && typeof window.WFLMeasurement.track === "function"
        ? window.WFLMeasurement.track
        : null);
  const payload = {
    page_path: window.location.pathname,
    page_title: document.title || "",
    tool_name: "spelling_games_for_kids",
    action_location: "spelling_game",
    ...data,
  };
  if (tracker) return tracker(eventName, payload);
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: eventName, ...payload });
  return payload;
}

async function loadData() {
  if (state.data) return state.data;
  const res = await fetch(DATA_URL);
  if (!res.ok) throw new Error("Unable to load spelling game data");
  state.data = await res.json();
  return state.data;
}

function filteredItems() {
  const pool = (state.data?.spelling || []).filter((item) => {
    if (state.settings.category !== "all" && item.category !== state.settings.category) return false;
    if (state.settings.difficulty !== "all" && item.difficulty !== state.settings.difficulty) return false;
    return true;
  });
  return shuffle(pool);
}

function createQueue() {
  const meta = MODE_META[state.settings.difficulty] || MODE_META.beginner;
  const pool = filteredItems();
  const queue = pool.slice(0, Math.min(meta.rounds, pool.length || meta.rounds));
  return queue;
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function updateTopBar() {
  setText(els.modeTitle, MODE_META[state.settings.difficulty]?.title || "Beginner");
  setText(els.modeCopy, MODE_META[state.settings.difficulty]?.copy || "Friendly spelling fun.");
  setText(els.categoryLabel, CATEGORY_LABELS[state.settings.category] || "All Categories");
  setText(els.scoreText, String(state.score));
  setText(els.bestText, String(state.best));
  setText(els.streakText, String(state.streak));
  const totalRounds = state.queue.length || MODE_META[state.settings.difficulty]?.rounds || 0;
  const currentRound = state.queue.length ? Math.min(state.index + 1, state.queue.length) : 0;
  els.progressText.textContent = `${currentRound}/${totalRounds}`;
}

function currentItem() {
  return state.queue[state.index];
}

function renderItem() {
  const item = currentItem();
  if (!item) return;
  els.emoji.textContent = item.emoji || "*";
  els.clue.textContent = item.clue;
  els.answer.value = "";
  els.feedback.textContent = state.settings.difficulty === "challenge"
    ? "Take your time and type the spelling."
    : "Type the word that matches the clue.";
  state.tip = 0;
  showBoxes();
  if (state.started) els.input.focus({ preventScroll: true });
  updateTopBar();
}

// One box per letter; hints fill them in from the left
function showBoxes() {
  const word = currentItem()?.word || "";
  els.boxes.innerHTML = "";
  [...word].forEach((letter, i) => {
    const box = document.createElement("span");
    box.className = "letter-box";
    box.textContent = i < state.tip ? letter : "_";
    els.boxes.appendChild(box);
  });
  els.boxes.setAttribute("aria-label", `${word.length} letters`);
}

function showFeedback(message, good = true) {
  els.feedback.textContent = message;
  els.feedback.classList.toggle("is-good", good);
  els.feedback.classList.toggle("is-bad", !good);
}

function correctAnswer() {
  const item = currentItem();
  if (!item) return;
  state.score += 10 + item.word.length * 5;
  state.streak += 1;
  state.best = setBestScore(state.score);
  els.currentWord.classList.add("is-correct");
  showFeedback(
    state.settings.difficulty === "beginner"
      ? "Yay! Great job!"
      : state.settings.difficulty === "challenge"
        ? "Spelling Star!"
        : "Great spelling!",
    true
  );
  updateTopBar();
  state.locked = true;
  const round = state.queue;
  window.setTimeout(() => {
    els.currentWord.classList.remove("is-correct");
    if (state.queue !== round) return;
    state.locked = false;
    nextRound(true);
  }, 900);
}

function wrongAnswer() {
  state.streak = 0;
  state.score = Math.max(0, state.score - 5);
  els.currentWord.classList.add("is-wrong");
  showFeedback("Almost there - try again!", false);
  updateTopBar();
  window.setTimeout(() => els.currentWord.classList.remove("is-wrong"), 320);
}

function nextRound(autoCorrect = false) {
  const item = currentItem();
  if (autoCorrect && item) {
    els.solvedList.insertAdjacentHTML("beforeend", `<span class="family-word-pill is-found">${item.word}</span>`);
  }
  state.index += 1;
  if (state.index >= state.queue.length) {
    finishGame();
    return;
  }
  renderItem();
}

function finishGame() {
  state.finished = true;
  state.best = setBestScore(state.score);
  updateTopBar();
  els.modalTitle.textContent = state.settings.difficulty === "challenge" ? "Spelling Star!" : "Amazing!";
  els.modalMessage.textContent = "You finished the spelling adventure!";
  els.modalEmoji.textContent = "";
  els.modalScore.textContent = String(state.score);
  els.modalStreak.textContent = String(state.streak);
  els.modalBest.textContent = String(state.best);
  els.modal.classList.add("is-open");
  els.modal.hidden = false;
}

function resetGame() {
  state.finished = false;
  state.locked = false;
  state.score = 0;
  state.streak = 0;
  state.hints = 0;
  state.index = 0;
  state.queue = createQueue();
  els.solvedList.innerHTML = "";
  updateTopBar();
  if (!state.queue.length) {
    els.feedback.textContent = "No spelling cards match this filter yet. Try All Categories.";
    return;
  }
  renderItem();
}

function applyMode(mode) {
  state.settings.difficulty = mode;
  trackWFL("filter_used", {
    action_location: "mode_switcher",
    filter_type: "mode",
    value: mode,
  });
  saveFamilyPreferences({ spellingMode: mode });
  syncModeBody();
  resetGame();
}

function applyCategory(category) {
  state.settings.category = category;
  trackWFL("filter_used", {
    action_location: "category_switcher",
    filter_type: "category",
    value: category,
  });
  saveFamilyPreferences({ spellingCategory: category });
  resetGame();
}

function showActive() {
  els.modeButtons.forEach((button) => {
    const on = button.dataset.spellingMode === state.settings.difficulty;
    button.classList.toggle("is-active", on);
    button.setAttribute("aria-pressed", String(on));
  });
  els.categoryButtons.forEach((button) => {
    const on = button.dataset.spellingCategory === state.settings.category;
    button.classList.toggle("is-active", on);
    button.setAttribute("aria-pressed", String(on));
  });
}

function syncModeBody() {
  document.body.classList.toggle("spelling-beginner", state.settings.difficulty === "beginner");
  document.body.classList.toggle("spelling-easy", state.settings.difficulty === "easy");
  document.body.classList.toggle("spelling-challenge", state.settings.difficulty === "challenge");
}

function giveHint() {
  const item = currentItem();
  if (!item) return;
  state.started = true;
  state.tip = Math.min(state.tip + 1, item.word.length - 1);
  const prefix = item.word.slice(0, state.tip);
  els.answer.value = prefix;
  state.hints += 1;
  state.score = Math.max(0, state.score - 5);
  showBoxes();
  showFeedback(state.tip === 1 ? `Hint: it starts with ${prefix}.` : `Hint: the first ${state.tip} letters are ${prefix}.`, true);
  updateTopBar();
  els.input.focus({ preventScroll: true });
}

function checkAnswer() {
  if (state.finished || state.locked) return;
  state.started = true;
  const item = currentItem();
  if (!item) return;
  const value = (els.answer.value || "").trim().toUpperCase();
  if (!value) {
    showFeedback("Type your spelling first.", true);
    return;
  }
  if (value === item.word) {
    correctAnswer();
  } else {
    wrongAnswer();
  }
}

function wireButtons() {
  els.modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      applyMode(button.dataset.spellingMode);
      showActive();
    });
  });
  els.categoryButtons.forEach((button) => {
    button.addEventListener("click", () => {
      applyCategory(button.dataset.spellingCategory);
      showActive();
    });
  });
  els.check.addEventListener("click", checkAnswer);
  els.hint.addEventListener("click", giveHint);
  els.next.addEventListener("click", () => {
    if (state.finished || state.locked) return;
    state.started = true;
    nextRound(false);
  });
  if (canSpeak()) {
    els.hear.hidden = false;
    els.hear.addEventListener("click", () => {
      const item = currentItem();
      if (item) speak(item.word.toLowerCase());
    });
  }
  els.playAgain.addEventListener("click", () => {
    state.started = true;
    els.modal.hidden = true;
    els.modal.classList.remove("is-open");
    resetGame();
  });
  els.modalPlayAgain.addEventListener("click", () => {
    els.modal.hidden = true;
    els.modal.classList.remove("is-open");
    resetGame();
  });
  els.modalClose.addEventListener("click", () => {
    els.modal.hidden = true;
    els.modal.classList.remove("is-open");
  });
}

function wireInput() {
  els.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      checkAnswer();
    }
  });
}

async function init() {
  await loadData();
  els.modeTitle = $("spellingModeTitle");
  els.modeCopy = $("spellingModeCopy");
  els.categoryLabel = $("spellingCategoryLabel");
  els.scoreText = $("spellingScore");
  els.bestText = $("spellingBest");
  els.streakText = $("spellingStreak");
  els.progressText = $("spellingProgress");
  els.emoji = $("spellingEmoji");
  els.clue = $("spellingClue");
  els.answer = $("spellingAnswer");
  els.input = els.answer;
  els.feedback = $("spellingFeedback");
  els.currentWord = $("spellingCurrentWord");
  els.check = $("spellingCheck");
  els.hear = $("spellingHear");
  els.boxes = $("spellingBoxes");
  els.hint = $("spellingHint");
  els.next = $("spellingNext");
  els.playAgain = $("spellingPlayAgain");
  els.modal = $("spellingModal");
  els.modalClose = $("spellingModalClose");
  els.modalTitle = $("spellingModalTitle");
  els.modalMessage = $("spellingModalMessage");
  els.modalEmoji = $("spellingModalEmoji");
  els.modalScore = $("spellingModalScore");
  els.modalStreak = $("spellingModalStreak");
  els.modalBest = $("spellingModalBest");
  els.modalPlayAgain = $("spellingModalPlayAgain");
  els.solvedList = $("spellingSolvedList");
  els.modeButtons = Array.from(document.querySelectorAll("[data-spelling-mode]"));
  els.categoryButtons = Array.from(document.querySelectorAll("[data-spelling-category]"));

  const prefs = getFamilyPreferences();
  if (MODE_META[prefs.spellingMode]) state.settings.difficulty = prefs.spellingMode;
  if (CATEGORY_LABELS[prefs.spellingCategory]) state.settings.category = prefs.spellingCategory;
  syncModeBody();
  showActive();

  wireButtons();
  wireInput();
  document.querySelectorAll("[data-copy-link]").forEach((button) => {
    button.dataset.copyLink = window.location.href;
  });
  document.querySelectorAll("[data-facebook-share]").forEach((button) => {
    button.dataset.facebookShare = window.location.href;
  });
  wireShareGroup(document);
  resetGame();
}

window.addEventListener("DOMContentLoaded", init);

