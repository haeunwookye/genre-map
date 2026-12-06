/* 검색: 상단 검색창 → #/search/<검색어>
 * 장르 이름과 밴드 이름으로만 찾아 보여 줍니다.
 */

/* 대소문자, 악센트, 띄어쓰기, 기호 무시 (예: "twentyone" → Twenty One Pilots, "motley" → Mötley Crüe) */
const normQ = (s) =>
  String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
    .replace(/&/g, "and").replace(/[^a-z0-9\u3131-\u318e\uac00-\ud7a3]/g, "");

/* 점수: 정확히 같음 3, 앞부분부터 일치 2, 그 외 0 */
function matchScore(text, q) {
  const t = normQ(text);
  if (!t || !q) return 0;
  if (t === q) return 3;
  return t.startsWith(q) ? 2 : 0; // 이름 앞에서부터 순서대로 맞아야 함 (중간 글자 포함은 제외)
}

/* 밴드 이름 검색: 앞부분부터 일치. "The"로 시작하면 The를 빼고도 찾을 수 있음 (beatles → The Beatles) */
function nameScore(name, q) {
  const s1 = matchScore(name, q);
  const bare = String(name ?? "").replace(/^\s*the\s+/i, "");
  return bare === name ? s1 : Math.max(s1, matchScore(bare, q));
}

function searchAll(raw) {
  const q = normQ(raw);
  if (!q) return { artists: [], genres: [] };

  // 아티스트는 밴드 이름으로만 찾음
  const artists = state.artists
    .map((a) => ({ a, score: nameScore(a.name, q) }))
    .filter((x) => x.score)
    .sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name));

  const genres = [];
  for (const g of state.genres.values()) {
    const score = matchScore(g.name, q);
    if (score) genres.push({ g, score });
  }
  genres.sort((x, y) => y.score - x.score || x.g.name.localeCompare(y.g.name));

  return { artists, genres };
}

function renderSearch(raw = "") {
  const input = document.getElementById("q");
  if (input && input.value !== raw && document.activeElement !== input) input.value = raw;

  const { artists, genres } = searchAll(raw);
  const total = artists.length + genres.length;

  if (!normQ(raw)) {
    app.innerHTML = `<h1>검색</h1><p class="lead">위 검색창에 밴드 이름이나 장르를 입력해 보세요.</p>`;
    return;
  }

  const genreRows = genres.map(({ g }) => {
    const path = genrePath(g.id).slice(0, -1).map((p) => esc(p.name)).join(" › ");
    const n = artistsIn(g.id).length;
    return `
      <a class="result-genre" href="#/genre/${esc(g.id)}">
        <span class="rg-name">${esc(g.name)}</span>
        ${path ? `<span class="rg-path">${path}</span>` : ""}
        <span class="rg-count">${n ? `${n}팀` : ""}</span>
      </a>`;
  }).join("");

  app.innerHTML = `
    <h1>“${esc(raw)}” 검색 결과</h1>
    <p class="lead">${total ? `아티스트 ${artists.length}팀 · 장르 ${genres.length}개` : "일치하는 결과가 없어요. 철자를 확인하거나 더 짧게 입력해 보세요."}</p>

    ${genres.length ? `
      <h2>장르 <small class="h-count">${genres.length}</small></h2>
      <div class="result-genres">${genreRows}</div>` : ""}

    ${artists.length ? `
      <h2>아티스트 <small class="h-count">${artists.length}</small></h2>
      <div class="artist-grid">${artists.map(({ a }) => artistCard(a)).join("")}</div>` : ""}`;
}

/* 상단 검색창 */
(function setupSearchBox() {
  const input = document.getElementById("q");
  if (!input) return;
  let timer;
  const go = () => {
    const v = input.value.trim();
    if (v) location.replace(`#/search/${encodeURIComponent(v)}`);
    else if (location.hash.startsWith("#/search")) location.replace("#/search/");
  };
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(go, 160); });
  input.closest("form").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(timer); go(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { input.value = ""; input.blur(); } });

  // "/" 키로 검색창 바로 가기 (입력 중이 아닐 때)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    e.preventDefault();
    input.focus();
    input.select();
  });
})();
