// Spelling test: hear a word, type it, practice the ones you missed.
// Works with the grade lists on the page or with a family's own weekly list.
const DATA_URL = "/data/spelling-games.json?v=20261215";
const MAX_WORDS = 40;
const ROUND = 10;

export function canSpeak() {
  return "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export function speak(text, rate = 0.85) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = /^en/i.test(navigator.language || "") ? navigator.language : "en-US";
  u.rate = rate;
  window.speechSynthesis.speak(u);
}

const $ = (id) => document.getElementById(id);
const tidy = (w) => w.normalize("NFC").replace(/[‘’]/g, "'").trim().toLowerCase();

// Split a pasted list on commas, new lines, semicolons or tabs. Spaces stay, so "ice cream" is one item.
export function parseList(text) {
  const seen = new Set();
  return String(text || "").split(/[,;\n\r\t]+/)
    .map((w) => tidy(w.replace(/^\s*\d+[.)]\s*/, "")).replace(/\s+/g, " "))
    .filter((w) => /^\p{L}[\p{L}' -]{0,29}$/u.test(w) && !seen.has(w) && seen.add(w))
    .slice(0, MAX_WORDS);
}

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const test = { list: [], name: "", link: "", queue: [], index: 0, tries: 0, right: [], missed: [], sentences: {}, timer: 0, moving: false };
let gradesPromise = null;

function loadGrades() {
  gradesPromise = gradesPromise || fetch(DATA_URL).then((r) => {
    if (!r.ok) throw new Error("spelling lists " + r.status);
    return r.json();
  }).then((d) => d.grades).catch((e) => { gradesPromise = null; throw e; });
  return gradesPromise;
}

function show(step) {
  ["Setup", "Play", "Done"].forEach((name) => { $("spTest" + name).hidden = name !== step; });
}

function note(text, kind) {
  const el = $("spTestFeedback");
  el.textContent = text;
  el.classList.toggle("is-good", kind === "good");
  el.classList.toggle("is-bad", kind === "bad");
}

function current() { return test.queue[test.index]; }

function sayWord() {
  const word = current();
  const sentence = test.sentences[word];
  speak(sentence ? `${word}. ${sentence} ${word}.` : word);
}

function hidePeek() {
  window.clearTimeout(test.timer);
  $("spTestPeek").textContent = "";
}

function showWord() {
  const word = current();
  hidePeek();
  test.tries = 0;
  test.moving = false;
  $("spTestProgress").textContent = `Word ${test.index + 1} of ${test.queue.length}`;
  const sentence = test.sentences[word];
  $("spTestSentence").textContent = sentence
    ? sentence.replace(new RegExp(`\\b${word}\\b`, "i"), "_____")
    : `${word.replace(/[^\p{L}]/gu, "").length} letters`;
  const input = $("spTestInput");
  input.value = "";
  input.focus({ preventScroll: true });
  $("spTestCheck").textContent = "Check";
  note(canSpeak() ? "Listen, then type the word." : "Tap Show for 3 seconds, look carefully, then type the word.");
  if (canSpeak()) sayWord();
}

function start(words) {
  test.queue = shuffle(words);
  test.index = 0;
  test.right = [];
  test.missed = [];
  $("spTestName").textContent = test.name;
  show("Play");
  showWord();
}

function next() {
  test.index += 1;
  if (test.index >= test.queue.length) finish();
  else showWord();
}

function check() {
  if (test.moving) { next(); return; }
  const word = current();
  const typed = tidy($("spTestInput").value).replace(/\s+/g, " ");
  if (!typed) { note("Type the word first."); return; }
  hidePeek();
  if (typed === word) {
    if (test.tries === 0) test.right.push(word);
    test.moving = true;
    note(test.tries === 0 ? `Correct! ${word}` : `Yes, ${word}. You fixed it!`, "good");
  } else if (test.tries === 0) {
    test.tries = 1;
    test.missed.push(word);
    note("Not quite. Listen again and have one more try.", "bad");
    $("spTestInput").select();
    return;
  } else {
    test.moving = true;
    note(`The spelling is: ${word}`, "bad");
  }
  $("spTestCheck").textContent = test.index + 1 < test.queue.length ? "Next word" : "See my score";
}

function finish() {
  if (canSpeak()) window.speechSynthesis.cancel();
  const total = test.queue.length;
  $("spTestScore").textContent = `${test.right.length} out of ${total} right first time`;
  $("spTestMessage").textContent = test.missed.length
    ? "Words to practice:"
    : "Every word right first time. Brilliant spelling!";
  const box = $("spTestMissed");
  box.innerHTML = "";
  test.missed.forEach((w) => {
    const pill = document.createElement("span");
    pill.className = "family-word-pill";
    pill.textContent = w;
    box.appendChild(pill);
  });
  $("spTestRetry").hidden = !test.missed.length;
  $("spTestLinkNote").textContent = "";
  show("Done");
}

function choose(words, name, link, sentences) {
  test.list = words;
  test.name = name;
  test.link = link;
  test.sentences = sentences || {};
}

async function startGrade(id) {
  try {
    const grade = (await loadGrades()).find((g) => g.id === id);
    if (!grade) return;
    const pairs = grade.groups.flatMap((g) => g.words);
    choose(pairs.map((p) => p[0]), `${grade.name} spelling test`, `#test=${id}`, Object.fromEntries(pairs));
    start(shuffle(test.list).slice(0, ROUND));
    scrollToTest();
  } catch (err) {
    show("Setup");
    $("spTestListNote").textContent = "The list did not load. Check your connection and try again.";
  }
}

function useOwnList() {
  const words = parseList($("spTestList").value);
  if (!words.length) {
    $("spTestListNote").textContent = "Type at least one word, with a comma or a new line between words.";
    return false;
  }
  $("spTestListNote").textContent = "";
  choose(words, "My spelling list", "#words=" + words.map(encodeURIComponent).join(","), {});
  return true;
}

function scrollToTest() { $("spelling-test").scrollIntoView({ block: "start" }); }

function printSheet() {
  const sheet = $("spPrint");
  sheet.innerHTML = "";
  const h = document.createElement("h2");
  h.textContent = test.name;
  const p = document.createElement("p");
  p.textContent = "Name: ____________________    Date: ______________";
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  ["Look at the word", "Copy it", "Cover it and write it", "One more time"].forEach((t) => {
    const th = document.createElement("th"); th.textContent = t; head.appendChild(th);
  });
  const body = table.createTBody();
  test.list.forEach((w) => {
    const row = body.insertRow();
    row.insertCell().textContent = w;
    for (let i = 0; i < 3; i++) row.insertCell();
  });
  const foot = document.createElement("p");
  foot.textContent = "WordFindLab.com";
  sheet.append(h, p, table, foot);
  document.body.classList.add("sp-printing");
  window.print();
}

async function copyTestLink() {
  const url = location.origin + location.pathname + test.link;
  try {
    await navigator.clipboard.writeText(url);
    $("spTestLinkNote").textContent = "Link copied. Anyone who opens it gets this same list.";
  } catch (err) {
    $("spTestLinkNote").textContent = url;
  }
}

function openFromLink() {
  const grade = /^#test=(k|[1-5])$/.exec(location.hash);
  if (grade) { startGrade(grade[1]); return; }
  const own = /^#words=(.+)$/.exec(location.hash);
  if (!own) return;
  let text = "";
  try { text = decodeURIComponent(own[1]); } catch (err) { return; }
  $("spTestList").value = parseList(text).join("\n");
  show("Setup");
  scrollToTest();
}

function init() {
  if (!$("spelling-test")) return;
  document.querySelectorAll("[data-spelling-grade]").forEach((b) => {
    b.addEventListener("click", () => startGrade(b.dataset.spellingGrade));
  });
  $("spTestStart").addEventListener("click", () => { if (useOwnList()) start(test.list); });
  $("spTestPrintOwn").addEventListener("click", () => { if (useOwnList()) printSheet(); });
  $("spTestCheck").addEventListener("click", check);
  $("spTestInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); check(); }
  });
  $("spTestHear").hidden = !canSpeak();
  $("spTestHear").addEventListener("click", () => { sayWord(); $("spTestInput").focus({ preventScroll: true }); });
  $("spTestPeekBtn").addEventListener("click", () => {
    hidePeek();
    $("spTestPeek").textContent = current();
    test.timer = window.setTimeout(hidePeek, 3000);
    $("spTestInput").focus({ preventScroll: true });
  });
  $("spTestQuit").addEventListener("click", () => {
    if (canSpeak()) window.speechSynthesis.cancel();
    hidePeek();
    show("Setup");
  });
  $("spTestRetry").addEventListener("click", () => start([...test.missed]));
  $("spTestAgain").addEventListener("click", () => start(shuffle(test.list).slice(0, test.link.startsWith("#test=") ? ROUND : MAX_WORDS)));
  $("spTestNew").addEventListener("click", () => show("Setup"));
  $("spTestLink").addEventListener("click", copyTestLink);
  $("spTestPrint").addEventListener("click", printSheet);
  window.addEventListener("afterprint", () => document.body.classList.remove("sp-printing"));
  window.addEventListener("hashchange", openFromLink);
  openFromLink();
}

if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", init);
else init();
