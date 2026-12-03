// Builds the HTML evidence report from .evidence/. Raw output comes from tests.json and smoke.json;
// the agent contributes only the links and verdicts in mapping.json.
//   node render.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, "config.json"), "utf8"));
let ROOT;
try {
  ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  ROOT = process.cwd();
}
const OUT = path.join(ROOT, ".evidence");
const read = (name, fallback) => (fs.existsSync(path.join(OUT, name)) ? JSON.parse(fs.readFileSync(path.join(OUT, name), "utf8")) : fallback);

const mapping = read("mapping.json", null);
if (!mapping) {
  console.log("No .evidence/mapping.json yet: write the requirement links and verdicts first.");
  process.exit(1);
}
const tests = read("tests.json", { tests: [] });
const smoke = read("smoke.json", { scenarios: [] });
const meta = read("meta.json", {});

const VERDICTS = ["matches", "mismatch", "no expectation", "not run"];
const NO_EXPECTATION = /no expectation/i;
const warnings = [];

// ---------- check mapping against the raw output ----------

const findTest = (ref) =>
  tests.tests.find((t) => t.title === ref.title && (!ref.file || t.file === ref.file || t.file.endsWith(ref.file))) ??
  tests.tests.find((t) => t.fullName === ref.title);

// A test file that starts a database (or anything listed in integrationMarkers) is an integration test.
const kinds = new Map();
function kindOf(file) {
  if (!kinds.has(file)) {
    let src = "";
    try {
      src = fs.readFileSync(path.join(ROOT, file), "utf8");
    } catch {}
    kinds.set(file, (config.integrationMarkers ?? []).some((m) => src.includes(m)) ? "integration" : "unit");
  }
  return kinds.get(file);
}

const scenarioById = new Map(smoke.scenarios.map((s) => [s.id, s]));
const used = new Set();
const requirements = mapping.requirements ?? [];

for (const r of requirements) {
  r.testRefs = (r.tests ?? []).map((ref) => {
    const found = findTest(ref);
    if (!found) warnings.push(`${r.id}: test "${ref.title}" is not in the run`);
    return { ...ref, found, kind: found ? (found.kind ?? kindOf(found.file)) : kindOf(ref.file ?? "") };
  });
  r.smokeRefs = (r.smoke ?? []).map((ref) => {
    const s = scenarioById.get(ref.scenario);
    const text = s?.expectations?.[ref.expectation - 1];
    if (!s) warnings.push(`${r.id}: scenario ${ref.scenario} is not in smoke.json`);
    else if (!text) warnings.push(`${r.id}: ${ref.scenario} has no expectation #${ref.expectation}`);
    else {
      used.add(`${ref.scenario}#${ref.expectation}`);
      if (NO_EXPECTATION.test(text) && ref.verdict !== "no expectation")
        warnings.push(`${r.id}: ${ref.scenario} #${ref.expectation} says "no expectation", but the verdict is "${ref.verdict}"`);
    }
    if (!VERDICTS.includes(ref.verdict)) warnings.push(`${r.id}: unknown verdict "${ref.verdict}"`);
    return { ...ref, s, text };
  });
}
const unmapped = [];
for (const s of smoke.scenarios)
  (s.expectations ?? []).forEach((e, i) => {
    if (!used.has(`${s.id}#${i + 1}`)) unmapped.push({ scenario: s.id, expectation: i + 1, text: e });
  });
for (const u of unmapped) warnings.push(`expectation ${u.scenario} #${u.expectation} is not linked to any requirement`);

function statusOf(r) {
  const t = r.testRefs;
  const k = r.smokeRefs;
  if (t.some((x) => !x.found || x.found.status === "failed") || k.some((x) => x.verdict === "mismatch")) return "failing";
  if (!t.length && !k.length) return "uncovered";
  if (k.some((x) => x.verdict === "no expectation")) return "question";
  if (t.some((x) => x.found.status !== "passed") || k.some((x) => x.verdict === "not run")) return "partial";
  return "verified";
}
const STATUS = {
  verified: { label: "Verified", mark: "✓" },
  failing: { label: "Failing", mark: "✕" },
  uncovered: { label: "Not covered", mark: "○" },
  question: { label: "Open question", mark: "?" },
  partial: { label: "Partly verified", mark: "◐" },
};
for (const r of requirements) r.status = statusOf(r);

// ---------- HTML helpers ----------

const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
// Requirement text comes from a Markdown spec: `code` spans become <code>.
const md = (v) => esc(v).replace(/`([^`]+)`/g, "<code>$1</code>");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function editorHref(file, line) {
  const abs = path.join(ROOT, file);
  return config.editorLink.replace("{abs}", abs).replace("{path}", file).replace("{line}", line ?? 1);
}

function ms(d) {
  if (d == null) return "";
  if (d < 1) return "<1 ms";
  if (d < 1000) return `${Math.round(d)} ms`;
  return `${(d / 1000).toFixed(1)} s`;
}

function time(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? "" : d.toTimeString().slice(0, 8);
}

const collected = new Date(meta.collectedAt ?? Date.now());
const collectedText = collected.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// The expectation line names its requirements ("R1, R4: …"); inside a requirement row that prefix is noise.
const stripTags = (text) => String(text ?? "").replace(/^\s*R\d+(\s*,\s*R\d+)*\s*:\s*/, "");

function testItem(ref) {
  const t = ref.found;
  if (!t)
    return `<li class="test missing"><span class="res" aria-label="missing">✕</span><span class="tname">${esc(ref.title)}<span class="why">not found in the test run</span></span><span class="loc">${esc(ref.file ?? "")}</span><span class="dur"></span></li>`;
  const describe = t.fullName && t.fullName !== t.title && t.fullName.endsWith(t.title) ? t.fullName.slice(0, -t.title.length).trim() : "";
  const notRun = t.status !== "passed" && t.status !== "failed";
  const res = t.status === "passed" ? ["pass", "✓", "passed"] : t.status === "failed" ? ["fail", "✕", "failed"] : ["warn", "↓", "not run"];
  const why = t.failure
    ? `<span class="why">${esc(t.failure)}</span>`
    : notRun
      ? `<span class="why warn">Not run${t.notRunReason ? `: ${esc(t.notRunReason)}` : ""}</span>`
      : "";
  // The line the test runner printed for this test: proof that it ran, copied from .evidence/tests.txt.
  const proof = t.runLine ? `<code class="runline" title="Line from the test run output">${esc(t.runLine)}</code>` : "";
  return `<li class="test ${res[0]}">
    <span class="res" aria-label="${res[2]}">${res[1]}</span>
    <span class="tname">${describe ? `<span class="describe">${esc(describe)}</span>` : ""}${esc(t.title)}${why}${proof}</span>
    <a class="loc" href="${esc(editorHref(t.file, t.line))}" title="Open in editor">${esc(path.basename(t.file))}:${esc(t.line ?? "?")}</a>
    <span class="dur">${notRun ? "" : ms(t.duration)}</span>
  </li>`;
}

function logLine(rawLine) {
  let p;
  try {
    p = JSON.parse(rawLine);
  } catch {
    return `<div class="log"><span class="ts"></span><span class="msg">${esc(rawLine)}</span></div>`;
  }
  let body;
  if (p.msg === "incoming request" && p.req) body = `<b>${esc(p.req.method)}</b> ${esc(decodeURIComponent(p.req.url.replace(/\+/g, " ")))}`;
  else if (p.msg === "request completed" && p.res) body = `<b>${esc(p.res.statusCode)}</b> in ${Math.round(p.responseTime ?? 0)} ms`;
  else if (p.sql) body = `<b>sql</b> ${esc(p.sql)}${p.params?.length ? ` <span class="params">params ${esc(JSON.stringify(p.params))}</span>` : ""}`;
  else body = `<b>${esc(p.msg ?? "")}</b> ${esc(JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !["level", "time", "pid", "hostname", "msg"].includes(k)))))}`;
  const kind = p.msg === "incoming request" ? "in" : p.msg === "request completed" ? "out" : p.sql ? "sql" : "";
  return `<div class="log ${kind}"><span class="ts">${time(p.time)}</span><span class="msg">${body}</span></div>`;
}

function responseBody(s) {
  const rows = s.json;
  const flat = Array.isArray(rows) && rows.length && rows.every((r) => r && typeof r === "object" && !Array.isArray(r) && Object.values(r).every((v) => v === null || typeof v !== "object"));
  if (flat) {
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return `<div class="rtable-wrap"><table class="rtable"><thead><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${keys.map((k) => `<td>${esc(r[k])}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div>
      <details class="raw"><summary>Raw body</summary><pre>${esc(s.body)}</pre></details>`;
  }
  if (Array.isArray(rows) && !rows.length) return `<p class="empty">Empty array</p>`;
  return `<pre>${esc(rows ? JSON.stringify(rows, null, 2) : s.body)}</pre>`;
}

const VERDICT_VIEW = { matches: ["pass", "✓", "Matches"], mismatch: ["fail", "✕", "Mismatch"], "no expectation": ["warn", "?", "No expectation"], "not run": ["skip", "–", "Not run"] };
const verdictView = (verdict) => VERDICT_VIEW[verdict] ?? ["skip", "–", verdict];

// One item per request: a scenario may check several expectations against the same response.
function smokeItem(refs) {
  const s = refs[0].s;
  if (!s) return `<li class="smoke fail"><span class="res">✕</span><div class="sbody"><p>Scenario ${esc(refs[0].scenario)} is missing from the smoke run.</p></div></li>`;
  const worst = ["mismatch", "no expectation", "not run"].map((v) => refs.find((x) => x.verdict === v)).find(Boolean) ?? refs[0];
  const v = verdictView(worst.verdict);
  const url = (s.url ?? "").replace(/\{\{baseUrl\}\}/, "");
  const reqLine = `${s.method ?? "GET"} ${decodeURIComponent(url)}`;
  const checks = refs
    .map((ref) => {
      const cv = verdictView(ref.verdict);
      return `<div class="chk ${cv[0]}"><span class="cverdict">${esc(cv[2])}</span><dl>
        <dt>Expected</dt><dd>${esc(stripTags(ref.text))}</dd>
        <dt>Observed</dt><dd>${esc(ref.reason ?? "")}</dd>
      </dl></div>`;
    })
    .join("");
  return `<li class="smoke ${v[0]}">
    <span class="res" aria-label="${esc(v[2])}">${v[1]}</span>
    <div class="sbody">
      <div class="shead"><code class="reqline">${esc(reqLine)}</code><span class="http">${esc(s.status ?? "")}</span><span class="sid">${esc(s.id)}</span></div>
      ${checks}
      ${
        !s.statusLine && !s.error
          ? `<p class="why warn">Not run${smoke.error ? `: ${esc(smoke.error.split("\n")[0])}` : ""}</p>`
          : s.error
          ? `<p class="error">${esc(s.error)}</p>`
          : `<details class="raw-block"><summary>Request, response and log</summary>
        <h5>Request</h5><pre>${esc(s.curl)}</pre>
        <h5>Response <span class="muted">${esc(s.statusLine)}</span></h5>${responseBody(s)}
        <h5>Log lines for this request${s.logComplete === false ? ` <span class="muted">(end of request not found in the log)</span>` : ""}</h5>
        <div class="logs">${(s.log ?? []).map(logLine).join("")}</div>
      </details>`
      }
    </div>
  </li>`;
}

function kindBlock(title, items, n, emptyText) {
  if (!items.length) return `<section class="kind empty"><h4>${title}<span class="count">${emptyText}</span></h4></section>`;
  return `<section class="kind">
    <h4>${title}<span class="count">${n}</span></h4>
    <ul class="items">${items.join("")}</ul>
  </section>`;
}

function countCell(n, refs) {
  if (!n) return `<span class="n zero" aria-label="none">—</span>`;
  const bad = refs.some((x) => (x.found ? x.found.status === "failed" : x.verdict ? x.verdict === "mismatch" : true));
  const notRun = refs.some((x) => (x.found ? x.found.status !== "passed" : x.verdict === "not run"));
  return `<span class="n${bad ? " bad" : notRun ? " warn" : ""}">${n}</span>`;
}

function requirementRow(r) {
  const unit = r.testRefs.filter((x) => x.kind === "unit");
  const integ = r.testRefs.filter((x) => x.kind === "integration");
  const st = STATUS[r.status];
  const byScenario = new Map();
  for (const ref of r.smokeRefs) byScenario.set(ref.scenario, [...(byScenario.get(ref.scenario) ?? []), ref]);
  const checksLabel = `${plural(byScenario.size, "request")}, ${plural(r.smokeRefs.length, "check")}`;
  return `<div class="req ${r.status}" id="${esc(r.id)}" data-status="${r.status}">
    <button class="rowhead" type="button" aria-expanded="false" aria-controls="${esc(r.id)}-body">
      <span class="chev" aria-hidden="true"></span>
      <span class="rid">${esc(r.id)}</span>
      <span class="rtext">${md(r.text)}</span>
      <span class="cell" data-label="Unit">${countCell(unit.length, unit)}</span>
      <span class="cell" data-label="Integration">${countCell(integ.length, integ)}</span>
      <span class="cell" data-label="Live smoke">${countCell(byScenario.size, r.smokeRefs)}</span>
      <span class="cell status"><span class="chip ${r.status}">${st.label}</span></span>
    </button>
    <div class="rowbody" id="${esc(r.id)}-body" hidden>
      ${r.status === "uncovered" ? `<p class="finding">No test or smoke check is linked to this requirement.${r.note ? ` ${md(r.note)}` : ""}</p>` : r.note ? `<p class="note">${md(r.note)}</p>` : ""}
      <div class="kinds">
        ${kindBlock("Unit tests", unit.map(testItem), unit.length, "none linked")}
        ${kindBlock("Integration tests", integ.map(testItem), integ.length, "none linked")}
        ${kindBlock("Live smoke", [...byScenario.values()].map(smokeItem), checksLabel, smoke.scenarios.length ? "none linked" : "not run")}
      </div>
    </div>
  </div>`;
}

// ---------- page ----------

const count = (st) => requirements.filter((r) => r.status === st).length;
const verified = count("verified");
const total = requirements.length;
const t = tests;
const smokeChecks = requirements.flatMap((r) => r.smokeRefs);
const uniqueChecks = new Map(smokeChecks.map((x) => [`${x.scenario}#${x.expectation}`, x]));
const smokeMatch = [...uniqueChecks.values()].filter((x) => x.verdict === "matches").length;

const uncommitted = (meta.uncommitted ?? []).filter((f) => !/\s\.(evidence|claude)\//.test(` ${f.slice(3)}`));
const codeState = meta.commit
  ? `<b>${esc(meta.branch ?? "")}</b> at <code>${esc(meta.commit)}</code>${uncommitted.length ? `, <span title="${esc(uncommitted.join("\n"))}">${plural(uncommitted.length, "uncommitted file")}</span>` : ", nothing uncommitted"}`
  : "not a git repository";

const headline =
  total === 0
    ? "No requirements in the mapping"
    : verified === total
      ? `All ${total} requirements verified`
      : `${verified} of ${total} requirements verified`;
const others = ["failing", "uncovered", "question", "partial"].filter(count).map((st) => `${count(st)} ${STATUS[st].label.toLowerCase()}`);

const strip = requirements
  .map((r) => `<a class="seg ${r.status}" href="#${esc(r.id)}" data-open="${esc(r.id)}" title="${esc(`${r.id}: ${STATUS[r.status].label}`)}"><span class="bar"></span><span class="sl">${esc(r.id)}</span></a>`)
  .join("");

const specList = requirements
  .map(
    (r) => `<li class="${r.status}"><a href="#${esc(r.id)}" data-open="${esc(r.id)}"><span class="mark" aria-label="${esc(STATUS[r.status].label)}">${STATUS[r.status].mark}</span><span class="rid">${esc(r.id)}</span><span class="stext">${md(r.text)}</span></a></li>`,
  )
  .join("");

const filters = [
  ["all", "All", total],
  ...["verified", "failing", "uncovered", "question", "partial"].filter(count).map((st) => [st, STATUS[st].label, count(st)]),
]
  .map(([key, label, n], i) => `<button type="button" class="filter" data-filter="${key}" aria-pressed="${i === 0}">${label} <span>${n}</span></button>`)
  .join("");

const notVerified = [...(mapping.notVerified ?? [])];
if (t.error) notVerified.unshift(`Tests: ${t.error}`);
if (smoke.error) notVerified.unshift(`Smoke: ${smoke.error}`);

const smokeRan = smoke.scenarios.filter((s) => s.statusLine).length;
const runRows = [
  t.command ? [`Tests`, t.command, t.exitCode != null ? `exit ${t.exitCode}` : ""] : null,
  ...(t.failedSuites ?? []).map((s) => [`Did not start`, `${s.path}: ${s.error}`, ""]),
  ...(smoke.prepare ?? []).map((p) => [`Smoke database`, p.command, `exit ${p.exitCode}`]),
  smoke.api ? [`API`, smoke.api.command, `pid ${smoke.api.pid}`] : null,
].filter(Boolean);

const ticket = mapping.ticket ?? "report";
const specSource = mapping.sources?.spec;
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(ticket)} spec evidence</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --paper:#fbfbfc;--surface:#ffffff;--panel:#f3f5f8;--ink:#18212c;--ink-2:#5b6675;--ink-3:#8a94a1;--rule:#e1e5ea;--rule-2:#cdd3db;--accent:#2f55b5;
  --ok:#17784a;--ok-bg:#e3f2ea;--bad:#b4261d;--bad-bg:#fbe8e6;--warn:#9a5a00;--warn-bg:#fcefd9;--skip:#6b7480;--skip-bg:#eceff3;
  --sans:"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;--mono:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --paper:#12171d;--surface:#171d24;--panel:#1d242c;--ink:#e6eaef;--ink-2:#a3adb9;--ink-3:#7a8592;--rule:#2a323c;--rule-2:#3a444f;--accent:#8fb0ff;
  --ok:#5cc58f;--ok-bg:#16301f;--bad:#ff8a80;--bad-bg:#3a1c1a;--warn:#f0b35a;--warn-bg:#3a2a12;--skip:#a3adb9;--skip-bg:#252c35;
}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 15px/1.55 var(--sans)}
main{max-width:1080px;margin:0 auto;padding:40px 24px 64px}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
code,pre,.loc,.reqline{font-family:var(--mono)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
.muted{color:var(--ink-3);font-weight:400}

/* header */
.top{display:flex;justify-content:space-between;gap:32px;align-items:flex-end;flex-wrap:wrap;padding-bottom:22px;border-bottom:1px solid var(--rule)}
h1{margin:0;font-size:30px;line-height:1.15;font-weight:600;letter-spacing:-.01em}
h1 .ticket{color:var(--ink-3);font-weight:500;margin-right:10px}
.lede{margin:8px 0 0;color:var(--ink-2)}
.facts{display:grid;grid-template-columns:auto auto;gap:4px 14px;margin:0;font-size:14px}
.facts dt{color:var(--ink-3)}.facts dd{margin:0}
.facts code{font-size:13px}

/* verdict + strip */
.summary{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:36px;align-items:center;padding:28px 0 30px}
.summary h2{margin:0;font-size:24px;font-weight:600;line-height:1.25}
.summary p{margin:6px 0 0;color:var(--ink-2)}
.strip{display:flex;gap:6px}
.seg{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;color:var(--ink-2);font-size:13px;font-weight:500}
.seg:hover{text-decoration:none;color:var(--ink)}
.seg .bar{height:14px;border-radius:3px;background:var(--skip-bg)}
.seg.verified .bar{background:var(--ok)}.seg.failing .bar{background:var(--bad)}.seg.question .bar,.seg.partial .bar{background:var(--warn)}
.seg.uncovered .bar{background:repeating-linear-gradient(-45deg,var(--warn-bg) 0 5px,transparent 5px 9px);box-shadow:inset 0 0 0 1.5px var(--warn)}

/* sections */
section.block{margin-top:34px}
.bhead{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;margin-bottom:12px}
.bhead h2{margin:0;font-size:19px;font-weight:600}
.bhead .src{font-size:13px;color:var(--ink-3)}

/* spec */
ol.spec{list-style:none;margin:0;padding:0;border-top:1px solid var(--rule)}
ol.spec li{border-bottom:1px solid var(--rule)}
ol.spec a{display:grid;grid-template-columns:22px 36px minmax(0,1fr);gap:6px;padding:9px 4px;color:var(--ink)}
ol.spec a:hover{text-decoration:none;background:var(--panel)}
.mark{font-weight:700;text-align:center}
li.verified .mark{color:var(--ok)}li.failing .mark{color:var(--bad)}li.uncovered .mark,li.question .mark,li.partial .mark{color:var(--warn)}
.rid{font-weight:600;color:var(--ink-2);font-variant-numeric:tabular-nums}
.stext{max-width:78ch}
.stext code,.rtext code,.note code,.finding code{font-size:.9em;background:var(--panel);border:1px solid var(--rule);border-radius:4px;padding:0 4px}

/* evidence table */
.tools{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}
.filter,.expand{font:500 13px/1 var(--sans);color:var(--ink-2);background:var(--surface);border:1px solid var(--rule-2);border-radius:999px;padding:7px 12px;cursor:pointer}
.filter span{color:var(--ink-3);margin-left:2px}
.filter[aria-pressed="true"]{background:var(--ink);border-color:var(--ink);color:var(--paper)}.filter[aria-pressed="true"] span{color:inherit;opacity:.7}
.expand{border-radius:6px}
.table{background:var(--surface);border:1px solid var(--rule);border-radius:8px;overflow:hidden}
.thead,.rowhead{display:grid;grid-template-columns:18px 34px minmax(0,1fr) 78px 92px 88px 132px;gap:10px;align-items:center;padding:0 16px}
.thead{font-size:13px;color:var(--ink-3);background:var(--panel);border-bottom:1px solid var(--rule);height:38px}
.thead span:nth-child(n+4){text-align:center}
.req+.req{border-top:1px solid var(--rule)}
.rowhead{width:100%;min-height:54px;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer;padding-top:10px;padding-bottom:10px}
.rowhead:hover{background:var(--panel)}
.chev{width:8px;height:8px;border-right:1.6px solid var(--ink-3);border-bottom:1.6px solid var(--ink-3);transform:rotate(-45deg);transition:transform .15s;margin-left:2px}
.req.open .chev{transform:rotate(45deg)}
.rtext{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink)}
.req.open .rtext{white-space:normal}
.cell{text-align:center;font-variant-numeric:tabular-nums}
.n{font-weight:600}.n.zero{color:var(--ink-3);font-weight:400}.n.bad{color:var(--bad)}.n.warn{color:var(--warn)}
.runline{display:block;margin-top:3px;font-size:12px;line-height:1.45;color:var(--ink-3);overflow-wrap:anywhere}
.why.warn{color:var(--warn)}
.consolesum{display:block;font-size:12.5px;color:var(--ink-3);white-space:pre}
.cell.status{text-align:right}
.chip{display:inline-block;font-size:13px;font-weight:600;padding:3px 10px;border-radius:999px;white-space:nowrap}
.chip.verified{background:var(--ok-bg);color:var(--ok)}.chip.failing{background:var(--bad-bg);color:var(--bad)}
.chip.uncovered,.chip.question,.chip.partial{background:var(--warn-bg);color:var(--warn)}
.req.uncovered{box-shadow:inset 3px 0 0 var(--warn)}.req.failing{box-shadow:inset 3px 0 0 var(--bad)}

.rowbody{padding:4px 16px 18px 78px}
@media (prefers-reduced-motion:no-preference){.req.open .rowbody{animation:reveal .18s ease-out}}
@keyframes reveal{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.finding{margin:4px 0 14px;padding:10px 12px;border-radius:6px;background:var(--warn-bg);color:var(--ink)}
.note{margin:4px 0 14px;color:var(--ink-2)}
.kind{margin-top:14px}
.kind h4{margin:0 0 6px;font-size:14px;font-weight:600;color:var(--ink-2);display:flex;gap:8px;align-items:baseline}
.kind .count{font-weight:500;color:var(--ink-3)}
ul.items{list-style:none;margin:0;padding:0;border:1px solid var(--rule);border-radius:6px}
ul.items>li+li{border-top:1px solid var(--rule)}
.test{display:grid;grid-template-columns:18px minmax(0,1fr) auto 56px;gap:10px;align-items:baseline;padding:7px 12px;font-size:14px}
.res{font-weight:700;text-align:center}
.pass>.res{color:var(--ok)}.fail>.res,.missing>.res{color:var(--bad)}.warn>.res{color:var(--warn)}.skip>.res{color:var(--skip)}
.describe{color:var(--ink-3);margin-right:6px}.describe::after{content:" ›"}
.why{display:block;color:var(--bad);font-size:13px}
.loc{font-size:12.5px;color:var(--accent);white-space:nowrap}
.dur{font-size:12.5px;color:var(--ink-3);text-align:right;font-variant-numeric:tabular-nums}

.smoke{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;padding:10px 12px;font-size:14px}
.shead{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}
.chk{display:grid;grid-template-columns:112px minmax(0,1fr);gap:10px;margin-top:8px}
.cverdict{font-weight:600}
.chk.pass .cverdict{color:var(--ok)}.chk.fail .cverdict{color:var(--bad)}.chk.warn .cverdict{color:var(--warn)}.chk.skip .cverdict{color:var(--skip)}
.chk dl{display:grid;grid-template-columns:72px minmax(0,1fr);gap:2px 10px;margin:0}
.chk dt{color:var(--ink-3)}.chk dd{margin:0}
.kind.empty h4{margin:0}.kind.empty .count{font-weight:400}
.reqline{font-size:13px;background:var(--panel);padding:1px 6px;border-radius:4px;overflow-wrap:anywhere}
.http{font-size:13px;color:var(--ink-2);font-weight:600}
.sid{margin-left:auto;font-size:13px;color:var(--ink-3)}
details summary{cursor:pointer;color:var(--accent);font-size:13px;font-weight:500;margin-top:8px;width:max-content}
.raw-block h5{margin:14px 0 6px;font-size:13px;font-weight:600;color:var(--ink-2)}
pre{margin:0;background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:9px 11px;font-size:12.5px;line-height:1.5;white-space:pre-wrap;word-break:break-word;max-height:280px;overflow:auto}
.rtable-wrap{overflow-x:auto;border:1px solid var(--rule);border-radius:6px}
.rtable{border-collapse:collapse;width:100%;font-size:13px}
.rtable th{background:var(--panel);font-weight:600;color:var(--ink-2);text-align:left;padding:6px 10px;border-bottom:1px solid var(--rule);font-family:var(--mono);font-size:12px}
.rtable td{padding:6px 10px;border-bottom:1px solid var(--rule);font-variant-numeric:tabular-nums}
.rtable tr:last-child td{border-bottom:0}
details.raw summary{margin-top:6px}details.raw pre{margin-top:6px}
.empty{margin:0;color:var(--ink-3)}
.logs{background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:6px 10px;font:12.5px/1.5 var(--mono)}
.log{display:grid;grid-template-columns:64px minmax(0,1fr);gap:10px;padding:2px 0}
.log .ts{color:var(--ink-3)}.log .msg{overflow-wrap:anywhere}
.log.in b{color:var(--accent)}.log.out b{color:var(--ok)}.log.sql b{color:var(--ink-2)}
.params{color:var(--ink-3)}
.error{color:var(--bad)}

/* run + not verified + footer */
.run{width:100%;border-collapse:collapse;font-size:14px}
.run td{padding:7px 10px 7px 0;border-bottom:1px solid var(--rule);vertical-align:baseline}
.run td:first-child{color:var(--ink-3);white-space:nowrap;width:1%}
.run td:last-child{color:var(--ink-3);white-space:nowrap;text-align:right;width:1%}
.run code{font-size:12.5px;overflow-wrap:anywhere}
ul.nv{margin:0;padding-left:18px}ul.nv li{margin:4px 0}
footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--rule);color:var(--ink-3);font-size:13px;max-width:78ch}

@media (max-width:860px){
  main{padding:28px 16px 48px}
  .summary{grid-template-columns:1fr;gap:18px}
  .thead{display:none}
  .rowhead{grid-template-columns:18px 34px auto auto auto minmax(0,1fr);row-gap:6px;column-gap:14px;align-items:baseline}
  .rowhead .chev,.rowhead .rid{grid-row:1}
  .rowhead .chev{align-self:center}
  .rowhead .cell{white-space:nowrap}
  .rtext{grid-column:3/-1;grid-row:1}
  .rowhead .cell{grid-row:2;text-align:left;font-size:13px}
  .rowhead .cell[data-label]::before{content:attr(data-label) " ";color:var(--ink-3)}
  .rowhead .cell[data-label="Unit"]{grid-column:3}
  .rowhead .cell[data-label="Integration"]{grid-column:4}
  .rowhead .cell[data-label="Live smoke"]{grid-column:5}
  .rowhead .cell.status{grid-column:6;text-align:right}
  .rowbody{padding:4px 16px 18px}
  .test{grid-template-columns:18px minmax(0,1fr) auto}.test .dur{display:none}
}
@media (max-width:520px){
  .rowhead{grid-template-columns:18px 34px repeat(3,auto)}
  .rowhead .cell.status{grid-row:3;grid-column:3/-1;text-align:left}
  .test{grid-template-columns:18px minmax(0,1fr)}.test .loc{grid-column:2}
  .facts{grid-template-columns:1fr}.facts dd{margin-bottom:6px}
}
</style></head><body><main>

<header class="top">
  <div>
    <h1><span class="ticket">${esc(ticket)}</span>${esc(mapping.title ?? "")}</h1>
    <p class="lede">Evidence that the code matches the spec, collected before review.</p>
  </div>
  <dl class="facts">
    <dt>Code</dt><dd>${codeState}</dd>
    <dt>Collected</dt><dd>${esc(collectedText)}</dd>
    <dt>Test run</dt><dd>${t.total != null ? `${t.passed} passed, ${t.failed} failed${t.skipped ? `, ${t.skipped} not run` : ""}` : "not run"}${(t.consoleSummary ?? []).length ? `<code class="consolesum" title="Summary printed by the test runner">${esc(t.consoleSummary.join("\n"))}</code>` : ""}</dd>
    <dt>Live smoke</dt><dd>${smoke.error && !smokeRan ? `not run: ${esc(smoke.error.split("\n")[0])}` : uniqueChecks.size ? `${plural(smokeRan, "request")}, ${smokeMatch} of ${plural(uniqueChecks.size, "check")} match` : "not run"}</dd>
  </dl>
</header>

<section class="summary" aria-label="Summary">
  <div>
    <h2>${headline}</h2>
    <p>${others.length ? `${others.join(", ")}. ` : ""}Open a requirement to see the tests and live requests behind it.</p>
  </div>
  <nav class="strip" aria-label="Requirements by status">${strip}</nav>
</section>

<section class="block">
  <div class="bhead"><h2>Spec</h2>${specSource ? `<a class="src" href="${esc(editorHref(specSource, 1))}">${esc(specSource)}</a>` : ""}</div>
  <ol class="spec">${specList}</ol>
</section>

<section class="block">
  <div class="bhead"><h2>Evidence by requirement</h2>
    <div class="tools" role="group" aria-label="Filter">${filters}<button type="button" class="expand" id="expand">Expand all</button></div>
  </div>
  <div class="table">
    <div class="thead" aria-hidden="true"><span></span><span></span><span>Requirement</span><span>Unit</span><span>Integration</span><span>Live smoke</span><span style="text-align:right">Status</span></div>
    ${requirements.map(requirementRow).join("")}
  </div>
</section>

${
  unmapped.length
    ? `<section class="block"><div class="bhead"><h2>Smoke expectations without a requirement</h2></div><ul class="nv">${unmapped.map((u) => `<li>${esc(u.scenario)} #${u.expectation}: ${esc(u.text)}</li>`).join("")}</ul></section>`
    : ""
}

${notVerified.length ? `<section class="block"><div class="bhead"><h2>Not verified in this run</h2></div><ul class="nv">${notVerified.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></section>` : ""}

<section class="block">
  <div class="bhead"><h2>How this was collected</h2><span class="src">raw output in .evidence/</span></div>
  <table class="run"><tbody>${runRows.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td><code>${esc(b)}</code></td><td>${esc(c)}</td></tr>`).join("")}</tbody></table>
</section>

<footer>Test results, requests, responses and log lines were written by the skill's scripts. Links between requirements and tests, and the smoke verdicts, are the agent's assessment. The skill did not change code, tests or the spec.</footer>
</main>
<script>
const rows=[...document.querySelectorAll(".req")];
const head=(row)=>row.querySelector(".rowhead");
function setOpen(row,open){head(row).setAttribute("aria-expanded",open);row.querySelector(".rowbody").hidden=!open;row.classList.toggle("open",open);}
rows.forEach((row)=>head(row).addEventListener("click",()=>setOpen(row,head(row).getAttribute("aria-expanded")!=="true")));
const expand=document.getElementById("expand");
expand.addEventListener("click",()=>{const open=expand.textContent==="Expand all";rows.filter((r)=>!r.hidden).forEach((r)=>setOpen(r,open));expand.textContent=open?"Collapse all":"Expand all";});
const filters=[...document.querySelectorAll(".filter")];
function applyFilter(key){filters.forEach((b)=>b.setAttribute("aria-pressed",b.dataset.filter===key));rows.forEach((r)=>{r.hidden=key!=="all"&&r.dataset.status!==key;});}
filters.forEach((b)=>b.addEventListener("click",()=>applyFilter(b.dataset.filter)));
const smooth=!matchMedia("(prefers-reduced-motion: reduce)").matches;
function openRow(id){const row=document.getElementById(id);if(!row)return;applyFilter("all");setOpen(row,true);row.scrollIntoView({behavior:smooth?"smooth":"auto",block:"start"});head(row).focus({preventScroll:true});}
document.querySelectorAll("[data-open]").forEach((a)=>a.addEventListener("click",(e)=>{e.preventDefault();history.replaceState(null,"","#"+a.dataset.open);openRow(a.dataset.open);}));
if(location.hash)openRow(location.hash.slice(1));
</script>
</body></html>`;

const outFile = path.join(OUT, `${ticket}.html`);
fs.writeFileSync(outFile, html);
console.log(`Report: ${path.relative(ROOT, outFile)}`);
if (warnings.length) {
  console.log(`\nWarnings (${warnings.length}). If a link is wrong, fix mapping.json and run render again:`);
  for (const w of warnings) console.log(`- ${w}`);
} else console.log("No warnings.");
