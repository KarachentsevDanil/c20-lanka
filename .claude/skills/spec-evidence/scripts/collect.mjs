// Collects raw output for the spec-evidence report. Judges nothing.
//   node collect.mjs tests                 test run → .evidence/tests.json
//   node collect.mjs smoke <file.http>     database, API, smoke requests → .evidence/smoke.json
//   node collect.mjs stop                  stop the API started by smoke
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, "config.json"), "utf8"));
const ROOT = git(["rev-parse", "--show-toplevel"]) ?? process.cwd();
const OUT = path.join(ROOT, ".evidence");
const PID_FILE = path.join(OUT, "api.pid");
const API_LOG = path.join(OUT, "api.log");
const ENV = { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" };

function git(args) {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

function writeJson(name, data) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
}

function updateMeta(patch) {
  const file = path.join(OUT, "meta.json");
  const meta = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const dirty = git(["status", "--porcelain"]);
  const dbUrl = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  if (dbUrl) dbUrl.password = "";
  Object.assign(meta, {
    root: ROOT,
    commit: git(["rev-parse", "--short", "HEAD"]),
    branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
    uncommitted: dirty === null ? null : dirty.split("\n").filter(Boolean),
    database: dbUrl ? dbUrl.toString() : "not set (DATABASE_URL), project default",
    collectedAt: new Date().toISOString(),
    ...patch,
  });
  writeJson("meta.json", meta);
}

// Runs a command with its output saved to a file; only the tail goes to the console.
function run(command, logName) {
  const res = spawnSync(command, { cwd: ROOT, shell: true, env: ENV, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const output = `$ ${command}\n${res.stdout ?? ""}${res.stderr ?? ""}`;
  fs.appendFileSync(path.join(OUT, logName), `${output}\n[exit ${res.status}]\n\n`);
  return { command, exitCode: res.status, output };
}

function tail(text, lines) {
  return text.trimEnd().split("\n").slice(-lines).join("\n");
}

// ---------- tests ----------

function findLine(file, title) {
  if (!fs.existsSync(file)) return null;
  const lines = fs.readFileSync(file, "utf8").split("\n");
  for (const probe of [title, title.slice(0, 40)]) {
    const i = lines.findIndex((l) => l.includes(probe));
    if (i >= 0) return i + 1;
  }
  return null;
}

// The verbose reporter prints one line per test ("✓ file > describe > title 3ms"): that line is the proof the test ran.
// A suite whose beforeAll failed is printed as "FAIL file > describe" with the error on the next lines;
// its tests are only "skipped" in the JSON, so the reason has to come from the console.
function parseConsole(output) {
  const lines = output.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
  const testLines = lines.map((l) => l.trim()).filter((l) => /^[✓×↓✗-]\s/.test(l));
  const failedSuites = [];
  lines.forEach((l, i) => {
    const m = l.match(/^\s*FAIL\s+(.+?)\s*$/);
    if (!m) return;
    const error = lines.slice(i + 1).find((x) => x.trim())?.trim() ?? "";
    failedSuites.push({ path: m[1], error });
  });
  const summary = lines.map((l) => l.trim()).filter((l) => /^(Test Files|Tests)\s{2,}/.test(l));
  return { testLines, failedSuites, summary };
}

function runTests() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.rmSync(path.join(OUT, "tests.txt"), { force: true });
  const jsonFile = path.join(OUT, "vitest.json");
  fs.rmSync(jsonFile, { force: true });
  const res = run(config.tests.replace("{json}", path.relative(ROOT, jsonFile)), "tests.txt");
  if (!fs.existsSync(jsonFile)) {
    writeJson("tests.json", { command: res.command, exitCode: res.exitCode, error: "the test run did not write a JSON report", tests: [] });
    console.log(tail(res.output, 30));
    console.log("\nError: the test run did not write a JSON report. Full output: .evidence/tests.txt");
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(jsonFile, "utf8"));
  const out = parseConsole(res.output);
  const tests = [];
  const suiteErrors = [];
  for (const suite of report.testResults ?? []) {
    const rel = path.relative(ROOT, suite.name);
    if (!suite.assertionResults?.length && suite.status === "failed") {
      suiteErrors.push({ file: rel, message: (suite.message ?? "").slice(0, 800) });
    }
    for (const t of suite.assertionResults ?? []) {
      const testPath = [rel, ...(t.ancestorTitles ?? []), t.title].join(" > ");
      const runLine = out.testLines.find((l) => l.slice(2).startsWith(testPath)) ?? null;
      const blocked = out.failedSuites.find((s) => testPath.startsWith(`${s.path} > `) || s.path === rel);
      tests.push({
        file: rel,
        title: t.title,
        fullName: t.fullName,
        ancestors: t.ancestorTitles,
        status: t.status,
        line: t.location?.line ?? findLine(suite.name, t.title),
        duration: t.duration ?? null,
        runLine,
        notRunReason: t.status === "passed" || t.status === "failed" ? null : (blocked?.error ?? null),
        failure: t.failureMessages?.length ? t.failureMessages.join("\n").slice(0, 800) : null,
      });
    }
  }
  const count = (s) => tests.filter((t) => t.status === s).length;
  const summary = { total: tests.length, passed: count("passed"), failed: count("failed"), skipped: tests.length - count("passed") - count("failed") };
  writeJson("tests.json", { command: res.command, exitCode: res.exitCode, ...summary, consoleSummary: out.summary, failedSuites: out.failedSuites, suiteErrors, tests });
  updateMeta({ tests: { command: res.command, exitCode: res.exitCode, ...summary } });

  console.log(`Tests: ${summary.passed} passed, ${summary.failed} failed, ${summary.skipped} not run, exit ${res.exitCode}`);
  for (const s of out.failedSuites) console.log(`Suite did not start: ${s.path}\n  ${s.error}`);
  for (const e of suiteErrors) console.log(`File did not run: ${e.file}\n  ${e.message.split("\n")[0]}`);
  const byFile = new Map();
  for (const t of tests) byFile.set(t.file, [...(byFile.get(t.file) ?? []), t]);
  for (const [file, list] of byFile) {
    console.log(`\n${file}`);
    for (const t of list) console.log(`  ${t.status === "passed" ? "✓" : t.status === "failed" ? "✗" : "↓ not run:"} ${t.fullName}  (line ${t.line ?? "?"})`);
  }
  console.log("\nUse the test names from this list as they are in mapping.json. Full output: .evidence/tests.txt");
}

// ---------- smoke ----------

function parseHttp(text) {
  const vars = {};
  const seeds = [];
  const scenarios = [];
  let cur = null;
  let stage = "comments";
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const varMatch = line.match(/^@([\w-]+)\s*=\s*(.+)$/);
    if (varMatch && !cur) {
      vars[varMatch[1]] = varMatch[2].trim();
      continue;
    }
    const seed = line.match(/^#\s*@seed\s+(\S+)/);
    if (seed) {
      seeds.push(seed[1]);
      continue;
    }
    if (line.startsWith("###")) {
      const title = line.replace(/^###\s*/, "").trim();
      const id = title.match(/^([A-Za-z]*\d+)[.:)]/)?.[1] ?? `S${scenarios.length + 1}`;
      cur = { id, title, expectations: [], method: null, url: null, headers: [], body: "" };
      scenarios.push(cur);
      stage = "comments";
      continue;
    }
    if (!cur) continue;
    if (stage === "comments") {
      const comment = line.match(/^\s*(#|\/\/)\s?(.*)$/);
      if (comment) {
        if (comment[2].trim() && !comment[2].startsWith("@")) cur.expectations.push(comment[2].trim());
        continue;
      }
      if (!line.trim()) continue;
      const [method, url] = line.trim().split(/\s+/);
      cur.method = method.toUpperCase();
      cur.url = url;
      stage = "headers";
    } else if (stage === "headers") {
      if (!line.trim()) stage = "body";
      else cur.headers.push(line.trim());
    } else {
      cur.body += `${line}\n`;
    }
  }
  for (const s of scenarios) s.body = s.body.trim();
  return { vars, seeds, scenarios };
}

function resolveVars(str, vars) {
  return str.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, name) => vars[name] ?? `{{${name}}}`);
}

function shellQuote(arg) {
  return /^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

// A readable curl command: GET parameters as --data-urlencode, so non-Latin values stay readable.
function curlArgs(s, vars) {
  const url = new URL(resolveVars(s.url, vars));
  const args = ["-sS", "-i"];
  if (s.method === "GET" && url.search) {
    const params = [...url.searchParams];
    url.search = "";
    args.push("-G", url.toString());
    for (const [k, v] of params) args.push("--data-urlencode", `${k}=${v}`);
  } else {
    if (s.method !== "GET") args.push("-X", s.method);
    args.push(url.toString());
  }
  for (const h of s.headers) args.push("-H", resolveVars(h, vars));
  if (s.body) args.push("--data-raw", resolveVars(s.body, vars));
  return args;
}

function parseResponse(raw) {
  const text = raw.replace(/\r\n/g, "\n");
  // After 100 Continue there is one more header block.
  const blocks = text.split("\n\n");
  let i = 0;
  while (i < blocks.length - 1 && /^HTTP\/\S+ 1\d\d/.test(blocks[i]) && /^HTTP\//.test(blocks[i + 1])) i++;
  const head = blocks[i] ?? "";
  const body = blocks.slice(i + 1).join("\n\n");
  const [statusLine, ...headers] = head.split("\n");
  const status = Number(statusLine.split(" ")[1]) || null;
  let json = null;
  try {
    json = JSON.parse(body);
  } catch {}
  return { statusLine, status, headers, body, json };
}

function readLogLines(offset) {
  if (!fs.existsSync(API_LOG)) return [];
  const fd = fs.openSync(API_LOG, "r");
  const size = fs.fstatSync(fd).size;
  const buf = Buffer.alloc(Math.max(0, size - offset));
  fs.readSync(fd, buf, 0, buf.length, offset);
  fs.closeSync(fd);
  return buf.toString("utf8").split("\n").filter(Boolean);
}

// Log lines of one request: from its "incoming request" to "request completed" with the same reqId.
// Requests go one at a time, so the SQL between them belongs to this request.
async function logFor(offset) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const lines = readLogLines(offset);
    const parsed = lines.map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { raw: l };
      }
    });
    const start = parsed.findIndex((p) => p.msg === "incoming request");
    if (start >= 0) {
      const reqId = parsed[start].reqId;
      const end = parsed.findIndex((p, idx) => idx > start && p.reqId === reqId && p.msg === "request completed");
      if (end >= 0) return { lines: lines.slice(start, end + 1), complete: true };
    }
    await sleep(100);
  }
  return { lines: readLogLines(offset), complete: false };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function healthy(baseUrl) {
  try {
    const res = await fetch(new URL(config.api.health, baseUrl), { signal: AbortSignal.timeout(1000) });
    return res.ok;
  } catch {
    return false;
  }
}

function stopApi() {
  if (!fs.existsSync(PID_FILE)) return false;
  const pid = Number(fs.readFileSync(PID_FILE, "utf8"));
  fs.rmSync(PID_FILE);
  try {
    process.kill(-pid, "SIGTERM");
    return true;
  } catch {
    return false;
  }
}

async function runSmoke(httpFile) {
  if (!httpFile || !fs.existsSync(httpFile)) {
    console.log(`Smoke file not found: ${httpFile ?? "(not given)"}`);
    process.exit(1);
  }
  fs.mkdirSync(path.join(OUT, "smoke"), { recursive: true });
  fs.rmSync(path.join(OUT, "prepare.txt"), { force: true });
  const { vars, seeds, scenarios } = parseHttp(fs.readFileSync(httpFile, "utf8"));
  const baseUrl = vars.baseUrl ?? config.api.baseUrl;
  vars.baseUrl = baseUrl;
  // Scenarios are listed before anything runs, so a failed setup still leaves expectations to link (as "not run").
  const result = {
    file: path.relative(ROOT, path.resolve(httpFile)),
    baseUrl,
    seeds,
    prepare: [],
    api: null,
    scenarios: scenarios.map((s) => ({ id: s.id, title: s.title, expectations: s.expectations, method: s.method, url: s.url })),
  };
  const fail = (message) => {
    result.error = message;
    writeJson("smoke.json", result);
    console.log(`Error: ${message}`);
    process.exit(1);
  };

  // 1. Database: commands from config.json, {seed} is each file named by # @seed.
  // They reset the database, so they only run against a local one.
  const target = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  const localHosts = config.api.localDatabaseHosts ?? ["localhost", "127.0.0.1", "[::1]"];
  if (target && !localHosts.includes(target.hostname))
    fail(`DATABASE_URL points to ${target.hostname}. Smoke resets the database, so it only runs against ${localHosts.join(", ")}.`);
  console.log(`Database: ${target ? `${target.hostname}:${target.port || "default port"}${target.pathname} (DATABASE_URL)` : "project default (DATABASE_URL is not set)"}`);
  console.log(`API: ${baseUrl}`);
  for (const template of config.api.prepare) {
    const commands = template.includes("{seed}") ? seeds.map((s) => template.replace("{seed}", s)) : [template];
    for (const command of commands) {
      const res = run(command, "prepare.txt");
      result.prepare.push({ command, exitCode: res.exitCode });
      console.log(`${res.exitCode === 0 ? "✓" : "✗"} ${command}`);
      if (res.exitCode !== 0) fail(`database setup failed on "${command}":\n${tail(res.output, 15)}`);
    }
  }

  // 2. The API from the current code. Our old process is stopped; someone else's process on the port
  // is a reason to stop, otherwise a different build would answer.
  stopApi();
  await sleep(300);
  if (await healthy(baseUrl)) fail(`a process the skill did not start is already answering on ${baseUrl}. Stop it and run again.`);
  const logFd = fs.openSync(API_LOG, "w");
  const child = spawn(config.api.start, { cwd: ROOT, shell: true, detached: true, stdio: ["ignore", logFd, logFd], env: ENV });
  child.unref();
  fs.writeFileSync(PID_FILE, String(child.pid));
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await sleep(500);
    up = await healthy(baseUrl);
  }
  if (!up) {
    stopApi();
    fail(`the API did not come up within 30 s. Log tail:\n${tail(fs.readFileSync(API_LOG, "utf8"), 20)}`);
  }
  result.api = { command: config.api.start, pid: child.pid, startedAt: new Date().toISOString(), log: ".evidence/api.log" };
  console.log(`✓ ${config.api.start} (pid ${child.pid}), log .evidence/api.log\n`);

  // 3. Requests one at a time.
  for (const [i, s] of scenarios.entries()) {
    const entry = result.scenarios[i];
    if (!s.method || !s.url) {
      entry.error = "the scenario has no request line";
      continue;
    }
    const args = curlArgs(s, vars);
    entry.curl = ["curl", ...args].map(shellQuote).join(" ");
    const offset = fs.statSync(API_LOG).size;
    let raw;
    try {
      raw = execFileSync("curl", args, { encoding: "utf8", timeout: 15000 });
    } catch (e) {
      entry.error = `curl: ${(e.stderr || e.message).toString().trim()}`;
      continue;
    }
    Object.assign(entry, parseResponse(raw));
    const log = await logFor(offset);
    entry.log = log.lines;
    entry.logComplete = log.complete;
    fs.writeFileSync(path.join(OUT, "smoke", `${s.id}.request.txt`), `${entry.curl}\n`);
    fs.writeFileSync(path.join(OUT, "smoke", `${s.id}.response.txt`), raw);
    fs.writeFileSync(path.join(OUT, "smoke", `${s.id}.log.jsonl`), `${log.lines.join("\n")}\n`);

    console.log(`### ${s.title}`);
    s.expectations.forEach((e, n) => console.log(`  expectation ${n + 1}: ${e}`));
    console.log(`  ${entry.curl}`);
    console.log(`  ${entry.statusLine}`);
    console.log(`  ${(entry.json ? JSON.stringify(entry.json) : entry.body).slice(0, 3000)}`);
    console.log(`  log: ${log.lines.length} lines${log.complete ? "" : " (end of request not found in the log)"}\n`);
  }

  writeJson("smoke.json", result);
  updateMeta({ smoke: { file: result.file, api: result.api } });
  console.log(`Raw requests, responses and log: .evidence/smoke/. The API keeps running (pid ${child.pid}).`);
  console.log(`Stop it: node ${path.relative(ROOT, fileURLToPath(import.meta.url))} stop`);
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "tests") runTests();
else if (cmd === "smoke") await runSmoke(arg);
else if (cmd === "stop") console.log(stopApi() ? "API stopped" : "No API started by the skill is running");
else {
  console.log("Usage: node collect.mjs tests | smoke <file.http> | stop");
  process.exit(1);
}
