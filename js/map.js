/* 세계지도: 나라별 아티스트 수를 색으로 표시하고, 나라를 누르면 아티스트를 장르별로 보여 줍니다.
 * 지도 데이터: Natural Earth (world-atlas, countries-110m) — data/world-110m.json, 나라 id는 두 글자 국가 코드.
 */

let WORLD = null; // GeoJSON FeatureCollection (한 번만 불러옴)
const mapUi = { genre: "", region: "" }; // 장르 필터와 대륙은 화면을 옮겨도 유지

/* 대륙별 확대 범위: [서쪽 경도, 남쪽 위도, 동쪽 경도, 북쪽 위도] */
const REGIONS = [
  { id: "", name: "전체" },
  { id: "na", name: "북아메리카", box: [-168, 8, -52, 72] },
  { id: "sa", name: "남아메리카", box: [-82, -56, -34, 13] },
  { id: "eu", name: "유럽", box: [-25, 35, 45, 71] },
  { id: "af", name: "아프리카", box: [-18, -35, 52, 37] },
  { id: "as", name: "아시아", box: [34, -11, 148, 56] },
  { id: "oc", name: "오세아니아", box: [110, -48, 180, 0] },
];

async function loadWorld() {
  if (WORLD) return WORLD;
  const topo = await fetch("data/world-110m.json").then((r) => r.json());
  WORLD = topojson.feature(topo, topo.objects.countries);
  return WORLD;
}

/* 색: 주황 한 가지 색의 밝기 단계 (적을수록 어둡게, 많을수록 밝게) */
const MAP_BINS = [1, 2, 4, 8, 16];
const MAP_COLORS = ["#5a2a1e", "#87381f", "#bb4824", "#f05a33", "#ff9873"];
const MAP_EMPTY = "#24242b";
function mapColor(n) {
  if (!n) return MAP_EMPTY;
  let i = 0;
  while (i < MAP_BINS.length - 1 && n >= MAP_BINS[i + 1]) i++;
  return MAP_COLORS[i];
}
const binLabel = (i) => {
  const lo = MAP_BINS[i], hi = MAP_BINS[i + 1];
  if (hi === undefined) return `${lo}+`;
  return hi - lo === 1 ? `${lo}` : `${lo}–${hi - 1}`;
};

async function renderMap(selected = "") {
  setNav("map");
  selected = normCountry(selected);

  const genreOptions = [];
  (function walk(g, depth) {
    genreOptions.push(`<option value="${esc(g.id)}">${"　".repeat(depth)}${esc(g.name)}</option>`);
    (g.children || []).forEach((c) => walk(c, depth + 1));
  })(state.genres.get(state.root.id), 0);

  app.innerHTML = `
    <div class="map-head">
      <div>
        <h1>세계지도</h1>
        <p class="lead">색이 밝을수록 아티스트가 많은 나라예요. 나라를 누르면 그 나라의 아티스트가 장르별로 나와요.</p>
      </div>
      <label class="map-filter">장르
        <select id="m-genre"><option value="">전체 장르</option>${genreOptions.join("")}</select>
      </label>
    </div>
    <div class="map-regions" id="m-regions" role="group" aria-label="대륙별 보기">
      ${REGIONS.map((r) => `<button class="region-btn" data-region="${r.id}">${r.name}</button>`).join("")}
    </div>
    <div class="map-layout">
      <div class="map-wrap">
        <svg id="world" role="img" aria-label="나라별 아티스트 수 지도"></svg>
        <div class="map-legend" id="m-legend"></div>
        <div class="map-tools">
          <button class="btn icon" id="m-in" title="확대">+</button>
          <button class="btn icon" id="m-out" title="축소">−</button>
          <button class="btn" id="m-reset">전체 보기</button>
        </div>
        <div class="map-tip" id="m-tip" hidden></div>
      </div>
      <aside class="map-side" id="m-side"></aside>
    </div>`;

  const $ = (s) => document.getElementById(s);
  $("m-genre").value = state.genres.has(mapUi.genre) ? mapUi.genre : "";

  let world;
  try { world = await loadWorld(); }
  catch (e) {
    $("m-side").innerHTML = `<p class="empty">지도 데이터를 불러오지 못했어요.</p>`;
    return;
  }
  if (!$("world")) return; // 불러오는 사이 다른 화면으로 이동함

  const svg = d3.select("#world");
  const W = 960, H = 500;
  svg.attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMidYMid meet");
  const projection = d3.geoNaturalEarth1().fitExtent([[10, 10], [W - 10, H - 10]], world);
  const path = d3.geoPath(projection);
  const g = svg.append("g");

  const zoom = d3.zoom().scaleExtent([1, 12])
    .translateExtent([[-W * 0.2, -H * 0.2], [W * 1.2, H * 1.2]])
    .on("zoom", (e) => {
      g.attr("transform", e.transform);
      // 직접 드래그·스크롤로 움직이면 대륙 버튼 선택 해제
      if (e.sourceEvent && mapUi.region) {
        mapUi.region = "";
        document.querySelectorAll(".region-btn").forEach((b) => b.classList.toggle("on", b.dataset.region === ""));
      }
    });
  svg.call(zoom).on("dblclick.zoom", null);

  const countries = g.selectAll("path")
    .data(world.features)
    .join("path")
    .attr("class", "country")
    .attr("d", path);

  // 바다(빈 곳) 누르면 선택 해제
  svg.on("click", (e) => { if (e.target.tagName === "svg") location.hash = "#/map"; });

  /* 현재 필터 기준 아티스트와 나라별 집계 */
  let byCountry = new Map();
  function compute() {
    const list = mapUi.genre ? artistsIn(mapUi.genre, true) : state.artists;
    byCountry = d3.group(list.filter((a) => a.country), (a) => a.country);
  }

  function paint() {
    countries
      .attr("fill", (d) => mapColor(byCountry.get(d.id)?.length || 0))
      .classed("has", (d) => byCountry.has(d.id))
      .classed("sel", (d) => d.id === selected);
    // 선택한 나라는 맨 위로 (테두리가 가려지지 않게)
    countries.filter((d) => d.id === selected).raise();

    const max = d3.max([...byCountry.values()], (v) => v.length) || 0;
    const used = MAP_BINS.filter((b) => b <= Math.max(max, 1)).length;
    $("m-legend").innerHTML = `
      <span class="lg-title">아티스트 수</span>
      ${MAP_COLORS.slice(0, used).map((c, i) => `<span class="lg-item"><i style="background:${c}"></i>${binLabel(i)}</span>`).join("")}
      <span class="lg-item"><i style="background:${MAP_EMPTY}"></i>없음</span>`;
  }

  /* 오른쪽: 나라 목록 또는 선택한 나라의 아티스트 */
  function drawSide() {
    const side = $("m-side");
    const total = d3.sum([...byCountry.values()], (v) => v.length);

    if (!selected) {
      const rows = [...byCountry.entries()].sort((a, b) => b[1].length - a[1].length || countryName(a[0]).localeCompare(countryName(b[0]), "ko"));
      side.innerHTML = `
        <h2 class="side-title">나라별 <small>${rows.length}개국 · ${total}팀</small></h2>
        ${rows.length ? `<ol class="country-list">${rows.map(([c, list]) => `
          <li><a href="#/map/${c}">
            <span class="flag">${flag(c)}</span>
            <span class="cname">${esc(countryName(c))}</span>
            <span class="bar"><i style="width:${(list.length / rows[0][1].length) * 100}%;background:${mapColor(list.length)}"></i></span>
            <span class="num">${list.length}</span>
          </a></li>`).join("")}</ol>`
        : `<p class="hint">이 장르에 나라가 입력된 아티스트가 아직 없어요.</p>`}`;
      return;
    }

    const list = byCountry.get(selected) || [];
    // 대표 장르(첫 번째 장르)로 묶기
    const groups = d3.groups(list, (a) => a.genres?.[0] || "")
      .sort((a, b) => b[1].length - a[1].length);
    side.innerHTML = `
      <a class="back" href="#/map">← 전체 나라</a>
      <h2 class="side-title">${flag(selected)} ${esc(countryName(selected))} <small>${list.length}팀</small></h2>
      ${list.length ? groups.map(([gid, arr]) => `
        <div class="side-group">
          <div class="mini-title">${gid ? `<a href="#/genre/${esc(gid)}">${esc(state.genres.get(gid)?.name || gid)}</a>` : "장르 미지정"}</div>
          ${arr.sort((a, b) => (a.debut || 9999) - (b.debut || 9999)).map((a) => `
            <button class="side-artist" data-artist="${esc(a.id)}">
              ${avatar(a, "avatar xs")}
              <span>${esc(a.name)}</span>
              <small>${a.debut || ""}</small>
            </button>`).join("")}
        </div>`).join("")
      : `<p class="hint">${mapUi.genre ? "이 장르에는 " : ""}이 나라의 아티스트가 아직 없어요.</p>`}`;
  }

  /* 선택한 나라로 확대 */
  function focus(animate = true) {
    const feats = world.features.filter((f) => f.id === selected);
    let t = d3.zoomIdentity;
    if (feats.length) {
      const [[x0, y0], [x1, y1]] = path.bounds({ type: "FeatureCollection", features: feats });
      const k = Math.min(6, 0.7 / Math.max((x1 - x0) / W, (y1 - y0) / H));
      if (k > 1.2) t = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    }
    (animate ? svg.transition().duration(650) : svg).call(zoom.transform, t);
  }

  /* 마우스 올리면 이름과 수 */
  const tip = $("m-tip");
  countries
    .on("mousemove", (e, d) => {
      const n = byCountry.get(d.id)?.length || 0;
      tip.hidden = false;
      tip.innerHTML = `<b>${flag(d.id)} ${esc(countryName(d.id))}</b><span>${n ? `${n}팀` : "아직 없음"}</span>`;
      const box = $("world").parentElement.getBoundingClientRect();
      const x = e.clientX - box.left, y = e.clientY - box.top;
      tip.style.left = `${Math.min(x + 14, box.width - tip.offsetWidth - 8)}px`;
      tip.style.top = `${Math.max(y - tip.offsetHeight - 10, 8)}px`;
    })
    .on("mouseleave", () => { tip.hidden = true; })
    .on("click", (e, d) => {
      e.stopPropagation();
      location.hash = d.id === selected ? "#/map" : `#/map/${d.id}`;
    });

  $("m-in").onclick = () => svg.transition().call(zoom.scaleBy, 1.6);
  $("m-out").onclick = () => svg.transition().call(zoom.scaleBy, 1 / 1.6);
  /* 대륙 확대: 경계 상자를 지도 좌표로 바꿔서 그 영역에 맞춤 */
  function regionTransform(id) {
    const r = REGIONS.find((x) => x.id === id);
    if (!r || !r.box) return d3.zoomIdentity;
    const [w, s, e, n] = r.box;
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const lon = w + ((e - w) * i) / 20, lat = s + ((n - s) * i) / 20;
      pts.push([lon, s], [lon, n], [w, lat], [e, lat]);
    }
    const xy = pts.map((p) => projection(p)).filter(Boolean);
    const [x0, x1] = d3.extent(xy, (p) => p[0]);
    const [y0, y1] = d3.extent(xy, (p) => p[1]);
    const k = Math.min(12, 0.95 / Math.max((x1 - x0) / W, (y1 - y0) / H));
    return d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  }
  function showRegion(id, animate = true) {
    mapUi.region = id;
    document.querySelectorAll(".region-btn").forEach((b) => b.classList.toggle("on", b.dataset.region === id));
    (animate ? svg.transition().duration(650).ease(d3.easeCubicInOut) : svg).call(zoom.transform, regionTransform(id));
  }
  $("m-regions").onclick = (e) => {
    const b = e.target.closest("[data-region]");
    if (!b) return;
    if (selected) { mapUi.region = b.dataset.region; location.hash = "#/map"; return; } // 나라 선택을 풀고 그 대륙으로
    showRegion(b.dataset.region);
  };

  $("m-reset").onclick = () => showRegion("");
  $("m-genre").onchange = (e) => { mapUi.genre = e.target.value; compute(); paint(); drawSide(); };

  compute();
  paint();
  drawSide();
  document.querySelectorAll(".region-btn").forEach((b) => b.classList.toggle("on", b.dataset.region === mapUi.region));
  if (selected) focus(false);
  else if (mapUi.region) showRegion(mapUi.region, false);
}
