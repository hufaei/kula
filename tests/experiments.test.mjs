import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { queryMatrices } from "../sites/hub/experiments/queries.js";

const cwd = new URL("../", import.meta.url);
const read = file => readFileSync(new URL("sites/hub/experiments/" + file, cwd), "utf8");

it("keeps the historical table and bookshelf counts in sync with the downloadable results", () => {
  const [headings, ...data] = read("data/results.csv").trimEnd().split(/\r?\n/);
  const table = read("index.html").split("<tbody>")[1].split("</tbody>")[0];
  const rows = table.split("</tr>").slice(0, -1);
  assert.equal(rows.length, data.length);
  data.forEach((line, i) => {
    const fields = line.split(",");
    const value = key => Number(fields[headings.split(",").indexOf(key)]);
    const total = value("both_list_users");
    const counts = ["direct_users", "up_to_3_users", "up_to_4_users"].map(value);
    const cells = [...rows[i].matchAll(/<td>([\d,]+)<span>([\d.]+%)<\/span><\/td>/g)];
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

it("packages only the declared files and the same scripts, fixtures and results as the checkout", t => {
  const check = spawnSync("python3", ["-B", "experiments/package.py", "--check"], { cwd, encoding: "utf8" });
  if (check.error?.code === "ENOENT") return t.skip("Archive validation requires Python 3.");
  assert.equal(check.status, 0, check.stderr);
});
