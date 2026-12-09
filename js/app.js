/* Genre Map — 데이터는 data/genres.json, data/artists.json 에서 불러옵니다. */

const state = {
  root: null,          // 장르 트리 (원본)
  genres: new Map(),   // id → { id, name, desc, parent, children }
  artists: [],
  artistById: new Map(),
};

const app = document.getElementById("app");
const regionNames = new Intl.DisplayNames(["ko"], { type: "region" });

/* ---------- 유틸 ---------- */
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* 국기: 이모지는 Windows에서 안 보여서 이미지(flag-icons)로 표시 */
function flag(code) {
  code = normCountry(code);
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return `<img class="flag-img" src="https://cdn.jsdelivr.net/npm/flag-icons@7/flags/4x3/${code.toLowerCase()}.svg" alt="" title="${esc(countryName(code))}" onerror="this.remove()">`;
}
function countryName(code) {
  if (!code) return "";
  try { return regionNames.of(code.toUpperCase()); } catch { return code; }
}
/* 표준이 아닌 국가 코드 보정 (UK → GB) */
const COUNTRY_ALIAS = { UK: "GB", EN: "GB" };
const normCountry = (c) => {
  if (!c) return "";
  c = String(c).trim().toUpperCase();
  return COUNTRY_ALIAS[c] || c;
};

const decadeOf = (y) => (y ? Math.floor(y / 10) * 10 : null);

/* 장르 id와 그 하위 장르 id 전부 */
/* 장르 id와 그 하위 장르 id 전부. 바로가기(다른 부모에도 속한 장르)와 그 하위 장르도 포함 */
function descendantIds(id) {
  const seen = new Set();
  (function walk(g) {
    if (!g || seen.has(g.id)) return;
    seen.add(g.id);
    (g.children || []).forEach(walk);
    (g.aliasChildren || []).forEach(walk);
  })(state.genres.get(id));
  return [...seen];
}
function genrePath(id) {
  const path = [];
  let g = state.genres.get(id);
  while (g) { path.unshift(g); g = g.parent; }
  return path;
}
function artistsIn(id, includeSub = true) {
  const ids = new Set(includeSub ? descendantIds(id) : [id]);
  return state.artists.filter((a) => (a.genres || []).some((g) => ids.has(g)));
}

/* 링크가 비어 있으면 각 사이트 검색 결과로 연결 */
const LINK_SITES = [
  { key: "spotify", domain: "open.spotify.com", label: "Spotify", search: (n) => `https://open.spotify.com/search/${encodeURIComponent(n)}` },
  { key: "rym", domain: "rateyourmusic.com", label: "Rate Your Music", search: (n) => `https://rateyourmusic.com/search?searchterm=${encodeURIComponent(n)}&searchtype=a` },
  { key: "wikipedia", domain: "wikipedia.org", label: "Wikipedia", search: (n) => `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(n)}` },
  { key: "youtube", domain: "youtube.com", label: "YouTube", search: (n) => `https://www.youtube.com/results?search_query=${encodeURIComponent(n)}` },
];

/* ---------- 데이터 로드 ---------- */
async function load() {
  const [genres, artists] = await Promise.all([
    fetch("data/genres.json", { cache: "no-cache" }).then((r) => r.json()),
    fetch("data/artists.json", { cache: "no-cache" }).then((r) => r.json()),
  ]);
  setData(genres, artists);
}

/* 데이터를 state 에 넣고 색인 (편집 화면에서 저장한 뒤에도 호출) */
function setData(genres, artists) {
  state.root = genres;
  state.genres = new Map();
  state.artistById = new Map();
  (function index(g, parent) {
    const node = { ...g, parent };
    state.genres.set(g.id, node);
    node.children = (g.children || []).map((c) => index(c, node));
    return node;
  })(genres, null);

  // 바로가기: "alsoUnder": ["부모 id", …] 가 있으면 그 부모 아래에도 표시
  state.genres.forEach((g) => { g.aliasChildren = []; });
  state.genres.forEach((g) => {
    (g.alsoUnder || []).forEach((pid) => {
      const p = state.genres.get(pid);
      if (p && p !== g && p !== g.parent) p.aliasChildren.push(g);
    });
  });

  artists.forEach((a) => { a.country = normCountry(a.country); });
  state.artists = artists;
  artists.forEach((a) => {
    state.artistById.set(a.id, a);
    (a.genres || []).forEach((g) => {
      if (!state.genres.has(g)) console.warn(`[genre-map] ${a.name}: 장르 id "${g}" 가 genres.json 에 없습니다`);
    });
  });
}

/* ---------- 라우터 ---------- */
function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.remove("active"));
  window.scrollTo(0, 0);
  closeArtistPopup();
  if (document.fullscreenElement) document.exitFullscreen();
  document.body.classList.remove("no-scroll");

  if (parts[0] !== "search") { const q = document.getElementById("q"); if (q) q.value = ""; }

  if (parts[0] === "genre" && state.genres.has(parts[1])) return renderGenre(parts[1]);
  if (parts[0] === "artist" && state.artistById.has(parts[1])) return renderArtist(parts[1]);
  if (parts[0] === "map") return renderMap(parts[1]);
  if (parts[0] === "edit") return renderEditor(parts[1], parts[2]);
  if (parts[0] === "search") return renderSearch(parts.slice(1).join("/"));
  return renderHome();
}
const setNav = (k) => document.querySelector(`[data-nav="${k}"]`)?.classList.add("active");

/* ---------- 홈: 장르 트리 ---------- */
function renderHome() {
  setNav("home");
  app.innerHTML = `
    <h1>장르 트리</h1>
    <p class="lead">장르 이름을 누르면 해당 장르의 아티스트로 이동해요. 점을 누르면 가지를 접고 펼 수 있어요.</p>
    <div class="tree-wrap">
      <div class="tree-tools">
        <button class="btn" id="expand-all">모두 펼치기</button>
        <button class="btn" id="collapse-all">모두 접기</button>
        <button class="btn" id="fit">화면에 맞추기</button>
        <button class="btn" id="fullscreen">전체 화면</button>
      </div>
      <svg id="tree"></svg>
      <div class="tree-hint">드래그로 이동 · 스크롤로 확대/축소</div>
    </div>`;

  const svg = d3.select("#tree");
  const g = svg.append("g");
  const linkLayer = g.append("g");
  const nodeLayer = g.append("g");

  const zoom = d3.zoom().scaleExtent([0.3, 2.5]).on("zoom", (e) => g.attr("transform", e.transform));
  svg.call(zoom).on("dblclick.zoom", null);

  // 트리: 진짜 하위 장르 + 바로가기 노드(점선, 누르면 진짜 장르로 이동)
  const root = d3.hierarchy(state.root, (g) => {
    if (g.aliasOf) return null;
    const kids = [...(g.children || [])];
    (state.genres.get(g.id)?.aliasChildren || []).forEach((t) =>
      kids.push({ id: `alias:${g.id}:${t.id}`, name: t.name, aliasOf: t.id }));
    return kids.length ? kids : null;
  });
  root.each((d) => { d.count = artistsIn(d.data.aliasOf || d.data.id).length; });

  const DX = 34, DY = 210;
  const layout = d3.tree().nodeSize([DX, DY]);

  /* 양쪽 가지: 최상위 장르에 "side": "left" 가 있으면 왼쪽, 없으면 오른쪽으로 뻗음 */
  root.each((d) => {
    if (!d.parent) { d.side = 0; return; }
    let a = d;
    while (a.depth > 1) a = a.parent;
    d.side = a.data.side === "left" ? -1 : 1;
  });
  function layoutBoth() {
    const kids = root.children;
    if (kids) {
      for (const side of [-1, 1]) {
        const part = kids.filter((c) => c.side === side);
        if (!part.length) continue;
        root.children = part;
        layout(root);
        const rx = root.x;
        root.descendants().forEach((d) => { if (d !== root) { d.x -= rx; d.y *= side; } });
      }
      root.children = kids;
    }
    root.x = 0;
    root.y = 0;
  }

  const DUR = 550;
  const EASE = d3.easeCubicInOut;
  const diagonal = d3.linkHorizontal().x((p) => p.y).y((p) => p.x);
  const labelW = new Map(); // 장르 id → 글자 폭 (화면 맞추기 계산용)

  function toggle(d) {
    if (d.children) { d._children = d.children; d.children = null; }
    else if (d._children) { d.children = d._children; d._children = null; }
  }

  /* source: 펼치거나 접은 기준 노드 — 새 가지는 여기서 자라나고, 접힌 가지는 여기로 들어감 */
  function update(source = root) {
    layoutBoth();
    const nodes = root.descendants();
    const links = root.links();
    const t = d3.transition().duration(DUR).ease(EASE);
    const visible = new Set(nodes);
    // 화면에 남아 있는 가장 가까운 조상: 새 가지는 그 조상의 예전 자리에서 자라나고, 접히는 가지는 그 조상의 새 자리로 들어감
    const anchor = (d) => { let a = d.parent; while (a && !visible.has(a)) a = a.parent; return a || source; };
    const oldPos = (d) => { const a = anchor(d); return { x: a.x0 ?? a.x, y: a.y0 ?? a.y }; };
    const newPos = (d) => { const a = anchor(d); return { x: a.x, y: a.y }; };

    linkLayer.selectAll("path")
      .data(links, (d) => d.target.data.id)
      .join(
        (enter) => enter.append("path").attr("class", "link")
          .attr("d", (l) => { const p = oldPos(l.target); return diagonal({ source: p, target: p }); })
          .style("opacity", 0),
        (upd) => upd,
        (exit) => exit.transition(t)
          .attr("d", (l) => { const p = newPos(l.target); return diagonal({ source: p, target: p }); })
          .style("opacity", 0)
          .remove()
      )
      .transition(t)
      .attr("d", diagonal)
      .style("opacity", 1);

    const node = nodeLayer.selectAll("g.node")
      .data(nodes, (d) => d.data.id)
      .join(
        (enter) => {
          const n = enter.append("g")
            .attr("transform", (d) => { const p = oldPos(d); return `translate(${p.y},${p.x})`; })
            .style("opacity", 0);
          n.append("circle").attr("r", 6).on("click", (e, d) => {
            e.stopPropagation();
            if (d.data.aliasOf) { location.hash = `#/genre/${d.data.aliasOf}`; return; }
            toggle(d);
            update(d);
          });
          // 글자 위치: 오른쪽 가지는 점 오른쪽, 왼쪽 가지는 점 왼쪽, 가운데(Rock)는 점 위
          const txt = n.append("text")
            .attr("dy", (d) => (d.side ? "0.32em" : "-1.1em"))
            .attr("x", (d) => (d.side < 0 ? -12 : d.side > 0 ? 12 : 0))
            .attr("text-anchor", (d) => (d.side < 0 ? "end" : d.side > 0 ? "start" : "middle"))
            .on("click", (e, d) => { location.hash = `#/genre/${d.data.aliasOf || d.data.id}`; });
          txt.append("tspan").attr("class", "label");
          txt.append("tspan").attr("class", "count").attr("dx", 6);
          return n;
        },
        (upd) => upd,
        (exit) => exit.transition(t)
          .attr("transform", (d) => { const p = newPos(d); return `translate(${p.y},${p.x})`; })
          .style("opacity", 0)
          .remove()
      );

    node.attr("class", (d) => `node${d._children ? " collapsed" : ""}${!d.children && !d._children ? " leaf" : ""}${d.data.aliasOf ? " alias" : ""}`);
    node.select(".label").text((d) => (d.data.aliasOf ? `${d.data.name} ↗` : d.data.name));
    node.select(".count").text((d) => (d.count ? d.count : ""));
    node.each(function (d) {
      if (!labelW.has(d.data.id)) labelW.set(d.data.id, this.querySelector("text").getComputedTextLength());
    });
    node.transition(t)
      .attr("transform", (d) => `translate(${d.y},${d.x})`)
      .style("opacity", 1);

    nodes.forEach((d) => { d.x0 = d.x; d.y0 = d.y; });
  }

  /* 화면에 맞추기: 애니메이션 도중에도 정확하도록 최종 배치 좌표로 계산 */
  function fit() {
    if (!svg.node().isConnected) return; // 다른 화면으로 이동한 뒤에는 무시
    const nodes = root.descendants();
    const w = (d) => labelW.get(d.data.id) || 80;
    const x0 = d3.min(nodes, (d) => d.x - (d.side ? 0 : 24)) - DX / 2;
    const x1 = d3.max(nodes, (d) => d.x) + DX / 2;
    const y0 = d3.min(nodes, (d) => (d.side < 0 ? d.y - 20 - w(d) : d.side ? d.y - 12 : d.y - w(d) / 2));
    const y1 = d3.max(nodes, (d) => (d.side > 0 ? d.y + 20 + w(d) : d.side ? d.y + 12 : d.y + w(d) / 2));
    const { width, height: fullH } = svg.node().getBoundingClientRect();
    if (!width || !fullH) return;
    const TOP = 56, BOTTOM = 28; // 위쪽 버튼, 아래쪽 안내 문구 자리 비우기
    const height = fullH - TOP - BOTTOM;
    const k = Math.min(1.4, 0.94 * Math.min(width / (y1 - y0), height / (x1 - x0)));
    const tx = width / 2 - k * ((y0 + y1) / 2);
    const ty = TOP + height / 2 - k * ((x0 + x1) / 2);
    svg.transition().duration(DUR).ease(EASE).call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
  }

  document.getElementById("expand-all").onclick = () => {
    root.each((d) => { if (d._children) { d.children = d._children; d._children = null; } });
    update(root); fit();
  };
  // 모두 접기: 최상위(Rock)와 바로 아래 큰 갈래만 남기고 접기
  document.getElementById("collapse-all").onclick = () => {
    root.each((d) => {
      if (d.depth >= 1 && d.children) { d._children = d.children; d.children = null; }
    });
    update(root); fit();
  };
  document.getElementById("fit").onclick = fit;

  // 전체 화면: 브라우저 전체 화면 API, 지원하지 않으면 창 안에서 꽉 채우기
  const wrap = document.querySelector(".tree-wrap");
  const fsBtn = document.getElementById("fullscreen");
  const isFull = () => document.fullscreenElement === wrap || wrap.classList.contains("is-full");
  const syncFs = () => {
    fsBtn.textContent = isFull() ? "전체 화면 끝내기" : "전체 화면";
    setTimeout(fit, 120);
  };
  fsBtn.onclick = () => {
    if (wrap.requestFullscreen && document.fullscreenEnabled) {
      document.fullscreenElement ? document.exitFullscreen() : wrap.requestFullscreen();
    } else {
      wrap.classList.toggle("is-full");
      document.body.classList.toggle("no-scroll", wrap.classList.contains("is-full"));
      syncFs();
    }
  };
  document.onfullscreenchange = syncFs;
  document.onkeydown = (e) => {
    if (e.key === "Escape" && wrap.classList.contains("is-full")) fsBtn.click();
  };

  update();
  fit();
}

/* ---------- 장르 페이지 ---------- */
function renderGenre(id) {
  const genre = state.genres.get(id);
  const path = genrePath(id);
  const subs = [...genre.children, ...(genre.aliasChildren || [])];
  const alsoIn = (genre.alsoUnder || []).map((pid) => state.genres.get(pid)).filter(Boolean);
  const crumbs = [`<a href="#/">장르 트리</a>`]
    .concat(path.map((g) => `<a href="#/genre/${g.id}">${esc(g.name)}</a>`))
    .join(`<span class="sep">›</span>`);

  const pool = artistsIn(id, true);
  const decades = [...new Set(pool.map((a) => decadeOf(a.debut)).filter(Boolean))].sort();
  const countries = [...new Set(pool.map((a) => a.country).filter(Boolean))]
    .sort((a, b) => countryName(a).localeCompare(countryName(b), "ko"));

  app.innerHTML = `
    <div class="crumbs">${crumbs}</div>
    <h1>${esc(genre.name)}</h1>
    ${genre.desc ? `<p class="lead">${esc(genre.desc)}</p>` : ""}
    ${alsoIn.length ? `<p class="also-in">함께 속한 장르: ${alsoIn.map((p) => `<a href="#/genre/${p.id}">${esc(p.name)}</a>`).join(", ")}</p>` : ""}
    ${subs.length ? `
      <div class="chips" style="margin-bottom:18px">
        ${subs.map((c) => `<a class="chip${c.parent !== genre ? " chip-alias" : ""}" href="#/genre/${c.id}" ${c.parent !== genre ? `title="${esc(c.name)}의 원래 자리: ${esc(c.parent?.name || "")}"` : ""}>${esc(c.name)}${c.parent !== genre ? " ↗" : ""} <span style="color:var(--muted)">${artistsIn(c.id).length || ""}</span></a>`).join("")}
      </div>` : ""}
    <div class="filters">
      <input type="search" id="f-q" class="filter-search" placeholder="이 장르에서 밴드 검색" autocomplete="off">
      <label>데뷔 연대
        <select id="f-decade"><option value="">전체</option>${decades.map((d) => `<option value="${d}">${d}년대</option>`).join("")}</select>
      </label>
      <label>나라
        <select id="f-country"><option value="">전체</option>${countries.map((c) => `<option value="${c}">${esc(countryName(c))}</option>`).join("")}</select>
      </label>
      <label>정렬
        <select id="f-sort"><option value="debut">데뷔 연도순</option><option value="name">이름순</option></select>
      </label>
      ${subs.length ? `<label><input type="checkbox" id="f-sub" checked> 하위 장르 포함</label>` : ""}
      <span class="result-count" id="count"></span>
    </div>
    <div class="artist-grid" id="list"></div>`;

  const $ = (s) => document.getElementById(s);
  function draw() {
    const includeSub = $("f-sub") ? $("f-sub").checked : true;
    const dec = $("f-decade").value;
    const cty = $("f-country").value;
    const q = normQ($("f-q").value);
    let list = artistsIn(id, includeSub)
      .filter((a) => !q || nameScore(a.name, q) > 0)
      .filter((a) => !dec || decadeOf(a.debut) === +dec)
      .filter((a) => !cty || a.country === cty);
    list.sort($("f-sort").value === "name"
      ? (a, b) => a.name.localeCompare(b.name)
      : (a, b) => (a.debut || 9999) - (b.debut || 9999));

    $("count").textContent = `${list.length}팀`;
    $("list").innerHTML = list.length
      ? list.map((a) => artistCard(a)).join("")
      : `<p class="empty">${q || dec || cty ? "조건에 맞는 아티스트가 없어요." : "아직 등록된 아티스트가 없어요. 편집 화면에서 추가해 주세요."}</p>`;
  }
  ["f-decade", "f-country", "f-sort", "f-sub"].forEach((s) => $(s)?.addEventListener("change", draw));
  $("f-q").addEventListener("input", draw);
  draw();
}

/* 사진: 있으면 사진, 없으면 이름 머리글자 원 */
function avatar(a, cls = "avatar") {
  if (a.image) return `<img class="${cls}" src="${esc(a.image)}" alt="${esc(a.name)}" loading="lazy">`;
  let h = 0;
  for (const c of a.name) h = (h * 31 + c.charCodeAt(0)) % 360;
  const initials = a.name.replace(/^the\s+/i, "").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return `<div class="${cls} initials" style="background:hsl(${h} 45% 32%)">${esc(initials)}</div>`;
}

function artistCard(a, note = "") {
  if (typeof note !== "string") note = ""; // 숫자 등 엉뚱한 값이 들어와도 표시하지 않음
  return `
    <button class="artist-tile" data-artist="${esc(a.id)}">
      ${avatar(a)}
      <div class="name">${esc(a.name)}</div>
      <div class="meta">${flag(a.country)} ${esc(countryName(a.country))}${a.debut ? ` · ${a.debut}` : ""}</div>
      ${note ? `<div class="match-note">${esc(note)}</div>` : ""}
    </button>`;
}

/* 멤버, 앨범 */
function membersHtml(a, compact = false) {
  const ms = a.members || [];
  if (!ms.length) return "";
  return `
    ${compact ? `<div class="mini-title">멤버</div>` : ""}
    <ul class="members ${compact ? "compact" : ""}">
      ${ms.map((m) => `<li><b>${esc(m.name)}</b>${m.role ? `<span>${esc(m.role)}</span>` : ""}</li>`).join("")}
    </ul>`;
}
function albumsHtml(a, compact = false) {
  const al = a.albums || [];
  if (!al.length) return "";
  return `
    ${compact ? `<div class="mini-title">앨범</div>` : ""}
    <div class="albums ${compact ? "compact" : ""}">
      ${al.map((x) => `
        <figure class="album">
          ${x.image ? `<img src="${esc(x.image)}" alt="${esc(x.title)}" loading="lazy" onerror="this.outerHTML='<div class=&quot;album-blank&quot; title=&quot;사진을 불러오지 못했어요&quot;>♪</div>'">` : `<div class="album-blank">♪</div>`}
          <figcaption>${esc(x.title)}${x.year ? `<span>${x.year}</span>` : ""}</figcaption>
        </figure>`).join("")}
    </div>`;
}

/* 아티스트 미리보기 카드 (팝업) — 카드에 넣을 정보는 추후 확정 */
function openArtistPopup(id) {
  const a = state.artistById.get(id);
  if (!a) return;
  closeArtistPopup();
  const el = document.createElement("div");
  el.className = "popup-backdrop";
  el.innerHTML = `
    <div class="popup" role="dialog" aria-label="${esc(a.name)}">
      <button class="popup-close" aria-label="닫기">×</button>
      <div class="popup-photo">${a.image
        ? `<img src="${esc(a.image)}" alt="${esc(a.name)}">`
        : avatar(a, "avatar big")}</div>
      <div class="popup-body">
        <h3>${esc(a.name)}</h3>
        <div class="meta">${a.country ? `${flag(a.country)} ${esc(countryName(a.country))}` : ""}${a.debut ? ` · ${a.debut} 데뷔` : ""}</div>
        <div class="chips">${(a.genres || []).map((g) =>
          `<a class="chip" href="#/genre/${g}">${esc(state.genres.get(g)?.name || g)}</a>`).join("")}</div>
        
        ${membersHtml(a, true)}
        ${albumsHtml(a, true)}
        <a class="btn primary more" href="#/artist/${esc(a.id)}">더보기 →</a>
      </div>
    </div>`;
  el.addEventListener("click", (e) => {
    if (e.target === el || e.target.closest(".popup-close") || e.target.closest("a")) closeArtistPopup();
  });
  document.body.appendChild(el);
  document.body.classList.add("no-scroll");
}
function closeArtistPopup() {
  document.querySelector(".popup-backdrop")?.remove();
  document.body.classList.remove("no-scroll");
}
document.addEventListener("click", (e) => {
  const tile = e.target.closest("[data-artist]");
  if (tile) openArtistPopup(tile.dataset.artist);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeArtistPopup(); });

/* ---------- 아티스트 페이지 ---------- */
function renderArtist(id) {
  const a = state.artistById.get(id);
  const main = a.genres?.[0];
  const crumbs = [`<a href="#/">장르 트리</a>`]
    .concat(main ? genrePath(main).map((g) => `<a href="#/genre/${g.id}">${esc(g.name)}</a>`) : [])
    .join(`<span class="sep">›</span>`);

  const related = main
    ? artistsIn(main, false).filter((x) => x.id !== a.id).slice(0, 8)
    : [];

  const links = LINK_SITES.map((s) => {
    const url = a.links?.[s.key];
    return `<a class="btn" href="${esc(url || s.search(a.name))}" target="_blank" rel="noopener">
      <img class="site-ico" src="https://www.google.com/s2/favicons?domain=${s.domain}&sz=64" alt="" onerror="this.remove()">
      ${s.label}${url ? "" : ` <span class="sub">검색</span>`} ↗</a>`;
  }).join("");

  app.innerHTML = `
    <div class="crumbs">${crumbs}</div>
    <section class="artist-head">
      ${avatar(a, "avatar head")}
      <div>
      <h1>${esc(a.name)}</h1>
      <dl class="facts">
        <div><dt>나라</dt><dd>${a.country ? `${flag(a.country)} ${esc(countryName(a.country))}` : "-"}</dd></div>
        <div><dt>데뷔</dt><dd>${a.debut || "-"}</dd></div>
        <div><dt>장르</dt><dd class="chips">${(a.genres || []).map((g) =>
          `<a class="chip" href="#/genre/${g}">${esc(state.genres.get(g)?.name || g)}</a>`).join("")}</dd></div>
      </dl>
      ${a.summary ? `<p class="summary">${esc(a.summary)}</p>` : ""}
      </div>
    </section>

    ${(a.members || []).length ? `<h2>멤버</h2>${membersHtml(a)}` : ""}
    ${(a.albums || []).length ? `<h2>앨범</h2>${albumsHtml(a)}` : ""}

    <h2>더 알아보기</h2>
    <div class="links">${links}</div>

    ${related.length ? `
      <h2>같은 장르의 아티스트</h2>
      <div class="artist-grid">${related.map((a) => artistCard(a)).join("")}</div>` : ""}`;
}

/* ---------- 시작 ---------- */
load()
  .then(() => { window.addEventListener("hashchange", route); route(); })
  .catch((err) => {
    console.error(err);
    app.innerHTML = `<p class="empty">데이터를 불러오지 못했어요. JSON 문법(쉼표, 따옴표)을 확인해 주세요.<br><code>${esc(err.message)}</code></p>`;
  });
