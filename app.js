// Interface only: every array operation is in PlaylistManager.cpp
const enc = new TextEncoder(), dec = new TextDecoder();
let w;               // the WebAssembly exports
let highlight = -1;  // row found by the last search

// Music files bundled with the site (in the music/ folder). Lengths are read
// from the files automatically. Replace these with your own songs if you like.
const MUSIC = [
  { file: "music/night-bloom.wav", title: "Night Bloom", artist: "Playlist Lab" },
  { file: "music/neon-steps.wav",  title: "Neon Steps",  artist: "Playlist Lab" },
  { file: "music/slow-orbit.wav",  title: "Slow Orbit",  artist: "Playlist Lab" },
  { file: "music/ember-sky.wav",   title: "Ember Sky",   artist: "Playlist Lab" },
];
const files = [null];  // audio id -> file URL (id 0 means "no file"); C++ stores the id
let pendingFile = null; // file picked in the form, waiting for "Add"

// Playback state
const player = new Audio();
let playing = false, loadedKey = "", silentTime = 0;

const $ = id => document.getElementById(id);
const bytes = () => new Uint8Array(w.memory.buffer);

function say(text, ok = true) {
  const m = $("message");
  m.textContent = text;
  m.className = ok ? "ok" : "err";
}

function putText(ptr, str) {                 // write text into a C++ array
  const b = enc.encode(str.trim()).subarray(0, w.text_len() - 1);
  bytes().set(b, ptr);
  bytes()[ptr + b.length] = 0;
}
function getText(ptr) {                      // read text out of a C++ array
  const m = bytes();
  let e = ptr; while (m[e]) e++;
  return dec.decode(m.subarray(ptr, e));
}
const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function total(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : mmss(s);
}
function getLength(url) {                   // read a music file's length in seconds
  return new Promise((ok, fail) => {
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => ok(Math.max(1, Math.round(a.duration)));
    a.onerror = () => fail(new Error("not audio"));
    a.src = url;
  });
}
function parseLength(str) {                  // "3:45" -> 225 seconds, or 0 if invalid
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(str.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function draw() {
  const n = w.song_count(), cur = w.current_index();
  $("counter").textContent = n ? `(${n} of ${w.max_songs()} slots used, ${total(w.total_seconds())} total)`
                               : `(0 of ${w.max_songs()} slots used)`;
  if (n) {
    $("npTitle").textContent = getText(w.get_title(cur));
    $("npMeta").textContent = `${getText(w.get_artist(cur))} \u2022 ${mmss(w.get_duration(cur))} \u2022 song ${cur + 1} of ${n}`;
  } else {
    $("npTitle").textContent = "Nothing yet";
    $("npMeta").textContent = "Add a song or load the sample playlist.";
  }
  const body = $("tbody");
  body.innerHTML = "";
  if (n === 0) {
    body.innerHTML = `<tr><td class="empty" colspan="5">The playlist is empty.</td></tr>`;
    syncPlayer();
    return;
  }
  for (let i = 0; i < n; i++) {
    const tr = document.createElement("tr");
    tr.className = (i === cur ? "playing " : "") + (i === highlight ? "hit" : "");
    [i + 1, getText(w.get_title(i)), getText(w.get_artist(i)), mmss(w.get_duration(i))].forEach((v, k) => {
      const td = document.createElement("td");
      td.textContent = i === cur && k === 1 ? "\u25B6 " + v : v;
      if (k === 0 || k === 3) td.className = "num";
      tr.appendChild(td);
    });
    const td = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "acts";
    td.appendChild(wrap);
    const act = (label, cls, fn, aria) => {
      const b = document.createElement("button");
      b.className = cls; b.textContent = label; b.setAttribute("aria-label", aria);
      b.onclick = () => { fn(); highlight = -1; draw(); };
      wrap.appendChild(b);
    };
    act("\u25B2", "small", () => w.move_up(i), "Move up");
    act("\u25BC", "small", () => w.move_down(i), "Move down");
    act("Play", "small", () => { w.set_current(i); playing = true; }, "Play this song");
    act("Remove", "danger", () => { w.remove_song(i); say("Song removed."); }, "Remove song");
    tr.appendChild(td);
    body.appendChild(tr);
  }
  syncPlayer();
}

// ---- Playback --------------------------------------------------------------
function songKey() {                         // identifies the song now playing
  if (!w.song_count()) return "";
  const c = w.current_index();
  return `${w.get_audio(c)}|${getText(w.get_title(c))}|${getText(w.get_artist(c))}`;
}
function hasFile() { return player.hasAttribute("src"); }
function syncPlayer() {                      // load the current song when it changes
  const key = songKey();
  if (key !== loadedKey) {
    loadedKey = key; silentTime = 0;
    const id = key ? w.get_audio(w.current_index()) : 0;
    if (id) player.src = files[id];
    else { player.pause(); player.removeAttribute("src"); player.load(); }
    if (!key) playing = false;
  }
  applyPlay();
}
function applyPlay() {
  if (playing && hasFile()) {
    player.play().catch(() => { playing = false; say("This song could not be played.", false); showTime(); });
  } else player.pause();
  showTime();
}
function showTime() {
  const n = w.song_count(), len = n ? w.get_duration(w.current_index()) : 0;
  const t = Math.min(len, hasFile() ? player.currentTime : silentTime);
  $("elapsed").textContent = mmss(Math.floor(t));
  $("length-now").textContent = mmss(len);
  $("bar").style.width = len ? `${(t / len) * 100}%` : "0";
  $("playBtn").innerHTML = playing ? "&#10074;&#10074; Pause" : "&#9654; Play";
  const r = w.is_repeat();
  $("repeatBtn").innerHTML = `&#128257; Repeat: ${r ? "On" : "Off"}`;
  $("repeatBtn").setAttribute("aria-pressed", r ? "true" : "false");
  document.body.classList.toggle("is-playing", playing);
}
function songEnded() {                       // C++ decides: repeat or next
  const before = songKey();
  w.song_finished();
  if (songKey() === before) loadedKey = "";  // same song again: start from 0:00
  highlight = -1;
  draw();
}
setInterval(() => {                          // songs typed in without a file play silently
  if (w && playing && !hasFile() && w.song_count()) {
    silentTime += 0.25;
    if (silentTime >= w.get_duration(w.current_index())) songEnded();
  }
  if (w) showTime();
}, 250);

function addSong(title, artist, seconds, nextUp, url = null) {
  putText(w.title_buffer(), title);
  putText(w.artist_buffer(), artist);
  const id = url ? files.length : 0;
  const r = nextUp ? w.play_next(seconds, id) : w.add_song(seconds, id);
  if (r === 0 && url) files.push(url);
  return r;
}

async function onFile() {                    // automatic length (and title) from the file
  const f = $("file").files[0];
  if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    const seconds = await getLength(url);
    pendingFile = url;
    $("length").value = mmss(seconds);
    const name = f.name.replace(/\.[^.]+$/, "").replace(/_/g, " ");
    const parts = name.split(" - ");
    $("title").value = (parts.length > 1 ? parts.slice(1).join(" - ") : name).slice(0, 30);
    if (parts.length > 1) $("artist").value = parts[0].slice(0, 30);
    say(`Length found automatically: ${mmss(seconds)}. Press "Add to end" or "Play next".`);
  } catch {
    URL.revokeObjectURL(url);
    pendingFile = null; $("file").value = "";
    say("That file could not be read as music.", false);
  }
}

function onAdd(nextUp) {
  const seconds = parseLength($("length").value);
  const r = addSong($("title").value, $("artist").value, seconds, nextUp, pendingFile);
  const msgs = [nextUp ? "Added right after the current song." : "Added to the end of the playlist.",
                "The playlist is full: the array has no free slot.",
                "Enter a song title.",
                "Enter the length like 3:45 (minutes:seconds)."];
  say(msgs[r], r === 0);
  if (r === 0) {
    ["title", "artist", "length", "file"].forEach(id => $(id).value = "");
    pendingFile = null; highlight = -1; $("title").focus();
  }
  draw();
}

function onFind() {
  const q = $("search").value;
  putText(w.title_buffer(), q);
  highlight = w.find_song();
  if (highlight === -1) say("No match.", false);
  else say(`Found "${getText(w.get_title(highlight))}" at No. ${highlight + 1}.`);
  draw();
}

function onShuffle() {
  if (w.song_count() < 2) { say("Add at least 2 songs to shuffle.", false); return; }
  w.set_seed(crypto.getRandomValues(new Uint32Array(1))[0]);
  w.shuffle(); highlight = -1;
  say("Shuffled. The playing song moved to the top.");
  draw();
}

async function onSample() {
  if (w.song_count() > 0) { say("The sample loads into an empty playlist only. Remove songs first.", false); return; }
  say("Loading the music\u2026");
  const lengths = await Promise.all(MUSIC.map(m => getLength(m.file).catch(() => 0)));
  if (w.song_count() > 0) return;            // a song was added while loading
  let added = 0;
  MUSIC.forEach((m, i) => { if (lengths[i] && addSong(m.title, m.artist, lengths[i], false, m.file) === 0) added++; });
  say(added ? `Loaded ${added} songs. Their lengths were read from the music files automatically.`
            : "Could not load the music files.", added > 0);
  draw();
}

async function start() {
  const url = "playlist_manager.wasm";
  try {
    w = (await WebAssembly.instantiateStreaming(fetch(url), {})).instance.exports;
  } catch (e) {                              // server without the wasm MIME type
    const buf = await (await fetch(url)).arrayBuffer();
    w = (await WebAssembly.instantiate(buf, {})).instance.exports;
  }
  $("addBtn").onclick = () => onAdd(false);
  $("nextUpBtn").onclick = () => onAdd(true);
  $("findBtn").onclick = onFind;
  $("shuffleBtn").onclick = onShuffle;
  $("sampleBtn").onclick = onSample;
  $("file").onchange = onFile;
  $("playBtn").onclick = () => {
    if (!w.song_count()) { say("Add a song first.", false); return; }
    playing = !playing; applyPlay();
  };
  $("repeatBtn").onclick = () => { w.toggle_repeat(); showTime(); };
  player.onended = songEnded;
  $("nextBtn").onclick = () => { w.next_song(); highlight = -1; draw(); };
  $("prevBtn").onclick = () => { w.prev_song(); highlight = -1; draw(); };
  $("search").onkeydown = e => { if (e.key === "Enter") onFind(); };
  ["title", "artist", "length"].forEach(id => $(id).onkeydown = e => { if (e.key === "Enter") onAdd(false); });
  draw();
  onSample();                                // start with the bundled music
}
start().catch(err => say("Could not load the C++ module: " + err.message, false));
