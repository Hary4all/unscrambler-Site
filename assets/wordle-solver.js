/* WordFindLab Wordle solver: clue grid, everyday-word answers, best next guess, spoiler-free hints */
(function (root) {
  "use strict";

  var LEN = 5, MAX_GUESSES = 6;

  /* ---------- Engine (no DOM) ---------- */

  // Feedback for a guess against an answer as a number in base 3 (0 gray, 1 yellow, 2 green per tile)
  function feedback(guess, answer) {
    var left = {}, marks = [0, 0, 0, 0, 0], i, code = 0;
    for (i = 0; i < LEN; i++) {
      if (guess[i] === answer[i]) marks[i] = 2;
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (i = 0; i < LEN; i++) {
      if (!marks[i] && left[guess[i]]) { marks[i] = 1; left[guess[i]]--; }
    }
    for (i = 0; i < LEN; i++) code = code * 3 + marks[i];
    return code;
  }

  // Turn clue rows into rules. Handles repeated letters: one green/yellow E plus one gray E means exactly one E.
  function buildRules(rows) {
    var rules = { at: [], not: [{}, {}, {}, {}, {}], min: {}, max: {}, clues: 0, unmarked: 0, conflict: false };
    rows.forEach(function (row) {
      var hits = {}, grays = {};
      for (var i = 0; i < LEN; i++) {
        var ch = row.letters[i], st = row.states[i];
        if (!ch) continue;
        if (st === "green") {
          if (rules.at[i] && rules.at[i] !== ch) rules.conflict = true;
          rules.at[i] = ch; hits[ch] = (hits[ch] || 0) + 1; rules.clues++;
        } else if (st === "yellow") {
          rules.not[i][ch] = true; hits[ch] = (hits[ch] || 0) + 1; rules.clues++;
        } else if (st === "gray") {
          rules.not[i][ch] = true; grays[ch] = true; rules.clues++;
        } else rules.unmarked++;
      }
      Object.keys(hits).forEach(function (c) { rules.min[c] = Math.max(rules.min[c] || 0, hits[c]); });
      Object.keys(grays).forEach(function (c) {
        var n = hits[c] || 0;
        rules.max[c] = rules.max[c] === undefined ? n : Math.min(rules.max[c], n);
      });
    });
    return rules;
  }

  function fits(word, rules) {
    var i, c, count = {};
    for (i = 0; i < LEN; i++) {
      c = word[i];
      if (rules.at[i] && rules.at[i] !== c) return false;
      if (rules.not[i][c]) return false;
      count[c] = (count[c] || 0) + 1;
    }
    for (c in rules.min) if ((count[c] || 0) < rules.min[c]) return false;
    for (c in rules.max) if ((count[c] || 0) > rules.max[c]) return false;
    return true;
  }

  // Average number of answers still possible after playing this guess
  function averageLeft(guess, answers) {
    var buckets = {}, total = 0, k;
    for (var i = 0; i < answers.length; i++) {
      k = feedback(guess, answers[i]);
      buckets[k] = (buckets[k] || 0) + 1;
    }
    for (k in buckets) total += buckets[k] * buckets[k];
    return total / answers.length;
  }

  // Rank guesses by how few answers they leave; prefer a possible answer on ties
  function bestGuesses(answers, pool, limit) {
    var possible = {}, seen = {};
    answers.forEach(function (w) { possible[w] = true; });
    return answers.concat(pool).filter(function (w) {
      if (seen[w]) return false;
      seen[w] = true; return true;
    }).map(function (w) {
      return { word: w, left: averageLeft(w, answers), possible: !!possible[w] };
    }).sort(function (a, b) {
      return (a.left - b.left) || (b.possible - a.possible);
    }).slice(0, limit);
  }

  function split5(text) { return text.toUpperCase().match(/.{5}/g) || []; }

  var engine = { feedback: feedback, buildRules: buildRules, fits: fits, averageLeft: averageLeft, bestGuesses: bestGuesses, split5: split5 };
  if (typeof module !== "undefined" && module.exports) { module.exports = engine; return; }

  /* ---------- Page ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var STATES = ["green", "yellow", "gray"];
  var rows = [], listPromise = null, lastAnswers = [], revealed = true;

  function makeRow() { return { letters: ["", "", "", "", ""], states: ["empty", "empty", "empty", "empty", "empty"] }; }

  function cell(r, c) { return document.querySelector('[data-row="' + r + '"][data-col="' + c + '"]'); }

  function paint(r, c) {
    var input = cell(r, c), state = rows[r].states[c];
    input.className = "clue-input " + state;
    input.setAttribute("aria-label", "Guess " + (r + 1) + ", letter " + (c + 1) + (state === "empty" ? "" : ", " + state));
    input.parentNode.querySelectorAll(".state-dot").forEach(function (dot) {
      var on = dot.dataset.state === state;
      dot.classList.toggle("active-dot", on);
      dot.setAttribute("aria-pressed", String(on));
    });
  }

  function buildGrid() {
    var grid = $("clueGrid");
    grid.innerHTML = "";
    rows.forEach(function (row, r) {
      var rowEl = document.createElement("div");
      rowEl.className = "clue-row";
      var label = document.createElement("div");
      label.className = "clue-row-label";
      label.textContent = "Guess " + (r + 1);
      rowEl.appendChild(label);
      var cells = document.createElement("div");
      cells.className = "clue-cells";
      row.letters.forEach(function (letter, c) {
        var wrap = document.createElement("div");
        wrap.className = "clue-cell-wrap";
        var input = document.createElement("input");
        input.type = "text";
        input.value = letter;
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("autocapitalize", "characters");
        input.dataset.row = r;
        input.dataset.col = c;
        input.addEventListener("focus", function () { input.select(); });
        input.addEventListener("input", function () { typeLetters(r, c, input.value); });
        input.addEventListener("keydown", function (e) {
          if (e.key === "Enter") solve();
          else if (e.key === "Backspace" && !row.letters[c] && c > 0) {
            e.preventDefault();
            row.letters[c - 1] = "";
            cell(r, c - 1).value = "";
            cell(r, c - 1).focus();
          } else if (e.key === "ArrowLeft" && c > 0) { e.preventDefault(); cell(r, c - 1).focus(); }
          else if (e.key === "ArrowRight" && c < LEN - 1) { e.preventDefault(); cell(r, c + 1).focus(); }
        });
        wrap.appendChild(input);
        var bar = document.createElement("div");
        bar.className = "state-bar";
        STATES.forEach(function (state) {
          var dot = document.createElement("button");
          dot.type = "button";
          dot.className = "state-dot " + state + "-dot";
          dot.dataset.state = state;
          dot.title = state;
          dot.setAttribute("aria-label", "Mark letter " + (c + 1) + " of guess " + (r + 1) + " " + state);
          dot.addEventListener("click", function () {
            row.states[c] = row.states[c] === state ? "empty" : state;
            paint(r, c);
          });
          bar.appendChild(dot);
        });
        wrap.appendChild(bar);
        cells.appendChild(wrap);
      });
      rowEl.appendChild(cells);
      grid.appendChild(rowEl);
      for (var i = 0; i < LEN; i++) paint(r, i);
    });
    $("addGuessBtn").style.display = rows.length >= MAX_GUESSES ? "none" : "";
  }

  // Typing one letter moves on; pasting or typing a whole word fills the row
  function typeLetters(r, c, value) {
    var letters = value.toUpperCase().replace(/[^A-Z]/g, "");
    if (!letters) { rows[r].letters[c] = ""; cell(r, c).value = ""; return; }
    for (var i = 0; i < letters.length && c + i < LEN; i++) {
      rows[r].letters[c + i] = letters[i];
      cell(r, c + i).value = letters[i];
    }
    var next = Math.min(c + letters.length, LEN - 1);
    if (next !== c) cell(r, next).focus();
  }

  function loadWords() {
    if (!listPromise) {
      listPromise = fetch("/data/wordle-words.json?v=20261215").then(function (res) {
        if (!res.ok) throw new Error("word list " + res.status);
        return res.json();
      }).then(function (d) {
        return { words: split5(d.words), plurals: split5(d.plurals) };
      }).catch(function (err) { listPromise = null; throw err; });
    }
    return listPromise;
  }

  function status(text, kind) {
    var el = $("status");
    el.textContent = text;
    el.className = "status" + (kind ? " " + kind : "");
  }

  function addWords(box, words) {
    words.forEach(function (w) {
      var el = document.createElement("span");
      el.className = "result-word";
      el.title = "Click for definition";
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("data-dictionary-word", w);
      el.textContent = w;
      box.appendChild(el);
    });
  }

  function listOf(letters) {
    return letters.length < 2 ? letters.join("") : letters.slice(0, -1).join(", ") + " and " + letters[letters.length - 1];
  }

  // Hints built from the remaining answers, never naming a word
  function hintLines(answers, rules) {
    var n = answers.length, count = {}, lines = [], doubles = 0, ends = {};
    answers.forEach(function (w) {
      var set = {};
      for (var i = 0; i < LEN; i++) set[w[i]] = true;
      var letters = Object.keys(set);
      if (letters.length < LEN) doubles++;
      letters.forEach(function (c) { count[c] = (count[c] || 0) + 1; });
      ends[w[4]] = (ends[w[4]] || 0) + 1;
    });
    var fresh = Object.keys(count).filter(function (c) { return !rules.min[c]; })
      .sort(function (a, b) { return count[b] - count[a] || (a < b ? -1 : 1); }).slice(0, 4);
    if (fresh.length) lines.push("New letters to try: " + listOf(fresh) + ".");
    if (!rules.at[4]) {
      var end = Object.keys(ends).sort(function (a, b) { return ends[b] - ends[a]; })[0];
      lines.push("Most likely last letter: " + end + " (" + Math.round(100 * ends[end] / n) + "% of what is left).");
    }
    lines.push(doubles === 0 ? "No remaining answer repeats a letter."
      : doubles === n ? "The answer repeats a letter."
      : Math.round(100 * doubles / n) + "% of the remaining answers repeat a letter.");
    return lines;
  }

  function render(answers, rules, pool) {
    lastAnswers = answers;
    var n = answers.length, box = $("results"), help = $("wordleHelp"), limit = 240;
    $("resultsCard").hidden = false;
    $("resultsMeta").textContent = n.toLocaleString("en-US") + " possible answer" + (n === 1 ? "" : "s");
    box.innerHTML = "";
    help.innerHTML = "";
    $("guessCount").textContent = "";
    $("showAnswers").hidden = true;
    if (!n) {
      box.innerHTML = '<div class="empty">No matching words. Check each color, or untick "Meaningful words only" to include rare words.</div>';
      return;
    }
    if (n > 2) {
      var ul = document.createElement("ul");
      hintLines(answers, rules).forEach(function (t) {
        var li = document.createElement("li"); li.textContent = t; ul.appendChild(li);
      });
      help.appendChild(ul);
    }
    if (revealed && n > 2) {
      var sample = n > 400 ? answers.slice(0, 400) : answers;
      var testers = n <= 80 ? pool : [];
      var best = bestGuesses(sample, testers, 5);
      var h = document.createElement("h3");
      h.textContent = "Best next guesses";
      var p = document.createElement("p");
      p.textContent = "Ranked by how few answers each guess leaves on average." + (n <= 80 ? " A dashed border marks a word that cannot be the answer but splits the list best (not allowed in hard mode)." : "");
      var list = document.createElement("div");
      list.className = "words-flat";
      addWords(list, best.map(function (b) { return b.word; }));
      best.forEach(function (b, i) {
        if (!b.possible) list.children[i].classList.add("is-tester");
        var s = document.createElement("span");
        s.className = "freq";
        var avg = b.left * n / sample.length;
        s.textContent = "leaves ~" + (avg < 10 ? avg.toFixed(1) : Math.round(avg));
        list.children[i].appendChild(s);
      });
      help.appendChild(h); help.appendChild(p); help.appendChild(list);
    }
    if (revealed) {
      if (n > 2) {
        var h2 = document.createElement("h3");
        h2.textContent = "All possible answers, most common words first";
        help.appendChild(h2);
      }
      addWords(box, answers.slice(0, limit));
      if (n > limit) {
        var more = document.createElement("button");
        more.type = "button"; more.className = "btn ghost";
        more.textContent = "Show all " + n.toLocaleString("en-US");
        more.addEventListener("click", function () { more.remove(); addWords(box, answers.slice(limit)); });
        box.appendChild(more);
      }
    } else {
      $("showAnswers").hidden = false;
      if (n <= 2) $("guessCount").textContent = "Very few answers fit your clues. You are nearly there!";
    }
  }

  var lastRules = null, lastPool = [];

  function solve(hintOnly) {
    var rules = buildRules(rows);
    if (rules.conflict) { status("Two guesses show different green letters in the same spot. Check your colors.", "warn"); return; }
    if (!rules.clues) {
      status(rules.unmarked ? "Now mark each letter green, yellow or gray with the dots under it." : "Enter at least one guess above.", "warn");
      return;
    }
    revealed = hintOnly !== true;
    status("Checking words...");
    var rare = !$("meaningful-toggle").checked;
    return loadWords().then(function (d) {
      var pool = d.words.concat(d.plurals);
      if (!rare) return [pool, d.words];
      return WFL.loadDictionary("all").then(function (ok) {
        var seen = {};
        pool.forEach(function (w) { seen[w] = true; });
        if (ok) DICT_SET.forEach(function (w) { if (w.length === LEN && !seen[w]) pool.push(w); });
        return [pool, d.words];
      });
    }).then(function (p) {
      lastRules = rules; lastPool = p[1];
      render(p[0].filter(function (w) { return fits(w, rules); }), rules, lastPool);
      status(rules.unmarked ? "Letters without a color were ignored." : "", rules.unmarked ? "warn" : "");
    }).catch(function () {
      status("Couldn't load the word list. Check your connection and try again.", "warn");
    });
  }

  /* Links: #clues=CRANE-xygxx_SLOTH-xxyxx  (x gray, y yellow, g green, . unmarked) */
  var CODE = { gray: "x", yellow: "y", green: "g", empty: "." }, DECODE = { x: "gray", y: "yellow", g: "green", ".": "empty" };

  function toHash() {
    return "#clues=" + rows.filter(function (r) { return r.letters.join(""); }).map(function (r) {
      return r.letters.map(function (c) { return c || "."; }).join("") + "-" + r.states.map(function (s) { return CODE[s]; }).join("");
    }).join("_");
  }

  function fromHash() {
    var m = /^#clues=([A-Za-z.\-_]+)$/.exec(location.hash);
    if (!m) return false;
    var out = [];
    m[1].split("_").slice(0, MAX_GUESSES).forEach(function (part) {
      var p = /^([A-Za-z.]{5})-([xyg.]{5})$/.exec(part);
      if (p) out.push({
        letters: p[1].toUpperCase().split("").map(function (c) { return c === "." ? "" : c; }),
        states: p[2].split("").map(function (c) { return DECODE[c]; })
      });
    });
    if (!out.length) return false;
    rows = out; buildGrid(); return true;
  }

  function reset() {
    rows = [makeRow()];
    buildGrid();
    $("resultsCard").hidden = true;
    $("guessCount").textContent = "";
    status("");
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }

  $("addGuessBtn").addEventListener("click", function () {
    if (rows.length >= MAX_GUESSES) return;
    rows.push(makeRow()); buildGrid(); cell(rows.length - 1, 0).focus();
  });
  $("go").addEventListener("click", function () { solve(false); });
  $("hintOnly").addEventListener("click", function () { solve(true); });
  $("showAnswers").addEventListener("click", function () { revealed = true; render(lastAnswers, lastRules, lastPool); });
  $("clear").addEventListener("click", reset);
  $("copyClues").addEventListener("click", function () {
    if (!buildRules(rows).clues) { status("Enter and color a guess first.", "warn"); return; }
    var url = location.origin + location.pathname + toHash();
    history.replaceState(null, "", url);
    var done = function () { status("Link copied. It opens with these clues filled in.", "good"); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { status("Copy the link from the address bar.", "good"); });
    else status("Copy the link from the address bar.", "good");
  });
  window.addEventListener("hashchange", function () { if (fromHash()) solve(true); });

  rows = [makeRow()];
  buildGrid();
  if (fromHash()) solve(true);
})(this);
