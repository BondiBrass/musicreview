// === CONFIG ===
const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQf5zKjAfPExSt4ME_sz0QvUrAnsWdzG6TG8lu02MCdE1gn73BCY1j4t6UVwE_4qnx5jJNwY7SAxvS9/pub?gid=304074326&single=true&output=csv";

// === DOM ===
const cardsEl = document.getElementById("cards");
const metaEl = document.getElementById("meta");
const searchEl = document.getElementById("search");
const pillsEl = document.getElementById("filterPills");
const refreshBtn = document.getElementById("refreshBtn");
const sourceLink = document.getElementById("sourceLink");
sourceLink.href = CSV_URL;

// === STATE ===
let rows = [];
let activeFilter = "all";
let query = "";

// === UTIL ===
function norm(s){ return (s ?? "").toString().trim(); }

function guessLinkType(url){
  const u = norm(url);
  if(!u || u.toLowerCase() === "nil") return null;
  const lower = u.toLowerCase();
  if (/(youtube\.com|youtu\.be|vimeo\.com)/.test(lower)) return "video";
  if (/(\.pdf)(\?|$)/.test(lower)) return "pdf";
  if (/(\.mp3|\.wav|\.m4a|\.aac|\.flac|\.ogg)(\?|$)/.test(lower)) return "audio";
  // fallback guesses
  if (/soundcloud\.com|spotify\.com/.test(lower)) return "audio";
  return "link";
}

function pillClass(gradeRaw){
  const g = norm(gradeRaw).toLowerCase();
  if (g === "green") return "green";
  if (g === "yellow") return "yellow";
  if (g === "none" || g === "") return "none";
  return "unknown";
}

function safeLink(url){
  const u = norm(url);
  if(!u || u.toLowerCase() === "nil") return null;
  // Basic sanity: must start with http(s)
  if(!/^https?:\/\//i.test(u)) return null;
  return u;
}

// CSV parsing that handles commas inside quotes
function parseCSV(text){
  const out = [];
  const f = [];
  let row = [];
  let cur = "";
  let inQ = false;

  for (let i=0; i<text.length; i++){
    const c = text[i];
    const n = text[i+1];

    if (c === '"' && inQ && n === '"'){ // escaped quote
      cur += '"';
      i++;
      continue;
    }
    if (c === '"'){
      inQ = !inQ;
      continue;
    }
    if (!inQ && c === ","){
      row.push(cur);
      cur = "";
      continue;
    }
    if (!inQ && (c === "\n" || c === "\r")){
      if (c === "\r" && n === "\n"){ i++; }
      row.push(cur);
      cur = "";
      // ignore empty trailing lines
      if (row.some(v => v !== "")) out.push(row);
      row = [];
      continue;
    }
    cur += c;
  }
  // last cell
  row.push(cur);
  if (row.some(v => v !== "")) out.push(row);

  if (!out.length) return [];
  const headers = out[0].map(h => norm(h));
  return out.slice(1).map(r => {
    const obj = {};
    headers.forEach((h, idx) => obj[h] = r[idx] ?? "");
    return obj;
  });
}

function mapRow(r){
  // Support your exact column names from the sheet
  const title = norm(r["Title of a piece you'd like to play"] || r["Title"] || r["title"]);
  const composer = norm(r["Composer (+ Arranger if applicable)"] || r["Composer"] || r["composer"]);
  const target = norm(r["Target Concert"] || r["target_concert"] || r["target"]);
  const grading = norm(r["grading"] || r["Grading"] || r["grade"]);

  const videoOrRec = safeLink(r["Recording or Video Links"] || r["Recording"] || r["Video"] || r["video"]);
  const publisher = safeLink(r["Link to publisher/seller, if applicable"] || r["Publisher"] || r["publisher"]);
  // If you later add an explicit audio link column, we’ll pick it up:
  const audio = safeLink(r["Audio Link"] || r["audio"]);

  // Icon assignment:
  const videoLink = (guessLinkType(videoOrRec) === "video") ? videoOrRec : null;
  const audioLink = audio || ((guessLinkType(videoOrRec) === "audio") ? videoOrRec : null);
  const pdfLink = (guessLinkType(publisher) === "pdf") ? publisher : null;

  return {
    raw: r,
    title: title || "(Untitled)",
    composer: composer || "(Unknown composer)",
    target: target || "(No target concert)",
    grading: grading || "none",
    videoLink,
    pdfLink,
    audioLink,
    otherLinks: {
      recordingOrVideo: videoOrRec,
      publisher: publisher
    }
  };
}

function matchesFilter(item){
  if (activeFilter === "all") return true;
  const c = pillClass(item.grading);
  if (activeFilter === "none") return c === "none";
  return c === activeFilter;
}

function matchesQuery(item){
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    item.title.toLowerCase().includes(q) ||
    item.composer.toLowerCase().includes(q) ||
    item.target.toLowerCase().includes(q)
  );
}

function esc(s){
  return (s ?? "").toString()
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#39;");
}

function linkHTML(url){
  const u = safeLink(url);
  if (!u) return "<span class='muted'>Nil</span>";
  return `<a href="${esc(u)}" target="_blank" rel="noreferrer">${esc(u)}</a>`;
}

function render(){
  const filtered = rows
    .map(mapRow)
    .filter(matchesFilter)
    .filter(matchesQuery);

  metaEl.textContent = `${filtered.length} of ${rows.length} records`;

  cardsEl.innerHTML = "";
  if (!filtered.length){
    cardsEl.innerHTML = `<div class="card"><div class="cardTitle">No matches</div><div class="cardSub">Try a different filter or search.</div></div>`;
    return;
  }

  for (const item of filtered){
    const gradeCls = pillClass(item.grading);
    const gradeLabel = (norm(item.grading) || "none").toUpperCase();

    const card = document.createElement("div");
    card.className = "card";

    const videoDisabled = item.videoLink ? "false" : "true";
    const pdfDisabled = item.pdfLink ? "false" : "true";
    const audioDisabled = item.audioLink ? "false" : "true";

    card.innerHTML = `
      <div class="cardTop">
        <div>
          <div class="cardTitle">${esc(item.title)}</div>
          <div class="cardSub">${esc(item.composer)}</div>
          <div class="cardConcert">${esc(item.target)}</div>
        </div>
        <div class="pill ${gradeCls}">${esc(gradeLabel)}</div>
      </div>

      <div class="cardRow">
        <div class="icons" aria-label="Links">
          <a class="iconBtn" aria-disabled="${videoDisabled}" ${item.videoLink ? `href="${esc(item.videoLink)}" target="_blank" rel="noreferrer"` : ""} title="Video">
            <span>🎥</span>
          </a>
          <a class="iconBtn" aria-disabled="${pdfDisabled}" ${item.pdfLink ? `href="${esc(item.pdfLink)}" target="_blank" rel="noreferrer"` : ""} title="PDF">
            <span>📄</span>
          </a>
          <a class="iconBtn" aria-disabled="${audioDisabled}" ${item.audioLink ? `href="${esc(item.audioLink)}" target="_blank" rel="noreferrer"` : ""} title="Audio">
            <span>🔊</span>
          </a>
        </div>
      </div>

      <details>
        <summary>More info</summary>
        <div class="detailsGrid">
          <div class="kv"><b>Timestamp</b> ${esc(item.raw["Timestamp"] || "")}</div>
          <div class="kv"><b>Name</b> ${esc(item.raw["Name"] || "")}</div>
          <div class="kv"><b>Email</b> ${esc(item.raw["Email Address"] || "")}</div>
          <div class="kv"><b>Instrument & Part</b> ${esc(item.raw["Instrument & Part"] || item.raw["Instrument & Part "] || "")}</div>
          <div class="kv"><b>Consensus</b> ${esc(item.raw["Consensus Y or N"] || "")}</div>
          <div class="kv"><b>Notes</b> ${esc(item.raw["Notes from Listening Party 3/2/26"] || item.raw["Notes"] || "")}</div>
          <div class="kv"><b>Recording/Video link</b> ${linkHTML(item.otherLinks.recordingOrVideo)}</div>
          <div class="kv"><b>Publisher/Seller link</b> ${linkHTML(item.otherLinks.publisher)}</div>
        </div>
      </details>
    `;

    // make active icons look active
    const iconBtns = card.querySelectorAll(".iconBtn");
    iconBtns.forEach(btn => {
      if (btn.getAttribute("aria-disabled") === "false"){
        btn.classList.add("active");
      }
    });

    cardsEl.appendChild(card);
  }
}

// === DATA LOAD ===
async function load(){
  cardsEl.innerHTML = `<div class="card"><div class="cardTitle">Loading…</div><div class="cardSub">Fetching the Google Sheet CSV.</div></div>`;
  try{
    const res = await fetch(CSV_URL, { cache: "no-store" });
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    rows = parseCSV(text);
    render();
  }catch(err){
    cardsEl.innerHTML = `
      <div class="card">
        <div class="cardTitle">Couldn’t load the sheet</div>
        <div class="cardSub">Error: ${esc(err.message || String(err))}</div>
        <div class="cardSub">If this is a CORS issue, make sure the sheet is published to the web and the URL ends with <code>output=csv</code>.</div>
      </div>`;
  }
}

// === EVENTS ===
searchEl.addEventListener("input", () => {
  query = norm(searchEl.value);
  render();
});

pillsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".filterPill");
  if(!btn) return;
  pillsEl.querySelectorAll(".filterPill").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  render();
});

refreshBtn.addEventListener("click", load);

// boot
load();
