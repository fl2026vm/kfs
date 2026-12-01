/* il motore deve contare come l'app: confronto su 3000 proposte a caso con le funzioni prese da index.html */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { group, toISO, H1, D1 } from "./core.mjs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
function grab(name) {
  const i = html.indexOf("function " + name + "(");
  if (i < 0) throw new Error("manca " + name);
  let j = html.indexOf("{", i), depth = 0;
  for (; j < html.length; j++) { if (html[j] === "{") depth++; else if (html[j] === "}" && --depth === 0) break; }
  return html.slice(i, j + 1);
}
const line = re => { const m = re.exec(html); if (!m) throw new Error("manca " + re); return m[0]; };
const src = [line(/var PTS=\{[^\n]*/), line(/var VOTE_DAYS=[^\n]*/), "var H1=3600e3, D1=864e5;",
  ...["pad", "toISO", "fromISO", "addDays", "isoPlus", "daysBetween", "canon", "nameOf", "seenOf", "myCid", "mergedAvail", "mergedRate", "evaluate"].map(grab)].join("\n");

function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

test("stessi esiti e punteggi dell'app", () => {
  const R = rnd(42), ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  for (let n = 0; n < 3000; n++) {
    const people = {};
    ids.forEach(id => { people[id] = { name: id.toUpperCase(), seen: Math.floor(R() * 100) }; });
    if (R() < 0.3) people.h.as = "a";
    if (R() < 0.2) people.g.as = "b";
    if (R() < 0.25) people.f.also = ["c", "e"];
    if (R() < 0.15) people.d.also = ["h"];
    const start = new Date(2026, 11, 1 + Math.floor(R() * 20));
    const from = toISO(start), len = Math.floor(R() * 5), to = toISO(new Date(start.getTime() + len * D1));
    const days = []; for (let i = 0; i <= len; i++) days.push(toISO(new Date(start.getTime() + i * D1)));
    const createdAt = start.getTime() - (2 + Math.floor(R() * 5)) * D1, deadline = start.getTime() - Math.floor(R() * 2) * D1 + Math.floor(R() * 20) * H1;
    const min = 3 + Math.floor(R() * 2), max = min + Math.floor(R() * 3);
    const avail = {}, rate = {};
    ids.forEach(id => {
      const x = R();
      if (x < 0.55) avail[id] = { name: id, days: days.filter(() => R() < 0.6), at: createdAt + Math.floor(R() * 60) * H1, up: createdAt + Math.floor(R() * 90) * H1 };
      else if (x < 0.7) avail[id] = { name: id, days: [], no: true, at: createdAt + H1 };
      if (R() < 0.4) rate[id] = Math.floor(R() * 6);
    });
    const ev = { id: "e" + n, title: "t", orgId: ids[Math.floor(R() * 4)], orgName: "o", from, to, deadline, createdAt, min, max, avail, rate, resetAt: R() < 0.2 ? createdAt + 3 * H1 : 0 };
    const now = deadline + (Math.floor(R() * 30) - 10) * D1;
    const ctx = { people, me: { id: null, name: "" }, Intl, Date, Math, JSON };
    vm.createContext(ctx); vm.runInContext(src, ctx);
    const a = ctx.evaluate(JSON.parse(JSON.stringify(ev)), now), b = group(people).evaluate(JSON.parse(JSON.stringify(ev)), now);
    const pick = r => JSON.stringify([r.status, r.count, r.best && r.best.day, r.best && r.best.inn.map(p => p.id), r.best && r.best.wait.map(p => p.id), r.score && r.score.total, r.upcoming, r.dayPassed, r.final]);
    assert.equal(pick(b), pick(a), "proposta " + n);
  }
});
