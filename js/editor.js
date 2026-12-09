/* Genre Map 편집 화면
 * 저장하면 GitHub API로 data/*.json 을 저장소에 직접 커밋합니다.
 * 저장 권한 = 이 저장소에 쓰기 권한이 있는 GitHub 토큰 (본인 브라우저에만 보관).
 */

const REPO = "haeunwookye/genre-map";
const BRANCH = "main";
const API = `https://api.github.com/repos/${REPO}`;
const TOKEN_KEY = "genre-map-token";

const SPOTIFY_ICON = `<img class="site-ico" src="https://www.google.com/s2/favicons?domain=open.spotify.com&sz=64" alt="" onerror="this.remove()">`;

const ed = {
  loaded: false,
  genres: null,   // 장르 트리 (편집용 사본)
  artists: null,  // 아티스트 배열 (편집용 사본)
  user: null,
};

/* ---------- 토큰 보관 ---------- */
function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } }
function setToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} }

/* ---------- GitHub API ---------- */
async function gh(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${getToken()}`,
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
}
const b64encode = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64decode = (b64) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));

async function readRepoJson(path) {
  const f = await gh(`/contents/${path}?ref=${BRANCH}`);
  return JSON.parse(b64decode(f.content));
}
async function writeRepoJson(path, data, message) {
  let sha;
  try { sha = (await gh(`/contents/${path}?ref=${BRANCH}`)).sha; } catch (e) { if (e.status !== 404) throw e; }
  const content = b64encode(JSON.stringify(data, null, 2) + "\n");
  await gh(`/contents/${path}`, {
    method: "PUT",
    body: JSON.stringify({ message, content, sha, branch: BRANCH }),
  });
}

async function verifyToken() {
  const repo = await gh("");
  if (!repo.permissions?.push) throw new Error("이 토큰에는 저장소 쓰기 권한이 없어요.");
  return repo.owner?.login;
}
async function loadEditorData() {
  const [genres, artists] = await Promise.all([readRepoJson("data/genres.json"), readRepoJson("data/artists.json")]);
  ed.genres = genres;
  ed.artists = artists;
  ed.loaded = true;
  setData(structuredClone(genres), structuredClone(artists));
}

/* ---------- 공통 ---------- */
function toast(msg, kind = "ok") {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = `toast ${kind}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), kind === "err" ? 7000 : 4000);
}
const slugify = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function flatGenres() {
  const out = [];
  (function walk(g, depth, parent) {
    out.push({ g, depth, parent });
    (g.children || []).forEach((c) => walk(c, depth + 1, g));
  })(ed.genres, 0, null);
  return out;
}
const findGenre = (id) => flatGenres().find((x) => x.g.id === id);

let COUNTRY_LIST;
function countryList() {
  if (COUNTRY_LIST) return COUNTRY_LIST;
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const out = [];
  for (const a of A) for (const b of A) {
    const code = a + b;
    const name = countryName(code);
    if (name && name !== code && !/알 수 없는|Unknown/.test(name)) out.push({ code, name });
  }
  COUNTRY_LIST = out.sort((x, y) => x.name.localeCompare(y.name, "ko"));
  return COUNTRY_LIST;
}
function parseCountry(v) {
  v = v.trim();
  const m = v.match(/\(([A-Za-z]{2})\)\s*$/);
  if (m) return m[1].toUpperCase();
  if (/^[A-Za-z]{2}$/.test(v)) return normCountry(v);
  return countryList().find((c) => c.name === v)?.code || "";
}

/* ---------- Spotify 링크로 사진 가져오기 ----------
 * Spotify 공개 oEmbed(https://open.spotify.com/oembed)로 앨범/아티스트의 공식 이미지와 이름을 받아옵니다.
 * 발매 연도는 여기서 안 나와서 MusicBrainz에서 따로 찾아요.
 */
function spotifyUrl(raw, kind) {
  const v = String(raw || "").trim();
  let m = v.match(/^spotify:(album|artist):([A-Za-z0-9]+)$/);
  if (!m) m = v.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(album|artist)\/([A-Za-z0-9]+)/i);
  if (!m || (kind && m[1].toLowerCase() !== kind)) return "";
  return `https://open.spotify.com/${m[1].toLowerCase()}/${m[2]}`;
}
async function spotifyInfo(url) {
  const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
  if (!r.ok) throw new Error(`Spotify 응답 ${r.status}`);
  const j = await r.json();
  if (!j.thumbnail_url) throw new Error("이미지가 없어요");
  return { title: j.title || "", image: j.thumbnail_url };
}

/* 리마스터·디럭스판 표기 떼기: "Low (2017 Remaster)" → "Low" */
function cleanAlbumTitle(t) {
  return String(t || "")
    .replace(/\s*[([][^)\]]*(remaster|edition|deluxe|version|anniversary|expanded|mono|stereo|bonus)[^)\]]*[)\]]\s*$/i, "")
    .replace(/\s+-\s+.*(remaster|edition|deluxe|version).*$/i, "")
    .trim();
}

/* ---------- MusicBrainz로 발매 연도 찾기 ----------
 * 공개 음악 데이터베이스(musicbrainz.org). 초당 1회 정도로만 요청해야 해서 간격을 둡니다.
 */
let mbLast = 0;
async function mbYear(artist, title) {
  if (!artist || !title) return null;
  const quote = (v) => `"${String(v).replace(/[\\"]/g, "\\$&")}"`;
  const q = `releasegroup:${quote(title)} AND artist:${quote(artist)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = mbLast + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    mbLast = Date.now();
    const r = await fetch(`https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=10&query=${encodeURIComponent(q)}`);
    if (r.status === 503) { await new Promise((res) => setTimeout(res, 1500)); continue; }
    if (!r.ok) return null;
    const groups = (await r.json())["release-groups"] || [];
    // 정규 앨범(컴필레이션·라이브 제외)을 먼저, 그중 가장 이른 발매일
    const ok = groups.filter((g) => g.score >= 90 && g["first-release-date"]);
    const studio = ok.filter((g) => g["primary-type"] === "Album" && !(g["secondary-types"] || []).length);
    const pool = studio.length ? studio : ok;
    const pick = pool.sort((x, y) => x["first-release-date"].localeCompare(y["first-release-date"]))[0];
    const y = pick ? parseInt(pick["first-release-date"], 10) : NaN;
    return Number.isFinite(y) ? y : null;
  }
  return null;
}

/* ---------- 진입 ---------- */
async function renderEditor(tab = "artists", id = "") {
  setNav("edit");
  if (!getToken()) return renderTokenSetup();

  if (!ed.loaded) {
    app.innerHTML = `<p class="loading">저장소에서 최신 데이터를 불러오는 중…</p>`;
    try {
      ed.user = await verifyToken();
      await loadEditorData();
    } catch (e) {
      if (e.status === 401 || e.status === 403 || e.status === 404 || /권한/.test(e.message)) {
        setToken("");
        toast(`토큰을 확인해 주세요: ${e.message}`, "err");
        return renderTokenSetup();
      }
      app.innerHTML = `<p class="empty">불러오지 못했어요: ${esc(e.message)}</p>`;
      return;
    }
  }

  app.innerHTML = `
    <div class="ed-head">
      <h1>편집</h1>
      <div class="ed-status">
        <span class="dot"></span>${esc(ed.user || "")} 으로 연결됨
        <button class="btn" id="ed-reload">새로 불러오기</button>
        <button class="btn" id="ed-logout">이 브라우저에서 토큰 지우기</button>
      </div>
    </div>
    <div class="ed-tabs">
      <a href="#/edit/artists" class="${tab !== "genres" ? "on" : ""}">아티스트 <span>${ed.artists.length}</span></a>
      <a href="#/edit/genres" class="${tab === "genres" ? "on" : ""}">장르 <span>${flatGenres().length}</span></a>
    </div>
    <div class="ed-body" id="ed-body"></div>`;

  document.getElementById("ed-logout").onclick = () => {
    setToken(""); ed.loaded = false; toast("이 브라우저에서 토큰을 지웠어요."); renderTokenSetup();
  };
  document.getElementById("ed-reload").onclick = async () => {
    ed.loaded = false; renderEditor(tab, id);
  };

  if (tab === "genres") renderGenreEditor(id);
  else renderArtistEditor(id);
}

/* ---------- 토큰 설정 ---------- */
function renderTokenSetup() {
  app.innerHTML = `
    <h1>편집</h1>
    <section class="ed-panel narrow">
      <h2 style="margin-top:0">편집 권한 연결</h2>
      <p>저장소 <b>${REPO}</b> 에 쓰기 권한이 있는 GitHub 토큰을 한 번 넣어 두면, 이 브라우저에서 바로 저장할 수 있어요.
      토큰은 <b>이 브라우저 안에만</b> 저장되고, 사이트나 저장소에는 올라가지 않아요.</p>
      <ol class="steps">
        <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub 토큰 만들기 페이지 ↗</a>를 열어요.</li>
        <li><b>Token name</b>은 아무거나(예: genre-map 편집), <b>Expiration</b>은 원하는 기간으로 정해요.</li>
        <li><b>Repository access</b> → <b>Only select repositories</b> → <code>genre-map</code> 하나만 골라요.</li>
        <li><b>Permissions</b>에서 <b>+ Add permissions</b> → <b>Contents</b> 체크 → 접근 수준을 <b>Read and write</b>로 바꿔요. (Metadata: Read-only는 자동으로 붙으니 그대로 두세요)</li>
        <li><b>Generate token</b>을 누르고, 나온 토큰(<code>github_pat_…</code>)을 복사해서 아래에 붙여 넣어요.</li>
      </ol>
      <div class="field-row">
        <input type="password" id="tok" placeholder="github_pat_…" autocomplete="off">
        <button class="btn primary" id="tok-save">연결</button>
      </div>
      <p class="hint">공용 컴퓨터에서는 쓰지 말고, 다 쓰면 편집 화면의 "토큰 지우기"를 눌러 주세요.</p>
    </section>`;
  const go = async () => {
    const v = document.getElementById("tok").value.trim();
    if (!v) return;
    setToken(v);
    ed.loaded = false;
    renderEditor();
  };
  document.getElementById("tok-save").onclick = go;
  document.getElementById("tok").onkeydown = (e) => { if (e.key === "Enter") go(); };
}

/* ---------- 아티스트 편집 ---------- */
function renderArtistEditor(id) {
  const body = document.getElementById("ed-body");
  body.innerHTML = `
    <aside class="ed-list">
      <a class="btn primary" href="#/edit/artists/new" style="width:100%;justify-content:center">+ 새 아티스트</a>
      <input type="search" id="ed-q" placeholder="이름 검색">
      <div id="ed-items"></div>
    </aside>
    <section class="ed-panel" id="ed-form"></section>`;

  const drawList = () => {
    const q = document.getElementById("ed-q").value.trim().toLowerCase();
    const items = ed.artists
      .filter((a) => !q || a.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    document.getElementById("ed-items").innerHTML = items.map((a) => `
      <a class="ed-item ${a.id === id ? "on" : ""}" href="#/edit/artists/${encodeURIComponent(a.id)}">
        ${avatar(a, "avatar xs")}<span>${esc(a.name)}</span>
      </a>`).join("") || `<p class="hint">아티스트가 없어요.</p>`;
  };
  document.getElementById("ed-q").oninput = drawList;
  drawList();

  const isNew = id === "new";
  const a = isNew ? null : ed.artists.find((x) => x.id === id);
  if (!isNew && !a) {
    document.getElementById("ed-form").innerHTML = `<p class="hint">왼쪽에서 아티스트를 고르거나 새로 추가하세요.</p>`;
    return;
  }
  artistForm(a);
}

function artistForm(a) {
  const isNew = !a;
  const d = a ? structuredClone(a) : { id: "", name: "", genres: [], country: "", debut: "", image: "", summary: "", links: {} };
  d.links = d.links || {};
  d.members = (d.members || []).map((m) => ({ ...m }));
  d.albums = (d.albums || []).map((x) => ({ ...x }));
  const form = document.getElementById("ed-form");
  const genreOptions = flatGenres()
    .map(({ g, depth }) => `<option value="${esc(g.id)}">${"　".repeat(depth)}${esc(g.name)}</option>`).join("");

  form.innerHTML = `
    <h2 style="margin-top:0">${isNew ? "새 아티스트" : esc(d.name)}</h2>
    <div class="ed-grid">
      <div class="ed-photo">
        <div id="f-preview"></div>
        <label class="f">사진 주소 (URL)<input id="f-image" value="${esc(d.image || "")}" placeholder="https://…jpg"></label>
      </div>
      <div class="ed-fields">
        <label class="f">이름 *<input id="f-name" value="${esc(d.name)}"></label>
        <label class="f">ID (주소에 쓰임, 영문 소문자와 -) ${isNew ? "" : "<small>— 바꿀 수 없어요</small>"}
          <input id="f-id" value="${esc(d.id)}" ${isNew ? "" : "disabled"}></label>
        <div class="f-2">
          <label class="f">나라
            <input id="f-country" list="dl-country" value="${d.country ? esc(`${countryName(d.country)} (${d.country})`) : ""}" placeholder="이름이나 코드 입력">
          </label>
          <label class="f">데뷔 연도<input id="f-debut" type="number" min="1900" max="2100" value="${esc(d.debut ?? "")}"></label>
        </div>
        <div class="f">장르 * <small>— 첫 번째가 대표 장르. ★를 누르면 대표로 바뀌어요</small>
          <div class="chips" id="f-genres" style="margin:6px 0"></div>
          <div class="field-row">
            <select id="f-genre-add"><option value="">장르 선택…</option>${genreOptions}</select>
          </div>
        </div>
      </div>
    </div>
    <label class="f">간략 소개<textarea id="f-summary" rows="4">${esc(d.summary || "")}</textarea></label>

    <h3>멤버</h3>
    <div id="f-members" class="rows"></div>
    <button class="btn" id="f-member-add" type="button">+ 멤버 추가</button>

    <h3>앨범 <small>— 위에서부터 보이는 순서예요. ↑로 순서를 바꿀 수 있어요</small></h3>
    <div id="f-albums" class="album-rows"></div>
    <div class="row" style="flex-wrap:wrap">
      <button class="btn" id="f-album-add" type="button">+ 앨범 추가</button>
      <button class="btn sp-btn" id="f-album-sp" type="button">${SPOTIFY_ICON} Spotify 링크로 앨범 추가</button>
      <button class="btn" id="f-year-fill" type="button" title="MusicBrainz에서 앨범 이름으로 첫 발매 연도를 찾아요">빈 발매 연도 채우기</button>
      <span class="hint" id="f-year-status"></span>
    </div>
    <div id="f-sp-box" class="sp-box" hidden>
      <p class="hint">Spotify 앨범 링크를 한 줄에 하나씩 붙여 넣으세요. 이미 같은 이름의 앨범이 있으면 사진만 채우고, 없으면 새로 추가해요. 발매 연도가 비어 있으면 MusicBrainz에서 찾아 채워요.</p>
      <textarea id="f-sp-links" rows="5" placeholder="https://open.spotify.com/album/…"></textarea>
      <div class="row"><button class="btn primary" id="f-sp-go" type="button">가져오기</button><span class="hint" id="f-sp-status"></span></div>
    </div>
    <h3>링크 <small>— 비워 두면 각 사이트 검색 결과로 연결돼요</small></h3>
    <div class="f-2">
      ${LINK_SITES.map((s) => `<label class="f">${s.label}<input data-link="${s.key}" value="${esc(d.links[s.key] || "")}" placeholder="https://…"></label>`).join("")}
    </div>
    <div class="ed-actions">
      <button class="btn primary" id="f-save">${isNew ? "추가하고 저장" : "저장"}</button>
      ${isNew ? "" : `<a class="btn" href="#/artist/${encodeURIComponent(d.id)}" target="_blank">사이트에서 보기 ↗</a>`}
      ${isNew ? "" : `<button class="btn danger" id="f-del">삭제</button>`}
    </div>
    <datalist id="dl-country">${countryList().map((c) => `<option value="${esc(`${c.name} (${c.code})`)}">`).join("")}</datalist>`;

  const $ = (s) => document.getElementById(s);

  const drawPreview = () => {
    $("f-preview").innerHTML = avatar({ name: $("f-name").value || "?", image: $("f-image").value.trim() }, "avatar");
  };
  const drawGenres = () => {
    $("f-genres").innerHTML = d.genres.map((g, i) => `
      <span class="chip ed-chip">
        <button data-star="${i}" class="${i === 0 ? "on" : ""}" title="대표 장르로">${i === 0 ? "★" : "☆"}</button>
        ${esc(findGenre(g)?.g.name || g)}
        <button data-rm="${i}" title="빼기">×</button>
      </span>`).join("") || `<span class="hint">장르를 하나 이상 골라 주세요.</span>`;
  };
  /* 멤버 */
  const drawMembers = () => {
    $("f-members").innerHTML = d.members.map((m, i) => `
      <div class="row">
        <input data-m="${i}" data-k="name" value="${esc(m.name || "")}" placeholder="이름 (예: Tyler Joseph)">
        <input data-m="${i}" data-k="role" value="${esc(m.role || "")}" placeholder="역할 (예: 보컬, 피아노)">
        <button class="btn icon" data-m-up="${i}" type="button" title="위로" ${i ? "" : "disabled"}>↑</button>
        <button class="btn icon" data-m-rm="${i}" type="button" title="빼기">×</button>
      </div>`).join("") || `<p class="hint">등록된 멤버가 없어요.</p>`;
  };
  $("f-members").oninput = (e) => { const t = e.target; if (t.dataset.m) d.members[+t.dataset.m][t.dataset.k] = t.value; };
  $("f-members").onclick = (e) => {
    const up = e.target.closest("[data-m-up]"), rm = e.target.closest("[data-m-rm]");
    if (up) { const i = +up.dataset.mUp; [d.members[i - 1], d.members[i]] = [d.members[i], d.members[i - 1]]; drawMembers(); }
    if (rm) { d.members.splice(+rm.dataset.mRm, 1); drawMembers(); }
  };
  $("f-member-add").onclick = () => { d.members.push({ name: "", role: "" }); drawMembers(); $("f-members").querySelector(".row:last-child input")?.focus(); };

  /* 앨범 */
  const cover = (url) => url
    ? `<img class="cover" src="${esc(url)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'cover empty',textContent:'사진 오류'}))">`
    : `<div class="cover empty">표지 없음</div>`;
  const drawAlbums = () => {
    $("f-albums").innerHTML = d.albums.map((al, i) => `
      <div class="album-row">
        <div data-cover="${i}">${cover(al.image)}</div>
        <div class="album-fields">
          <input data-al="${i}" data-k="title" value="${esc(al.title || "")}" placeholder="앨범 이름">
          <div class="row">
            <input data-al="${i}" data-k="year" type="number" min="1900" max="2100" value="${esc(al.year ?? "")}" placeholder="발매 연도 (선택)" style="max-width:170px">
            <input data-al="${i}" data-k="image" value="${esc(al.image || "")}" placeholder="앨범 사진 주소 또는 Spotify 앨범 링크">
          </div>
        </div>
        <div class="album-btns">
          <button class="btn icon" data-al-up="${i}" type="button" title="위로" ${i ? "" : "disabled"}>↑</button>
          <button class="btn icon" data-al-rm="${i}" type="button" title="빼기">×</button>
        </div>
      </div>`).join("") || `<p class="hint">등록된 앨범이 없어요.</p>`;
  };
  $("f-albums").oninput = (e) => {
    const t = e.target;
    if (!t.dataset.al) return;
    const i = +t.dataset.al;
    d.albums[i][t.dataset.k] = t.value;
    if (t.dataset.k === "image") $("f-albums").querySelector(`[data-cover="${i}"]`).innerHTML = cover(t.value.trim());
  };
  $("f-albums").onclick = (e) => {
    const up = e.target.closest("[data-al-up]"), rm = e.target.closest("[data-al-rm]");
    if (up) { const i = +up.dataset.alUp; [d.albums[i - 1], d.albums[i]] = [d.albums[i], d.albums[i - 1]]; drawAlbums(); }
    if (rm) { d.albums.splice(+rm.dataset.alRm, 1); drawAlbums(); }
  };
  /* 앨범 사진 칸에 Spotify 앨범 링크를 붙여 넣으면 표지 주소로 바꿈 */
  $("f-albums").addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.k !== "image") return;
    const url = spotifyUrl(t.value, "album");
    if (!url) return;
    const i = +t.dataset.al;
    t.disabled = true;
    try {
      const info = await spotifyInfo(url);
      const al = d.albums[i];
      al.image = info.image;
      if (!al.title) al.title = cleanAlbumTitle(info.title);
      drawAlbums();
      if (!al.year) {
        const y = await mbYear($("f-name").value.trim(), al.title).catch(() => null);
        if (y) { al.year = y; drawAlbums(); }
      }
      toast(`표지를 가져왔어요: ${al.title}${al.year ? ` (${al.year})` : ""}`);
    } catch (err) {
      toast(`Spotify에서 가져오지 못했어요: ${err.message}`, "err");
      t.disabled = false;
    }
  });

  /* Spotify 링크 여러 개로 앨범 추가/사진 채우기 */
  $("f-album-sp").onclick = () => { $("f-sp-box").hidden = !$("f-sp-box").hidden; if (!$("f-sp-box").hidden) $("f-sp-links").focus(); };
  $("f-sp-go").onclick = async () => {
    const urls = [...new Set($("f-sp-links").value.split(/\s+/).map((v) => spotifyUrl(v, "album")).filter(Boolean))];
    if (!urls.length) return toast("Spotify 앨범 링크를 찾지 못했어요. https://open.spotify.com/album/… 형태인지 확인해 주세요.", "err");
    const btn = $("f-sp-go"); btn.disabled = true;
    let added = 0, filled = 0, failed = 0, years = 0;
    for (const [k, url] of urls.entries()) {
      $("f-sp-status").textContent = `${k + 1} / ${urls.length} 가져오는 중…`;
      try {
        const info = await spotifyInfo(url);
        const title = cleanAlbumTitle(info.title);
        let album = d.albums.find((x) => normQ(x.title) && normQ(x.title) === normQ(title));
        if (album) { album.image = info.image; filled++; }
        else { album = { title, year: "", image: info.image }; d.albums.push(album); added++; }
        if (!album.year) {
          $("f-sp-status").textContent = `${k + 1} / ${urls.length} 발매 연도 찾는 중…`;
          const y = await mbYear($("f-name").value.trim(), album.title).catch(() => null);
          if (y) { album.year = y; years++; }
        }
      } catch { failed++; }
    }
    drawAlbums();
    btn.disabled = false;
    $("f-sp-status").textContent = `새로 추가 ${added} · 사진 채움 ${filled} · 연도 채움 ${years}${failed ? ` · 실패 ${failed}` : ""}`;
    if (!failed) $("f-sp-links").value = "";
    toast("가져왔어요. 확인한 뒤 아래 저장 버튼을 눌러야 사이트에 반영돼요.");
  };

  $("f-year-fill").onclick = async () => {
    const name = $("f-name").value.trim();
    const todo = d.albums.filter((x) => x.title && !x.year);
    if (!name) return toast("아티스트 이름을 먼저 입력해 주세요.", "err");
    if (!todo.length) return toast("발매 연도가 빈 앨범이 없어요.");
    const b = $("f-year-fill"); b.disabled = true;
    let ok = 0;
    for (const [k, al] of todo.entries()) {
      $("f-year-status").textContent = `${k + 1} / ${todo.length} 찾는 중…`;
      const y = await mbYear(name, al.title).catch(() => null);
      if (y) { al.year = y; ok++; }
    }
    drawAlbums();
    b.disabled = false;
    $("f-year-status").textContent = `${ok} / ${todo.length}개 채움${ok < todo.length ? " (못 찾은 건 직접 넣어 주세요)" : ""}`;
    toast("발매 연도를 채웠어요. 확인한 뒤 저장을 눌러야 반영돼요.");
  };

  $("f-album-add").onclick = () => { d.albums.push({ title: "", year: "", image: "" }); drawAlbums(); $("f-albums").querySelector(".album-row:last-child input")?.focus(); };
  drawMembers();
  drawAlbums();

  $("f-genres").onclick = (e) => {
    const star = e.target.closest("[data-star]"), rm = e.target.closest("[data-rm]");
    if (star) { const [g] = d.genres.splice(+star.dataset.star, 1); d.genres.unshift(g); }
    if (rm) d.genres.splice(+rm.dataset.rm, 1);
    drawGenres();
  };
  $("f-genre-add").onchange = (e) => {
    const v = e.target.value;
    if (v && !d.genres.includes(v)) d.genres.push(v);
    e.target.value = "";
    drawGenres();
  };
  $("f-name").oninput = () => {
    if (isNew && !$("f-id").dataset.touched) $("f-id").value = slugify($("f-name").value);
    drawPreview();
  };
  if (isNew) $("f-id").oninput = () => { $("f-id").dataset.touched = "1"; };
  $("f-image").oninput = drawPreview;
  drawPreview();
  drawGenres();

  $("f-save").onclick = async () => {
    const out = {
      id: isNew ? $("f-id").value.trim() : d.id,
      name: $("f-name").value.trim(),
      genres: d.genres,
      country: parseCountry($("f-country").value),
      debut: $("f-debut").value ? +$("f-debut").value : null,
      image: $("f-image").value.trim(),
      summary: $("f-summary").value.trim(),
      members: d.members
        .map((m) => ({ name: (m.name || "").trim(), role: (m.role || "").trim() }))
        .filter((m) => m.name),
      albums: d.albums
        .map((x) => ({ title: (x.title || "").trim(), year: x.year ? +x.year : null, image: (x.image || "").trim() }))
        .filter((x) => x.title || x.image),
      links: {},
    };
    document.querySelectorAll("[data-link]").forEach((i) => { out.links[i.dataset.link] = i.value.trim(); });

    if (!out.name) return toast("이름을 입력해 주세요.", "err");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(out.id)) return toast("ID는 영문 소문자, 숫자, - 만 쓸 수 있어요.", "err");
    if (isNew && ed.artists.some((x) => x.id === out.id)) return toast("같은 ID의 아티스트가 이미 있어요.", "err");
    if (!out.genres.length) return toast("장르를 하나 이상 골라 주세요.", "err");
    if ($("f-country").value.trim() && !out.country) return toast("나라를 목록에서 골라 주세요.", "err");

    const next = isNew ? [...ed.artists, out] : ed.artists.map((x) => (x.id === out.id ? out : x));
    if (!(await commitArtists(next, `${isNew ? "아티스트 추가" : "아티스트 수정"}: ${out.name}`, $("f-save")))) return;
    if (isNew) location.hash = `#/edit/artists/${encodeURIComponent(out.id)}`;
    else renderEditor("artists", out.id);
  };

  if (!isNew) $("f-del").onclick = async () => {
    if (!confirm(`"${d.name}" 을(를) 삭제할까요? 저장소에서도 지워져요.`)) return;
    if (!(await commitArtists(ed.artists.filter((x) => x.id !== d.id), `아티스트 삭제: ${d.name}`, $("f-del")))) return;
    location.hash = "#/edit/artists";
  };
}

async function commitArtists(next, message, btn) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = "저장 중…";
  try {
    await writeRepoJson("data/artists.json", next, message);
    ed.artists = next;
    setData(structuredClone(ed.genres), structuredClone(ed.artists));
    toast("저장했어요. 공개 사이트에는 1~2분 뒤 반영돼요.");
    return true;
  } catch (e) {
    toast(`저장하지 못했어요: ${e.message}`, "err");
    return false;
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
}

/* ---------- 장르 편집 ---------- */
function renderGenreEditor(id) {
  const body = document.getElementById("ed-body");
  const counts = {};
  ed.artists.forEach((a) => (a.genres || []).forEach((g) => { counts[g] = (counts[g] || 0) + 1; }));

  body.innerHTML = `
    <aside class="ed-list wide">
      <div id="ed-items">${flatGenres().map(({ g, depth }) => `
        <a class="ed-item ${g.id === id ? "on" : ""}" href="#/edit/genres/${encodeURIComponent(g.id)}" style="padding-left:${10 + depth * 16}px">
          <span>${esc(g.name)}</span><small>${counts[g.id] || ""}</small>
        </a>`).join("")}</div>
    </aside>
    <section class="ed-panel" id="ed-form"></section>`;

  const form = document.getElementById("ed-form");
  const hit = id && findGenre(id);
  if (!hit) {
    form.innerHTML = `<p class="hint">왼쪽에서 장르를 고르면 이름·설명을 고치거나 하위 장르를 추가할 수 있어요.</p>`;
    return;
  }
  const { g, parent } = hit;
  const canDelete = parent && !(g.children || []).length && !counts[g.id];

  form.innerHTML = `
    <h2 style="margin-top:0">${esc(g.name)}</h2>
    <p class="hint">ID: <code>${esc(g.id)}</code>${parent ? ` · 상위 장르: ${esc(parent.name)}` : " · 최상위 장르"}</p>
    <label class="f">이름<input id="g-name" value="${esc(g.name)}"></label>
    <label class="f">설명<textarea id="g-desc" rows="3">${esc(g.desc || "")}</textarea></label>
    ${parent && !parent.parent ? `
      <div class="f">트리에서 뻗는 방향
        <div class="seg" id="g-side">
          <label><input type="radio" name="g-side" value="left" ${g.side === "left" ? "checked" : ""}> ← 왼쪽</label>
          <label><input type="radio" name="g-side" value="right" ${g.side === "left" ? "" : "checked"}> 오른쪽 →</label>
        </div>
      </div>` : ""}
    ${parent ? `
      <div class="f">바로가기로도 보여 줄 장르 <small>— 원래 자리는 그대로 두고, 고른 장르 아래에 점선 바로가기(↗)가 생겨요. 그 장르 페이지에 이 장르의 아티스트도 함께 나와요</small>
        <div class="chips" id="g-also" style="margin:6px 0"></div>
        <div class="field-row"><select id="g-also-add"></select></div>
      </div>` : ""}
    <div class="ed-actions">
      <button class="btn primary" id="g-save">저장</button>
      ${parent ? `<button class="btn danger" id="g-del" ${canDelete ? "" : "disabled title='하위 장르나 아티스트가 있으면 지울 수 없어요'"}>삭제</button>` : ""}
    </div>

    <h3>하위 장르 추가</h3>
    <div class="field-row">
      <input id="c-name" placeholder="장르 이름 (예: Space Rock)">
      <input id="c-id" placeholder="ID (자동)" style="max-width:200px">
      <button class="btn" id="c-add">추가하고 저장</button>
    </div>`;

  const $ = (s) => document.getElementById(s);

  /* 바로가기 부모 고르기: 자기 자신, 자기 하위 장르, 원래 부모, 최상위는 제외 */
  let also = [...(g.alsoUnder || [])];
  const own = new Set();
  (function walk(n) { own.add(n.id); (n.children || []).forEach(walk); })(g);
  const drawAlso = () => {
    if (!$("g-also")) return;
    $("g-also").innerHTML = also.map((pid, i) => `
      <span class="chip ed-chip chip-alias">${esc(findGenre(pid)?.g.name || pid)} ↗<button data-also-rm="${i}" title="빼기">×</button></span>`).join("")
      || `<span class="hint">없음</span>`;
    $("g-also-add").innerHTML = `<option value="">장르 선택…</option>` + flatGenres()
      .filter(({ g: x, depth }) => depth > 0 && !own.has(x.id) && x.id !== parent?.id && !also.includes(x.id))
      .map(({ g: x, depth }) => `<option value="${esc(x.id)}">${"　".repeat(depth - 1)}${esc(x.name)}</option>`).join("");
  };
  if ($("g-also")) {
    $("g-also").onclick = (e) => { const b = e.target.closest("[data-also-rm]"); if (b) { also.splice(+b.dataset.alsoRm, 1); drawAlso(); } };
    $("g-also-add").onchange = (e) => { if (e.target.value) also.push(e.target.value); drawAlso(); };
    drawAlso();
  }

  $("c-name").oninput = () => { if (!$("c-id").dataset.touched) $("c-id").value = slugify($("c-name").value); };
  $("c-id").oninput = () => { $("c-id").dataset.touched = "1"; };

  $("g-save").onclick = async () => {
    const name = $("g-name").value.trim();
    if (!name) return toast("이름을 입력해 주세요.", "err");
    g.name = name;
    g.desc = $("g-desc").value.trim();
    if (parent) { if (also.length) g.alsoUnder = also; else delete g.alsoUnder; }
    const side = document.querySelector('input[name="g-side"]:checked')?.value;
    if (side === "left") g.side = "left";
    else if (side === "right") delete g.side;
    if (!(await commitGenres(`장르 수정: ${name}`, $("g-save")))) return;
    renderEditor("genres", g.id);
  };
  $("c-add").onclick = async () => {
    const name = $("c-name").value.trim(), cid = $("c-id").value.trim();
    if (!name) return toast("하위 장르 이름을 입력해 주세요.", "err");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(cid)) return toast("ID는 영문 소문자, 숫자, - 만 쓸 수 있어요.", "err");
    if (findGenre(cid)) return toast("같은 ID의 장르가 이미 있어요.", "err");
    (g.children = g.children || []).push({ id: cid, name, desc: "" });
    if (!(await commitGenres(`장르 추가: ${name} (${g.name} 아래)`, $("c-add")))) return;
    renderEditor("genres", cid);
  };
  if ($("g-del")) $("g-del").onclick = async () => {
    if (!canDelete || !confirm(`"${g.name}" 장르를 삭제할까요?`)) return;
    parent.children = parent.children.filter((c) => c.id !== g.id);
    if (!parent.children.length) delete parent.children;
    // 다른 장르의 바로가기 목록에서도 지우기
    flatGenres().forEach(({ g: x }) => {
      if (x.alsoUnder) { x.alsoUnder = x.alsoUnder.filter((pid) => pid !== g.id); if (!x.alsoUnder.length) delete x.alsoUnder; }
    });
    if (!(await commitGenres(`장르 삭제: ${g.name}`, $("g-del")))) return;
    location.hash = `#/edit/genres/${encodeURIComponent(parent.id)}`;
  };
}

async function commitGenres(message, btn) {
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = "저장 중…";
  try {
    await writeRepoJson("data/genres.json", ed.genres, message);
    setData(structuredClone(ed.genres), structuredClone(ed.artists));
    toast("저장했어요. 공개 사이트에는 1~2분 뒤 반영돼요.");
    return true;
  } catch (e) {
    ed.genres = await readRepoJson("data/genres.json").catch(() => ed.genres); // 실패 시 원래대로
    toast(`저장하지 못했어요: ${e.message}`, "err");
    return false;
  } finally {
    btn.disabled = false; btn.textContent = label;
  }
}
