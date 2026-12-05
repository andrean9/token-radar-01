"use strict";
/* Token Radar v6.1 dashboard engine.
   Recomputes the two-stage model client-side from board.json + validation.json
   (the single source of truth, written by main.ts). No network beyond the two
   local JSON files. Formulas replicate main.ts exactly (same quantile, same
   hazard bands, same farm economics) so the scenario controls are real. */
const $ = (s) => document.querySelector(s);
const usd = (n) => n == null || !isFinite(n) ? "n/a" :
  Math.abs(n) >= 1e9 ? "$" + (n / 1e9).toFixed(2) + "B" :
  Math.abs(n) >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" :
  Math.abs(n) >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + n.toFixed(0);
const usdFull = (n) => n == null || !isFinite(n) ? "n/a" : "$" + Math.round(n).toLocaleString("en-US");
const pct = (x, d = 1) => x == null || !isFinite(x) ? "n/a" : (x * 100).toFixed(d) + "%";
const num = (x, d = 4) => x == null || !isFinite(x) ? "n/a" : x.toFixed(d);
const quant = (a, q) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

let ROWS = [], VAL = null;
let scen = { dep: 6000, drop: 0.07, hor: 12, yld: 0.08, dil: null }; // dil null = computed
let sortKey = "rank", sortDir = 1;

/* --- model replication (main.ts: hazardPLaunch / logSurv / bandOverlaps) --- */
function logS(age, zLn, zChg) {
  const a = VAL.stage2.alpha, b = VAL.stage2.beta;
  const ov0 = Math.max(0, Math.min(age, 52)), ov1 = Math.max(0, age - 52);
  let s = 0;
  for (const [j, ov] of [ [0, ov0], [1, ov1] ]) {
    const eta = a[j] + b[0] * zLn + b[1] * zChg;
    s += ov * -Math.log1p(Math.exp(eta));
  }
  return s;
}
function pLaunch(row, hor) {
  const s2 = VAL.stage2;
  const zLn = (Math.log(row.tvl_usd / 1e8) - s2.mu_lntvl) / s2.sd_lntvl;
  const zChg = (row.change_7d_pct - s2.mu_chg) / s2.sd_chg;
  return 1 - Math.exp(logS(row.age_weeks + hor, zLn, zChg) - logS(row.age_weeks, zLn, zChg));
}
function dilutionAt(hor) {
  const g = ROWS.map((r) => r.change_7d_pct / 100);
  const lo = quant(g, 0.05), hi = quant(g, 0.95);
  const d = g.map((x) => (1 + Math.min(Math.max(x, lo), hi)) ** hor - 1);
  return mean(d.map((x) => 1 / (1 + x)));
}
function farmEcon(row, sc) {
  const p = pLaunch(row, sc.hor);
  const dil = sc.dil === null ? dilutionAt(sc.hor) : sc.dil;
  const ev = p * row.tvl_usd * row.multiple * row.haircut;
  const air = ev * sc.drop * sc.dep / (row.tvl_usd + sc.dep);
  const by = sc.dep * sc.yld * sc.hor / 52;
  const oc = sc.dep * VAL.farm.scenario.tbill_apy * sc.hor / 52;
  const gas = row.farm_gas_usd, hrs = row.farm_hours;
  const netAdj = p * dil * air + by - gas - oc;
  const netAdjAir = p * dil * air - gas - oc;
  const netLaunch = air + by - gas - oc;
  return { p, dil, ev, air, by, oc, gas, hrs,
    adjH: netAdj / hrs, adjAirH: netAdjAir / hrs, launchH: netLaunch / hrs,
    netAdj, netAdjAir, netLaunch };
}
function verdict(adjH, risk) {
  if (adjH >= 25 && risk < 0) return "FARM";
  if (adjH < 0 || (adjH < 25 && risk >= 0)) return "SKIP";
  return "MARGINAL";
}
function recompute(sc) {
  return ROWS.map((r) => ({ row: r, e: farmEcon(r, sc), v: verdict(farmEcon(r, sc).adjH, r.farm_risk) }));
}

/* --- rendering --- */
function integrity() {
  const checks = [];
  const rows = ROWS;
  checks.push(["rows 198/198", rows.length === 198]);
  checks.push(["ranks 1..198 monotonic", rows.every((r, i) => r.rank === i + 1) &&
    rows.every((r, i) => i === 0 || r.implied_value_usd <= rows[i - 1].implied_value_usd)]);
  const c = { ranked_watchlist: 0, ranked_early: 0, ranked_parent: 0 };
  rows.forEach((r) => c[r.cohort]++);
  checks.push(["cohorts 40/138/20", c.ranked_watchlist === 40 && c.ranked_early === 138 && c.ranked_parent === 20]);
  const tot = rows.reduce((s, r) => s + r.implied_value_usd, 0);
  checks.push(["board total matches validation.json", Math.abs(tot - VAL.board_at_0_50.total_usd) < 200]);
  let finite = true, stepsOk = true;
  for (const r of rows) {
    for (const k of ["implied_value_usd", "p_launch_12w", "farm_net_hour_adjusted_usd"]) if (!isFinite(r[k])) finite = false;
    if (!r.farm_steps || r.farm_steps.length < 3 || r.farm_steps.length > 12) stepsOk = false;
  }
  checks.push(["no NaN/Infinity in farm columns", finite]);
  checks.push(["farm_steps 3–12 per row", stepsOk]);
  const base = recompute({ dep: 6000, drop: 0.07, hor: 12, yld: 0.08, dil: null });
  const vc = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  base.forEach((x) => vc[x.v]++);
  const vd = VAL.farm.verdicts_default;
  checks.push([`recompute reproduces base verdicts ${vc.FARM}/${vc.MARGINAL}/${vc.SKIP} (expected ${vd.FARM}/${vd.MARGINAL}/${vd.SKIP})`,
    vc.FARM === vd.FARM && vc.MARGINAL === vd.MARGINAL && vc.SKIP === vd.SKIP]);
  const el = $("#integ-status");
  el.innerHTML = checks.map(([t, ok]) => `<span class="${ok ? "ok" : "bad"}">${ok ? "✓" : "✗"} ${t}</span>`).join(" · ");
  console.log("[integrity]", checks.map(([t, ok]) => `${ok ? "PASS" : "FAIL"}: ${t}`).join("\n"));
  return checks.every(([, ok]) => ok);
}

function renderCounts() {
  const rec = recompute(scen);
  const vc = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  rec.forEach((x) => vc[x.v]++);
  $("#sc-counts").innerHTML = `<span class="f">FARM ${vc.FARM}</span> &middot; <span class="m">MARGINAL ${vc.MARGINAL}</span> &middot; <span class="s">SKIP ${vc.SKIP}</span>`;
  return rec;
}

function renderBoard() {
  const rec = renderCounts();
  const q = ($("#f-q").value || "").toLowerCase();
  const fv = $("#f-verdict").value, fc = $("#f-cohort").value;
  const bySlug = new Map(rec.map((x) => [x.row.slug, x]));
  let list = rec.filter(({ row: r, v }) =>
    (!q || r.name.toLowerCase().includes(q) || r.slug.includes(q)) &&
    (!fv || v === fv) && (!fc || r.cohort === fc));
  const k = sortKey;
  const valOf = (it, kk) => {
    if (kk === "farm_verdict") return it.v;
    if (kk === "farm_net_hour_adjusted_usd") return it.e.adjH;
    if (kk === "farm_net_hour_if_launch_usd") return it.e.launchH;
    return it.row[kk];
  };
  list.sort((a, b) => {
    const x = valOf(a, k), y = valOf(b, k);
    return (typeof x === "string" ? x.localeCompare(y) : x - y) * sortDir;
  });
  $("#board-body").innerHTML = list.map(({ row: r, e, v }) =>
    `<tr data-slug="${r.slug}"><td>${r.rank}</td><td>${r.name}</td><td>${r.category}</td>` +
    `<td>${r.cohort.replace("ranked_", "")}</td><td>${usd(r.tvl_usd)}</td><td>${usd(r.implied_value_usd)}</td>` +
    `<td>${pct(pLaunch(r, 12))}</td><td>${num(r.multiple, 3)}</td>` +
    `<td class="verdict ${v}">${v}</td><td>${e.adjH.toFixed(2)}</td><td>${e.launchH.toFixed(2)}</td></tr>`).join("");
  document.querySelectorAll("#board-body tr").forEach((tr) =>
    tr.addEventListener("click", () => openDrawer(tr.dataset.slug)));
}

function nearestPeers(row) {
  return ROWS.filter((r) => r.slug !== row.slug && r.category === row.category)
    .map((r) => ({ r, d: Math.abs(Math.log(r.tvl_usd) - Math.log(row.tvl_usd)) }))
    .sort((a, b) => a.d - b.d).slice(0, 8).map((x) => x.r);
}

function openDrawer(slug) {
  const row = ROWS.find((r) => r.slug === slug);
  if (!row) return;
  const e = farmEcon(row, scen);
  const s2 = VAL.stage2;
  const zLn = (Math.log(row.tvl_usd / 1e8) - s2.mu_lntvl) / s2.sd_lntvl;
  const zChg = (row.change_7d_pct - s2.mu_chg) / s2.sd_chg;
  const peers = nearestPeers(row);
  const sensRows = [
    ["Deposit", [3000, 6000, 12000], (v) => ({ ...scen, dep: v }), (v) => "$" + v.toLocaleString()],
    ["Drop share", [0.035, 0.07, 0.14], (v) => ({ ...scen, drop: v }), (v) => pct(v, 1)],
    ["Base yield", [0.04, 0.08, 0.12], (v) => ({ ...scen, yld: v }), (v) => pct(v, 0)],
    ["Horizon", [6, 12, 26], (v) => ({ ...scen, hor: v, dil: null }), (v) => v + "w"],
  ];
  const sens = sensRows.map(([label, vals, mk, fmt]) =>
    `<tr><td>${label}</td>${vals.map((v) => {
      const ee = farmEcon(row, mk(v));
      const vv = verdict(ee.adjH, row.farm_risk);
      const cur = (label === "Deposit" && v === scen.dep) || (label === "Drop share" && v === scen.drop) ||
        (label === "Base yield" && v === scen.yld) || (label === "Horizon" && v === scen.hor);
      return `<td class="${cur ? "ok" : ""}">${fmt(v)}: ${ee.adjH.toFixed(1)} (${vv})</td>`;
    }).join("")}</tr>`).join("");
  $("#drawer-body").innerHTML =
    `<h2>${row.name}</h2><p class="note">${row.slug} · ${row.category} · ${row.cohort.replace("ranked_", "")} · rank #${row.rank}</p>` +
    `<dl class="kv">
      <dt>Implied value</dt><dd>${usdFull(row.implied_value_usd)} (whole dollars, board.json)</dd>
      <dt>TVL</dt><dd>${usdFull(row.tvl_usd)}</dd>
      <dt>Age</dt><dd>${num(row.age_weeks, 1)} weeks since listing (median-imputed if missing)</dd>
      <dt>change_7d</dt><dd>${num(row.change_7d_pct, 2)}% per week (percent units)</dd>
      <dt>Multiple</dt><dd>${num(row.multiple, 6)} = exp(&mu;+&sigma;&sup2;/2)</dd>
      <dt>p(launch ${scen.hor}w)</dt><dd>${pct(e.p, 2)} (current scenario)</dd>
      <dt>Haircut</dt><dd>${row.haircut} ${row.cohort === "ranked_parent" ? "(parent — 0.50 neutrality assumption)" : ""}</dd>
      <dt>FarmRisk</dt><dd>${num(row.farm_risk, 3)} (threshold 0; below = safer)</dd>
      <dt>Net/h adjusted</dt><dd>$${e.adjH.toFixed(2)} — verdict <b>${verdict(e.adjH, row.farm_risk)}</b></dd>
      <dt>Net/h if launch</dt><dd>$${e.launchH.toFixed(2)}</dd>
      <dt>Net/h adj. (airdrop-only)</dt><dd>$${e.adjAirH.toFixed(2)}</dd>
      <dt>Gas / hours</dt><dd>${usdFull(e.gas)} / ${num(e.hrs, 1)} h</dd>
      <dt>Breakeven drop share</dt><dd>${row.farm_breakeven_drop_share == null ? "n/a" : pct(row.farm_breakeven_drop_share, 1)} (default scenario; &le;0 means base yield alone clears the hurdle)</dd>
      <dt>No-launch outcome</dt><dd>${usdFull(row.farm_expected_loss_no_launch_usd)} (default scenario; negative = expected loss)</dd>
    </dl>` +
    `<h3>Formula breakdown (full precision)</h3><p class="note">E[MC] = p(launch) &times; TVL &times; multiple &times; haircut = ${num(e.p, 6)} &times; ${usdFull(row.tvl_usd)} &times; ${num(row.multiple, 6)} &times; ${row.haircut} = ${usdFull(e.ev)}.<br>` +
    `Hazard: &eta;<sub>band0</sub> = ${num(s2.alpha[0], 4)} + ${num(s2.beta[0], 4)}&times;${num(zLn, 4)} + ${num(s2.beta[1], 4)}&times;${num(zChg, 4)} = ${num(s2.alpha[0] + s2.beta[0] * zLn + s2.beta[1] * zChg, 4)}; ` +
    `&eta;<sub>band1</sub> = ${num(s2.alpha[1] + s2.beta[0] * zLn + s2.beta[1] * zChg, 4)}. ` +
    `Airdrop (if launch) = ${usdFull(e.air)}; base yield = ${usdFull(e.by)}; opportunity cost = ${usdFull(e.oc)}; dilution factor = ${num(e.dil, 4)}.</p>` +
    `<h3>8 nearest peers (same category, closest ln TVL)</h3><table><thead><tr><th>Protocol</th><th>TVL</th><th>Implied</th><th>p(12w)</th><th>Verdict</th></tr></thead><tbody>` +
    peers.map((p) => { const pe = farmEcon(p, scen);
      return `<tr><td>${p.name}</td><td>${usd(p.tvl_usd)}</td><td>${usd(p.implied_value_usd)}</td><td>${pct(pLaunch(p, 12))}</td><td>${verdict(pe.adjH, p.farm_risk)}</td></tr>`; }).join("") +
    `</tbody></table>` +
    `<h3>Sensitivity — Net/h adjusted (one change at a time)</h3><table><tbody>${sens}</tbody></table>` +
    `<h3>Farm steps</h3><ol class="steps">${row.farm_steps.map((s) => `<li>${s}</li>`).join("")}</ol>` +
    `<p class="note">Assumptions behind this drawer: deposit $${scen.dep.toLocaleString()}, drop ${pct(scen.drop, 1)}, horizon ${scen.hor}w, base yield ${pct(scen.yld, 0)}, T-bill 4%, hurdle $25/h. FarmRisk omits withdrawal friction, contract risk and concentration (no snapshot data) — the verdict is conditional on those being average.</p>`;
  $("#drawer").hidden = false;
  if (location.hash !== "#p=" + slug) history.replaceState(null, "", "#p=" + slug);
}
function closeDrawer() { $("#drawer").hidden = true; history.replaceState(null, "", location.pathname + location.search); }

/* --- events --- */
function bind() {
  const upd = (key, val, fmt) => { scen[key] = val; scen.dil = null;
    $(`#sc-${key}-v`).textContent = fmt(val);
    document.querySelectorAll(".presets button").forEach((b) => b.classList.remove("on")); renderBoard(); };
  $("#sc-dep").addEventListener("input", (e) => upd("dep", +e.target.value, (v) => "$" + v.toLocaleString()));
  $("#sc-drop").addEventListener("input", (e) => upd("drop", +e.target.value / 100, (v) => (v * 100).toFixed(1) + "%"));
  $("#sc-hor").addEventListener("input", (e) => upd("hor", +e.target.value, (v) => v + " weeks"));
  $("#sc-yld").addEventListener("input", (e) => upd("yld", +e.target.value / 100, (v) => (v * 100).toFixed(0) + "% APY"));
  document.querySelectorAll(".presets button").forEach((b) => b.addEventListener("click", () => {
    const p = b.dataset.p;
    const d = VAL.farm.dilution;
    if (p === "bear") { scen = { dep: 6000, drop: 0.035, hor: 12, yld: 0.04, dil: d.factor_p25 }; }
    if (p === "base") { scen = { dep: 6000, drop: 0.07, hor: 12, yld: 0.08, dil: null }; }
    if (p === "bull") { scen = { dep: 6000, drop: 0.14, hor: 12, yld: 0.12, dil: d.factor_p75 }; }
    $("#sc-dep").value = 6000; $("#sc-drop").value = scen.drop * 100; $("#sc-hor").value = 12; $("#sc-yld").value = scen.yld * 100;
    $("#sc-dep-v").textContent = "$6,000"; $("#sc-drop-v").textContent = (scen.drop * 100).toFixed(1) + "%";
    $("#sc-hor-v").textContent = "12 weeks"; $("#sc-yld-v").textContent = (scen.yld * 100).toFixed(0) + "% APY";
    document.querySelectorAll(".presets button").forEach((x) => x.classList.toggle("on", x === b));
    renderBoard();
  }));
  $("#f-q").addEventListener("input", renderBoard);
  $("#f-verdict").addEventListener("change", renderBoard);
  $("#f-cohort").addEventListener("change", renderBoard);
  document.querySelectorAll("#board thead th").forEach((th) => th.addEventListener("click", () => {
    const k = th.dataset.k;
    if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = 1; }
    renderBoard();
  }));
  $("#drawer-x").addEventListener("click", closeDrawer);
  window.addEventListener("hashchange", route);
}
function route() {
  const m = location.hash.match(/#p=([\w.-]+)/);
  if (m) openDrawer(m[1]);
  else if (location.hash.length > 1) {
    // Section deep-links (#board-sec, #validation, ...): scroll AFTER the
    // board renders, otherwise the fragment jump lands before the table
    // exists and the viewport can end up blank (headless Chrome).
    try { const el = document.querySelector(location.hash); if (el) el.scrollIntoView(); } catch (e) { /* bad hash: ignore */ }
  }
}

/* --- init --- */
Promise.all([fetch("../board.json").then((r) => r.json()), fetch("../validation.json").then((r) => r.json())])
  .then(([board, val]) => {
    ROWS = board.rows; VAL = val;
    bind();
    integrity();
    renderBoard();
    route();
  })
  .catch((err) => {
    $("#board-body").innerHTML = `<tr><td colspan="11">Failed to load board.json / validation.json: ${err}. Serve this folder over HTTP.</td></tr>`;
    $("#integ-status").textContent = "failed to load data";
  });
