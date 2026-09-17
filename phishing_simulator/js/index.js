const TIER_LABEL = { easy: "Easy", medium: "Medium", hard: "Hard" };
const TIER_INTRO = {
  medium: {
    title: "Level up: Medium",
    body: "The obvious typos are gone. These messages look polished — you'll need to check domains and context, not just tone.",
  },
  hard: {
    title: "Level up: Hard",
    body: "These are built to fool a careful person. Some are sophisticated attacks. One or two might be genuinely legitimate messages that just look alarming. Read closely.",
  },
};

// Storage Shim for Leaderboard
if (typeof window !== "undefined" && !window.storage) {
  window.storage = {
    async list(prefix = "") {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) keys.push(k);
      }
      return { keys };
    },
    async get(key) {
      const v = localStorage.getItem(key);
      return v === null ? null : { value: v };
    },
    async set(key, value) {
      localStorage.setItem(key, value);
      return true;
    },
    async remove(key) {
      localStorage.removeItem(key);
      return true;
    },
  };
}

const CHANNELS = ["email", "sms", "website"];
const CHANNEL_LABEL = {
  email: "Gmail Inbox",
  sms: "Text Message",
  website: "Website",
};
const CHANNEL_ICON = { email: "✉", sms: "💬", website: "🌐" };
const ROUNDS_PER_TIER = 2;

let DATA = { email: {}, sms: {}, website: {} };
let order = [];
let idx = 0;
let score = 0;
let correctCount = 0;
let answered = false;
let results = [];
let pendingTransition = null;

async function loadAllData() {
  const tiers = ["easy", "medium", "hard"];
  await Promise.all(
    CHANNELS.map(async (ch) => {
      const [easy, medium, hard] = await Promise.all(
        tiers.map((t) => fetch(`data/${ch}/${t}.json`).then((r) => r.json())),
      );
      DATA[ch] = { easy, medium, hard };
    }),
  );
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildTierRounds(tier) {
  const channels = shuffle(CHANNELS).slice(0, ROUNDS_PER_TIER);
  return channels.map((ch) => shuffle(DATA[ch][tier])[0]);
}

function buildOrder() {
  return [
    ...buildTierRounds("easy"),
    ...buildTierRounds("medium"),
    ...buildTierRounds("hard"),
  ];
}

function renderIntro() {
  document.getElementById("progressTrack").innerHTML = "";
  document.getElementById("levelCaption").innerHTML = "";
  document.getElementById("mainArea").innerHTML = `
    <div class="board">
      <div class="intro" style="grid-column: 1 / -1;">
        <h2>You're on triage duty.</h2>
        <p>Six scenarios, three difficulty levels, two rounds each — pulled fresh from a mix of Gmail inboxes, text messages, and suspicious websites. Decide: phishing or legitimate?</p>
        <div class="tier-key">
          <span><span class="dot easy"></span>Easy · 2 rounds</span>
          <span><span class="dot medium"></span>Medium · 2 rounds</span>
          <span><span class="dot hard"></span>Hard · 2 rounds</span>
        </div>
        <button class="start-btn" id="startBtn">Start shift →</button>
      </div>
    </div>
  `;
  document.getElementById("startBtn").onclick = startGame;
}

function startGame() {
  order = buildOrder();
  idx = 0;
  score = 0;
  correctCount = 0;
  results = [];
  pendingTransition = null;
  buildProgressTrack();
  updateStats();
  renderRound();
}

function buildProgressTrack() {
  const track = document.getElementById("progressTrack");
  track.innerHTML = order
    .map(() => `<div class="progress-seg"><div class="fill"></div></div>`)
    .join("");
}

function updateProgressTrack() {
  const segs = document.querySelectorAll(".progress-seg .fill");
  segs.forEach((seg, i) => {
    seg.style.transform = i < idx ? "scaleX(1)" : "scaleX(0)";
  });
}

function updateStats() {
  document.getElementById("statCorrect").textContent =
    `${correctCount}/${order.length}`;
  document.getElementById("statScore").textContent = score;
  updateProgressTrack();
  const cap = document.getElementById("levelCaption");
  if (idx < order.length) {
    const d = order[idx].difficulty;
    cap.innerHTML = `<span>Round ${idx + 1} of ${order.length}</span><span class="tier ${d}">${TIER_LABEL[d]}</span>`;
  } else {
    cap.innerHTML = `<span>Shift complete</span><span></span>`;
  }
}

function revealSource(e) {
  return e.channel === "website" ? e.url : e.body;
}

function highlightText(text, isPhishing) {
  const cls = isPhishing ? "flagged" : "flaggedsafe";
  return text.replace(/\[\[(.+?)\]\]/g, `<span class="${cls}">$1</span>`);
}

function plainText(text) {
  return text.replace(/\[\[(.+?)\]\]/g, "$1");
}

function queueLabel(e) {
  if (e.channel === "email") return e.from;
  if (e.channel === "sms") return e.contactName;
  return e.brand;
}

function queueSub(e) {
  if (e.channel === "email") return e.subject;
  if (e.channel === "sms") return plainText(e.body);
  return e.pageTitle;
}

function renderListPane() {
  let html = `<div class="list-header">Queue</div>`;
  order.forEach((e, i) => {
    let cls = "list-item";
    let chip = "";
    if (i === idx) cls += " current";
    else cls += " done";
    if (i < idx && results[i]) {
      chip = `<span class="verdict-chip ${results[i].correct ? "correct" : "wrong"}">${results[i].correct ? "✓" : "✕"}</span>`;
    }
    html += `
      <div class="${cls}">
        <div class="li-top"><span>${CHANNEL_ICON[e.channel]} ${queueLabel(e)}</span>${chip}</div>
        <div class="li-sub">${queueSub(e)}</div>
      </div>`;
  });
  return html;
}

function initials(name) {
  return name
    .split(" ")
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function renderGmailMock(e) {
  return `
    <div class="mock-gmail">
      <div class="gmail-topbar"><span class="gmail-logo">✉ Gmail</span></div>
      <div class="gmail-message">
        <div class="gmail-avatar">${(e.from[0] || "?").toUpperCase()}</div>
        <div class="gmail-msgmeta">
          <div class="gmail-from"><strong>${e.from}</strong> <span class="gmail-addr">&lt;${e.addr}&gt;</span></div>
          <div class="gmail-to">to me</div>
        </div>
      </div>
      <div class="gmail-subject">${e.subject}</div>
      <div class="gmail-body" id="channelBody">${plainText(e.body)}</div>
    </div>
  `;
}

function renderWhatsappMock(e) {
  return `
    <div class="mock-whatsapp">
      <div class="wa-header">
        <div class="wa-avatar">${initials(e.contactName)}</div>
        <div class="wa-contact">
          <div class="wa-name">${e.contactName}</div>
          <div class="wa-number">${e.phoneNumber}</div>
        </div>
      </div>
      <div class="wa-chatbg">
        <div class="wa-bubble">
          <div class="wa-bubble-text" id="channelBody">${plainText(e.body)}</div>
          <div class="wa-bubble-time">${e.time}</div>
        </div>
      </div>
    </div>
  `;
}

function renderBrowserMock(e) {
  return `
    <div class="mock-browser">
      <div class="browser-topbar">
        <span class="browser-dot red"></span>
        <span class="browser-dot yellow"></span>
        <span class="browser-dot green"></span>
      </div>
      <div class="browser-addressbar">
        <span class="lock-icon ${e.https ? "secure" : "insecure"}">${e.https ? "🔒" : "⚠"}</span>
        <span class="browser-url" id="channelBody">${plainText(e.url)}</span>
      </div>
      <div class="browser-page">
        <div class="page-brand">${e.brand}</div>
        <div class="page-heading">${e.pageTitle}</div>
        <div class="page-field">
          <label>Username or email</label>
          <input type="text" disabled placeholder="you@example.com">
        </div>
        <div class="page-field">
          <label>Password</label>
          <input type="password" disabled placeholder="••••••••••">
        </div>
        <button class="page-submit" disabled>Sign In</button>
        <div class="page-disclaimer">Preview only — inputs are disabled</div>
      </div>
    </div>
  `;
}

function renderMock(e) {
  if (e.channel === "email") return renderGmailMock(e);
  if (e.channel === "sms") return renderWhatsappMock(e);
  return renderBrowserMock(e);
}

function renderRound() {
  if (idx > 0 && idx < order.length) {
    const prevTier = order[idx - 1].difficulty;
    const curTier = order[idx].difficulty;
    if (
      curTier !== prevTier &&
      TIER_INTRO[curTier] &&
      pendingTransition !== curTier
    ) {
      pendingTransition = curTier;
      renderTransition(curTier);
      return;
    }
  }
  pendingTransition = null;
  answered = false;
  updateStats();

  if (idx >= order.length) {
    renderEnd();
    return;
  }
  const e = order[idx];
  document.getElementById("mainArea").innerHTML = `
    <div class="board">
      <div class="list-pane">${renderListPane()}</div>
      <div class="read-pane">
        <div class="email-meta">
          <div class="diff-tag ${e.difficulty}">${TIER_LABEL[e.difficulty]} · ${e.points} pts</div>
          <div class="channel-label">${CHANNEL_ICON[e.channel]} ${CHANNEL_LABEL[e.channel]}</div>
        </div>
        ${renderMock(e)}
        <div class="verdict-row">
          <button class="vbtn phish" id="btnPhish">🚩 Flag as phishing</button>
          <button class="vbtn legit" id="btnLegit">✓ Mark as legitimate</button>
        </div>
        <div class="result" id="resultBox"></div>
      </div>
    </div>
  `;
  document.getElementById("btnPhish").onclick = () => submitVerdict(true, e);
  document.getElementById("btnLegit").onclick = () => submitVerdict(false, e);
}

function renderTransition(tier) {
  const info = TIER_INTRO[tier];
  document.getElementById("mainArea").innerHTML = `
    <div class="board">
      <div class="level-transition">
        <div class="tier-big ${tier}">Level ${tier === "medium" ? 2 : 3} of 3</div>
        <h2>${info.title}</h2>
        <p>${info.body}</p>
        <button class="start-btn" id="continueBtn">Continue →</button>
      </div>
    </div>
  `;
  document.getElementById("continueBtn").onclick = renderRound;
}

function submitVerdict(userSaysPhish, e) {
  if (answered) return;
  answered = true;
  const correct = userSaysPhish === e.phishing;
  if (correct) {
    score += e.points;
    correctCount++;
  }
  results[idx] = { correct };

  document.getElementById("btnPhish").disabled = true;
  document.getElementById("btnLegit").disabled = true;

  const bodyEl = document.getElementById("channelBody");
  bodyEl.innerHTML = highlightText(revealSource(e), e.phishing);

  const box = document.getElementById("resultBox");
  box.classList.add("show");

  const verdictLabel = e.phishing ? "This was phishing" : "This was legitimate";
  const badgeClass = correct ? "correct" : "wrong";
  const badgeText = correct ? "Correct" : "Missed it";
  const pointsText = correct ? `+${e.points} pts` : `+0 pts`;

  let flagsHtml = "";
  if (e.phishing) {
    flagsHtml = `<div class="flag-list-title">What gave it away</div><ul class="flag-list">${e.flags.map((f) => `<li>${f}</li>`).join("")}</ul>`;
  } else if (e.safeReasons && e.safeReasons.length) {
    flagsHtml = `<div class="flag-list-title">What made this legitimate</div><ul class="flag-list">${e.safeReasons.map((f) => `<li>${f}</li>`).join("")}</ul>`;
  } else {
    flagsHtml = `<p class="flag-list none">Nothing suspicious here — sender, tone, and request all check out.</p>`;
  }

  box.innerHTML = `
    <div class="result-head">
      <span class="badge ${badgeClass}">${badgeText}</span>
      <span>${verdictLabel}</span>
      <span class="points">${pointsText}</span>
    </div>
    ${flagsHtml}
    <button class="next-btn" id="nextBtn">${idx === order.length - 1 ? "See results →" : "Next Round →"}</button>
  `;
  document.getElementById("nextBtn").onclick = () => {
    idx++;
    updateStats();
    renderRound();
  };

  const listPane = document.querySelector(".list-pane");
  if (listPane) listPane.innerHTML = renderListPane();
}

async function renderEnd() {
  updateStats();
  const maxScore = order.reduce((s, e) => s + e.points, 0);
  const pct = Math.round((score / maxScore) * 100);
  let rank = "Back to Training";
  if (pct === 100) rank = "Certified Threat Hunter";
  else if (pct >= 75) rank = "Sharp-Eyed Analyst";
  else if (pct >= 50) rank = "Promising Recruit";

  document.getElementById("mainArea").innerHTML = `
    <div class="board">
      <div class="end-screen" style="grid-column: 1 / -1;">
        <div class="rank">${rank}</div>
        <div class="big">${score} pts</div>
        <p class="sub">${correctCount} of ${order.length} correct — ${score}/${maxScore} points across all three levels.</p>

        <div class="name-row">
          <input type="text" id="nameInput" maxlength="20" placeholder="Your name">
          <button id="submitScoreBtn">Add to leaderboard</button>
        </div>

        <div class="leaderboard">
          <div class="lb-head">Top Analysts</div>
          <div id="lbList">
            <div class="lb-row"><span class="lb-rank">—</span><span>Loading…</span><span></span></div>
          </div>
        </div>

        <div class="hibp-block">
          <p class="hibp-lead">Triage duty doesn't end when the game does.</p>
          <a class="hibp-btn" href="https://haveibeenpwned.com/" target="_blank" rel="noopener noreferrer">
            Check if your email was in a data breach ↗
          </a>
          <p class="hibp-note">Have I Been Pwned is a free, independent lookup service — not run by us.</p>
        </div>

        <div>
          <button class="restart-btn" id="restartBtn">Run it back</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("restartBtn").onclick = startGame;
  document.getElementById("submitScoreBtn").onclick = submitScore;
  loadLeaderboard();
}

async function deleteScore(key, name) {
  const confirmed = window.confirm(
    `Are you sure you want to remove "${name}" from the leaderboard?`,
  );
  if (!confirmed) return;

  try {
    await window.storage.remove(key);
    await loadLeaderboard();
  } catch (err) {
    alert("Could not remove the entry.");
  }
}

async function loadLeaderboard() {
  const lbList = document.getElementById("lbList");
  try {
    const res = await window.storage.list("score:");
    if (!res || !res.keys || res.keys.length === 0) {
      lbList.innerHTML = `<div class="lb-row"><span></span><span>No scores yet — be the first!</span><span></span></div>`;
      return;
    }

    const now = Date.now();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const items = [];

    for (const key of res.keys) {
      try {
        const r = await window.storage.get(key);
        if (r && r.value) {
          const entry = JSON.parse(r.value);
          items.push({ key, entry });
        }
      } catch (e) {}
    }

    const kept = [];
    for (const { key, entry } of items) {
      const ts = Number(entry && entry.ts) || 0;
      if (now - ts > DAY_MS) {
        await appendToArchive(entry);
        try {
          await window.storage.remove(key);
        } catch (e) {}
      } else {
        kept.push({ key, entry });
      }
    }

    if (kept.length === 0) {
      lbList.innerHTML = `<div class="lb-row"><span></span><span>No scores yet — be the first!</span><span></span></div>`;
      return;
    }

    kept.sort(
      (a, b) => b.entry.score - a.entry.score || a.entry.ts - b.entry.ts,
    );
    const top = kept.slice(0, 8);

    lbList.innerHTML = top
      .map(
        (item, i) => `
      <div class="lb-row" style="display: flex; justify-content: space-between; align-items: center;">
        <span><span class="lb-rank">${i + 1}</span>${item.entry.name}</span>
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="lb-score">${item.entry.score} pts</span>
          <button class="lb-del-btn" data-key="${item.key}" data-name="${item.entry.name}" title="Remove entry" style="background: none; border: none; color: #ff5555; cursor: pointer; padding: 2px 6px; font-weight: bold;">✕</button>
        </div>
      </div>
    `,
      )
      .join("");

    // Attach click listeners for deletion
    document.querySelectorAll(".lb-del-btn").forEach((btn) => {
      btn.onclick = () => {
        const key = btn.getAttribute("data-key");
        const name = btn.getAttribute("data-name");
        deleteScore(key, name);
      };
    });
  } catch (err) {
    lbList.innerHTML = `<div class="lb-row"><span></span><span>Leaderboard unavailable</span><span></span></div>`;
  }
}

async function appendToArchive(entry) {
  if (!entry) return;
  try {
    const archKey = "score_archive";
    let r = null;
    try {
      r = await window.storage.get(archKey);
    } catch (e) {}
    let arr = [];
    if (r && r.value) {
      try {
        arr = JSON.parse(r.value);
        if (!Array.isArray(arr)) arr = [];
      } catch (e) {
        arr = [];
      }
    }
    const exists = arr.some(
      (x) =>
        x.ts === entry.ts && x.name === entry.name && x.score === entry.score,
    );
    if (!exists) {
      arr.push(entry);
      await window.storage.set(archKey, JSON.stringify(arr));
    }
  } catch (e) {}
}

async function submitScore() {
  const input = document.getElementById("nameInput");
  let name = (input.value || "YOU").trim().toUpperCase().slice(0, 20);
  if (!name) name = "YOU";
  const btn = document.getElementById("submitScoreBtn");
  btn.disabled = true;
  btn.textContent = "Saving…";
  try {
    const entry = {
      name,
      score,
      correct: correctCount,
      total: order.length,
      ts: Date.now(),
    };
    const key =
      "score:" + entry.ts + "-" + Math.random().toString(36).slice(2, 7);
    await window.storage.set(key, JSON.stringify(entry));
    await appendToArchive(entry);

    btn.textContent = "Saved ✓";
    await loadLeaderboard();
  } catch (err) {
    btn.textContent = "Failed to save";
    btn.disabled = false;
  }
}

async function init() {
  const mainArea = document.getElementById("mainArea");
  mainArea.innerHTML = `
    <div class="board">
      <div class="intro" style="grid-column: 1 / -1;">
        <h2>Loading the queue…</h2>
        <p>Pulling today's scenarios.</p>
      </div>
    </div>
  `;
  try {
    await loadAllData();
    renderIntro();
  } catch (err) {
    mainArea.innerHTML = `
      <div class="board">
        <div class="intro" style="grid-column: 1 / -1;">
          <h2>Couldn't load the data</h2>
          <p>Make sure the data/email, data/sms, and data/website folders (each with easy.json, medium.json, hard.json) are next to index.html, then refresh.</p>
        </div>
      </div>
    `;
  }
}

init();
