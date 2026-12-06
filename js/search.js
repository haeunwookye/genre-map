/* 검색: 상단 검색창 → #/search/<검색어>
 * 아티스트(이름, 멤버, 앨범, 나라)와 장르(이름, 설명)를 찾아 보여 줍니다.
 */

/* 대소문자, 악센트, 띄어쓰기, 기호 무시 (예: "twentyone" → Twenty One Pilots, "motley" → Mötley Crüe) */
const normQ = (s) =>
  String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
    .replace(/&/g, "and").replace(/[^a-z0-9\u3131-\u318e\uac00-\ud7a3]/g, "");

/* 점수: 정확히 같음 3, 앞부분 일치 2, 포함 1, 없음 0 */
function matchScore(text, q) {
  const t = normQ(text);
  if (!t || !q) return 0;
  if (t === q) return 3;
  if (t.startsWith(q)) return 2;
  return t.includes(q) ? 1 : 0;
}

function searchAll(raw) {
  const q = normQ(raw);
  if (!q) return { artists: [], genres: [], countries: [] };

  const artists = [];
  for (const a of state.artists) {
    let score = matchScore(a.name, q) * 10;
    let note = "";
    if (!score) {
      const m = (a.members || []).find((m) => matchScore(m.name, q));
      if (m) { score = 5; note = `멤버: ${m.name}`; }
    }
    if (!score) {
      const al = (a.albums || []).find((x) => matchScore(x.title, q));
      if (al) { score = 4; note = `앨범: ${al.title}`; }
    }
    if (!score) {
      const g = (a.genres || []).map((id) => state.genres.get(id)).find((g) => g && matchScore(g.name, q));
      if (g) { score = 2; note = `장르: ${g.name}`; }
    }
    if (!score && a.country && matchScore(countryName(a.country), q)) {
      score = 3; note = countryName(a.country);
    }
    if (score) artists.push({ a, score, note });
  }
  artists.sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name));

  const genres = [];
  for (const g of state.genres.values()) {
    const score = matchScore(g.name, q) * 10 || matchScore(g.id, q) * 10 || (matchScore(g.desc, q) ? 1 : 0);
    if (score) genres.push({ g, score });
  }
  genres.sort((x, y) => y.score - x.score || x.g.name.localeCompare(y.g.name));

  const countries = [...new Set(state.artists.map((a) => a.country).filter(Boolean))]
    .filter((c) => matchScore(countryName(c), q) || normQ(c) === q);

  return { artists, genres, countries };
}

function renderSearch(raw = "") {
  const input = document.getElementById("q");
  if (input && input.value !== raw && document.activeElement !== input) input.value = raw;

  const { artists, genres, countries } = searchAll(raw);
  const total = artists.length + genres.length;

  if (!normQ(raw)) {
    app.innerHTML = `<h1>검색</h1><p class="lead">위 검색창에 밴드 이름, 멤버, 앨범, 장르, 나라를 입력해 보세요.</p>`;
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

    ${countries.length ? `
      <div class="chips" style="margin-bottom:8px">
        ${countries.map((c) => `<a class="chip" href="#/map/${c}">${flag(c)} ${esc(countryName(c))} 지도에서 보기</a>`).join("")}
      </div>` : ""}

    ${genres.length ? `
      <h2>장르 <small class="h-count">${genres.length}</small></h2>
      <div class="result-genres">${genreRows}</div>` : ""}

    ${artists.length ? `
      <h2>아티스트 <small class="h-count">${artists.length}</small></h2>
      <div class="artist-grid">${artists.map(({ a, note }) => artistCard(a, note)).join("")}</div>` : ""}`;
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
