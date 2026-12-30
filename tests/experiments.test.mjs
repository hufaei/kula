import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { declineQueries, queryMatrices } from "../sites/hub/experiments/queries.js";
import { experimentUrl, sampleSwap } from "../sites/hub/demo-selection.js";
import { swapQuery } from "../sites/hub/experiments/swap-query.js";
import { recording } from "../sites/hub/tour-recording.js";

const cwd = new URL("../", import.meta.url);
const read = file => readFileSync(new URL("sites/hub/experiments/" + file, cwd), "utf8");

it("keeps the historical table and bookshelf counts in sync with the downloadable results", () => {
  const [headings, ...data] = read("data/results.csv").trimEnd().split(/\r?\n/);
  const html = read("index.html");
  const table = html.split("<tbody>")[1].split("</tbody>")[0];
  const rows = table.split("</tr>").slice(0, -1);
  assert.equal(rows.length, data.length);
  data.forEach((line, i) => {
    const fields = line.split(",");
    const value = key => Number(fields[headings.split(",").indexOf(key)]);
    const total = value("both_list_users");
    const counts = ["direct_users", "up_to_3_users", "up_to_4_users"].map(value);
    const cells = [...rows[i].matchAll(/<td>([\d,]+)<span>([\d.]+%)<\/span><\/td>/g)];
    if (i === 0) {
      const limits = [2, 3, 4].map(n => value("disjoint_max_" + n + "_users"));
      const detail = html.split('id="rounds">')[1].split("</p>")[0];
      assert.deepEqual([...detail.matchAll(/<b>(\d+)<\/b>/g)].map(m => Number(m[1])), limits);
      assert(html.includes('value="' + counts[2] + '" max="' + total + '"'));
      assert(html.includes('id="one-round">' + limits[2] + '</strong>'));
      assert(html.includes('id="share">(' + (counts[2] * 100 / total).toFixed(2) + '%)'));
    }
    assert(rows[i].includes(total.toLocaleString("en-US")));
    assert.deepEqual(cells.map(([, count, pct]) => [count, pct]),
      counts.map(count => [count.toLocaleString("en-US"), (count * 100 / total).toFixed(2) + "%"]));
  });
});

it("reproduces every fictional query and plots one square per query in the same position", () => {
  const csv = read("data/coverage.csv");
  const demo = spawnSync(process.execPath, ["experiments/demo/coverage.mjs"], { cwd, encoding: "utf8" });
  assert.equal(demo.status, 0, demo.stderr);
  assert.equal(demo.stdout, csv);
  const stats = JSON.parse(demo.stderr);
  const [single, combined] = queryMatrices(csv);
  const squares = path => new Set(path.split("z").filter(Boolean));
  assert.equal(squares(single.join("")).size, stats.pairs);
  assert.deepEqual(squares(single.join("")), squares(combined.join("")));
  const one = squares(single[1]);
  const all = squares(combined[1]);
  assert.deepEqual([stats.pairs, stats.direct, one.size, all.size, stats.needsChecksOnly, stats.noRoute],
    [992, 51, 92, 242, 424, 326]);
  assert([...one].every(position => all.has(position)));
  assert.throws(() => queryMatrices(csv.slice(0, 9000)), /Incomplete/);
});

it("only scores fully covered first routes and keeps repeated checks together", () => {
  const replay = (...args) => {
    const run = spawnSync(process.execPath, ["experiments/demo/pending.mjs", ...args], { cwd, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout);
  };
  const report = replay();
  assert.deepEqual(report, JSON.parse(read("data/pending.json")));
  assert.deepEqual([report.queries, report.covered, report.unscored, report.expectedReady], [424, 8, 416, 7]);
  assert.equal(report.casesUsed.length, 5);
  assert.deepEqual(report.models.map(m => [m.board.falsePasses, m.hub.falsePasses, m.unresolved]), [[1, 0, 3], [0, 0, 0]]);
  const inputs = replay("--questions");
  assert.equal(inputs.length, 117);
  assert.equal(inputs.reduce((sum, q) => sum + q.occurrences, 0), 529);
  assert(inputs.every(q => !("expected" in q) && !("board" in q)));
  const pilot = replay("--pilot");
  assert.deepEqual(pilot, JSON.parse(read("data/pilot.json")));
  assert.equal(pilot.status, "unmeasured");
  assert.deepEqual([pilot.questions.length, pilot.routes.length], [10, 64]);
  assert.equal(pilot.routes.filter(r => r.inputs.length === 2).length, 6);
  assert(pilot.routes.every(r => r.inputs.every(id => pilot.questions[id - 1]?.id === id)));
  for (const file of ["pending", "pilot"]) assert(read("index.html").includes('href="data/' + file + '.json"'));
});

it("opens the matching decline query or simulates a conditional route outside the 242", () => {
  const queries = declineQueries(read("data/one-decline.csv"));
  const tent = sampleSwap("two_person_tent.espresso_machine.1");
  assert.equal(swapQuery(queries, tent, recording), queries[167]);
  assert.deepEqual(queries[167].cases.map(c => [c.name, c.status]), [["Chloe", "none"], ["Tariq", "needsChecks"]]);
  assert.equal(experimentUrl(tent, true), "experiments/?tour=1&sample=two_person_tent.espresso_machine.1#declines");
  assert.equal(experimentUrl(recording.swap, true), "experiments/?tour=1#declines");
  const extra = swapQuery(queries, recording.swap, recording);
  assert.equal(extra.simulated, true);
  const maya = extra.cases.find(c => c.name === "Maya");
  assert.deepEqual(maya.alternative, ["fixit-01", "tool-01", "riverside-02"]);
  assert.equal(maya.checks, 2);
  assert.equal(queries.length, 242);
  const live = sampleSwap("studio_headphones.turntable.0");
  live.want.text = "Private details";
  assert.equal(experimentUrl(live, false), "experiments/?sample=studio_headphones.turntable.0#declines");
  assert.equal(swapQuery(queries, live, recording).simulated, true);
});

it("reproduces the cross-board and same-Hub comparisons without changing the measured scores", () => {
  const run = spawnSync(process.execPath, ["experiments/demo/replay.mjs"], { cwd, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, read("data/replay.json"));
  const { resilience, binaryAfterHub } = JSON.parse(run.stdout);
  assert.deepEqual(resilience, { addedQueries: 150, all: 68, some: 24, none: 58 });
  assert.deepEqual(Object.values(binaryAfterHub.scores).map(row => row.correct), [15, 17, 18]);
  assert.equal(binaryAfterHub.scores.nemotron.unresolved, 1);
  assert(read("index.html").includes('href="data/replay.json"'));
});

it("packages only the declared files and the same scripts, fixtures and results as the checkout", t => {
  const check = spawnSync("python3", ["-B", "experiments/package.py", "--check"], { cwd, encoding: "utf8" });
  if (check.error?.code === "ENOENT") return t.skip("Archive validation requires Python 3.");
  assert.equal(check.status, 0, check.stderr);
});

it("replays every single decline and distinguishes cases from initial queries", () => {
  const csv = read("data/one-decline.csv");
  const run = spawnSync(process.execPath, ["experiments/demo/one-decline.mjs"], { cwd, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, csv);
  const { queries, initialExact, perRefusal, perQuery } = JSON.parse(run.stderr);
  assert.deepEqual([queries, initialExact], [992, 242]);
  assert.deepEqual(perRefusal, { exact: 301, needsChecks: 175, none: 52 });
  assert.deepEqual([perQuery.allExact, perQuery.someExact, perQuery.noExact], [125, 34, 83]);
  const groups = declineQueries(csv);
  assert.equal(groups.length, initialExact);
  const cases = groups.flatMap(g => g.cases);
  assert.equal(cases.length, 528);
  const names = new Map(Object.values(recording.listings).flat().map(l => [l.id, l.member]));
  for (const { id, name, alternative, status, checks } of cases) {
    assert.equal(name, names.get(id));
    assert(alternative.every(other => other !== id && names.has(other)));
    assert.equal(alternative.length === 0, status === "none");
    assert.equal(checks > 0, status === "needsChecks");
  }
  assert.equal(groups.filter(g => g.cases.every(c => c.status === "exact")).length, perQuery.allExact);
  assert.deepEqual(groups[6].cases.map(c => [c.name, c.status]),
    [["Evan", "needsChecks"], ["Priya", "exact"], ["Margo", "exact"]]);
  assert.throws(() => declineQueries(csv.slice(0, csv.trim().lastIndexOf("\n"))), /Incomplete/);
});
