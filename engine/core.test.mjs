/* collaudo del motore: TZ=Europe/Rome node --test */
import test from "node:test";
import assert from "node:assert/strict";
import { plan, planNotices, route, H1, D1, toISO, isoPlus, group } from "./core.mjs";

const at = (s) => new Date(s).getTime();               // "2026-12-02T10:00" ora italiana
const people = {
  vit: { name: "Vittorio", seen: 1 }, mar: { name: "Marilù", seen: 1 }, luc: { name: "Lucia", seen: 1 },
  pon: { name: "Ponzi", seen: 1 }, sar: { name: "Sara", seen: 1 }, dan: { name: "Dani", seen: 1 },
  vit2: { name: "Vittorio", seen: 2, as: "vit" }        // Vittorio dalla schermata Home
};
const subs = ["vit2", "mar", "luc", "pon", "sar", "dan"].map(u => ({ uid: u, token: "t-" + u, prefs: {} }));
function ev(over) {
  return Object.assign({ id: "e1", title: "Film di Natale", desc: "", orgId: "mar", orgName: "Marilù", min: 3, max: 4,
    from: "2026-12-12", to: "2026-12-13", deadline: at("2026-12-10T20:00"), createdAt: at("2026-12-02T09:50"),
    info: { place: "Cinema Galleria, Bari", start: "20:30", end: "23:00", cost: 8, meet: "", meetTime: "", bring: "" },
    avail: {}, rate: {}, notes: {} }, over || {});
}
const yes = (t, days) => ({ name: "", days: days || ["2026-12-12"], at: t });
function run(state, events, now, extra) {
  return plan(Object.assign({ gid: "", people, events, subs, state, now, appUrl: "https://fl2026vm.github.io/kfs/" }, extra || {}));
}
const warm = { sent: { x: 1 }, since: 1 };            // non è il primo giro
const titles = p => p.sends.map(s => s.title);
const find = (p, re) => p.sends.filter(s => re.test(s.title))[0];

test("primo giro: non manda niente e segna tutto", () => {
  const p = run(null, [ev()], at("2026-12-02T10:00"));
  assert.equal(p.sends.length, 0); assert.ok(p.first); assert.ok(p.state.sent["new:e1"]);
  const q = run(p.state, [ev()], at("2026-12-02T10:15"));
  assert.equal(q.sends.length, 0);
});

test("nuova proposta a tutti tranne chi organizza, con link alla proposta", () => {
  const p = run(warm, [ev()], at("2026-12-02T10:00"));
  const s = find(p, /Nuova proposta/);
  assert.ok(s); assert.ok(!s.to.includes("mar")); assert.ok(s.to.includes("vit"));
  assert.equal(s.link, "https://fl2026vm.github.io/kfs/?g=main#e-e1");
  assert.match(s.body, /Marilù propone dal sab 12 dic al dom 13 dic, Cinema Galleria, 8 € a testa\. Rispondi entro/);
  const again = run(p.state, [ev()], at("2026-12-02T10:15"));
  assert.equal(again.sends.length, 0, "non si ripete");
});

test("di notte aspetta, al mattino manda", () => {
  const e = ev({ createdAt: at("2026-12-02T23:10") });
  const n = run(warm, [e], at("2026-12-02T23:30"));
  assert.equal(n.sends.length, 0); assert.ok(n.quiet); assert.ok(!n.state.sent["new:e1"]);
  const m = run(n.state, [e], at("2026-12-03T08:05"));
  assert.ok(find(m, /Nuova proposta/));
});

test("preferenze e stessa persona su due accessi", () => {
  const p = run(warm, [ev()], at("2026-12-02T10:00"));
  const s2 = subs.map(s => s.uid === "luc" ? Object.assign({}, s, { prefs: { new: false } }) : s);
  const msgs = route(p.sends, s2, people);
  assert.ok(msgs.some(m => m.token === "t-vit2"), "arriva a Vittorio anche dall'accesso collegato");
  assert.ok(!msgs.some(m => m.token === "t-luc"), "Lucia ha spento le nuove proposte");
  assert.ok(!msgs.some(m => m.token === "t-mar"), "non a chi organizza");
});

test("all'organizzatore: iscritti, poi minimo raggiunto con i nomi", () => {
  let e = ev({ avail: { mar: yes(at("2026-12-02T09:51")), luc: yes(at("2026-12-02T10:20")) } });
  let st = run(warm, [ev({ avail: { mar: e.avail.mar } })], at("2026-12-02T10:00")).state;
  let p = run(st, [e], at("2026-12-02T10:30"));
  let s = find(p, /Nuovo iscritto/); assert.ok(s); assert.deepEqual(s.to, ["mar"]); assert.match(s.body, /^Lucia c'è\. Siete 2 su 3 minimo/);
  assert.ok(find(p, /Ne manca 1/), "a chi non ha risposto: ne manca 1");
  assert.ok(!find(p, /Ne manca 1/).to.includes("luc"));
  e = ev({ avail: Object.assign({}, e.avail, { pon: yes(at("2026-12-02T10:40")) }) });
  p = run(p.state, [e], at("2026-12-02T10:45"));
  s = find(p, /Minimo raggiunto/); assert.ok(s); assert.match(s.body, /^Ponzi c'è\. Siete 3/);
  assert.ok(!find(p, /Ne manca 1/), "non si ripete");
});

test("tutto esaurito e lista d'attesa", () => {
  const avail = { mar: yes(1), luc: yes(2), pon: yes(3), sar: yes(4), dan: yes(5) };
  let st = run(warm, [ev()], at("2026-12-02T10:00")).state;
  const p = run(st, [ev({ avail })], at("2026-12-02T11:00"));
  assert.ok(find(p, /Tutto esaurito/));
  const c = run(p.state, [ev({ avail })], at("2026-12-10T20:10"));
  const ok = find(c, /^Si fa!/); assert.ok(ok);
  assert.deepEqual(ok.to.sort(), ["luc", "mar", "pon", "sar"]);
  assert.match(ok.body, /^Sabato 12 dicembre, ore 20:30, Cinema Galleria\. Siete in 4\. Quota 8 €\./);
  assert.deepEqual(find(c, /Lista d'attesa/).to, ["dan"]);
  /* Sara si toglie: Dani entra, l'organizzatrice lo sa */
  const after = Object.assign({}, avail); delete after.sar;
  const f = run(c.state, [ev({ avail: after })], at("2026-12-10T21:00"));
  assert.deepEqual(find(f, /Sei dentro/).to, ["dan"]);
  assert.match(find(f, /Cambio di programma/).body, /^Sara non c'è più\. Ora siete 4/);
});

test("ultime 24 ore e ultime 3 ore solo a chi non ha risposto", () => {
  const e = ev({ avail: { mar: yes(1), luc: { name: "", days: [], no: true, at: 2 } } });
  let st = run(warm, [e], at("2026-12-02T10:00")).state;
  const p = run(st, [e], at("2026-12-09T21:00"));
  const s = find(p, /Ultime 24 ore/); assert.ok(s);
  assert.deepEqual(s.to.sort(), ["dan", "pon", "sar", "vit"]);
  assert.ok(find(p, /Poco tempo/), "all'organizzatrice: mancano persone");
  const q = run(p.state, [e], at("2026-12-10T17:30"));
  assert.ok(find(q, /Si chiude alle 20:00/));
});

test("annullata a chi c'era e a chi organizza", () => {
  const e = ev({ avail: { mar: yes(1), luc: yes(2) } });
  let st = run(warm, [e], at("2026-12-02T10:00")).state;
  const p = run(st, [e], at("2026-12-10T20:20"));
  const s = find(p, /Annullata/); assert.ok(s); assert.deepEqual(s.to.sort(), ["luc", "mar"]);
  assert.match(s.body, /2 su 3/);
});

test("promemoria 7 e 3 giorni prima, il giorno stesso e 2 ore prima", () => {
  const avail = { mar: yes(1, ["2026-12-19"]), luc: yes(2, ["2026-12-19"]), pon: yes(3, ["2026-12-19"]) };
  const e = ev({ from: "2026-12-19", to: "2026-12-19", deadline: at("2026-12-10T20:00"), avail });
  let st = run(warm, [e], at("2026-12-02T10:00")).state;
  st = run(st, [e], at("2026-12-10T20:15")).state;                 // conferma
  assert.equal(run(st, [e], at("2026-12-12T09:00")).sends.length, 0, "prima delle 10 aspetta");
  let p = run(st, [e], at("2026-12-12T10:00")); assert.ok(find(p, /Tra 7 giorni/)); st = p.state;
  p = run(st, [e], at("2026-12-16T10:15")); assert.ok(find(p, /Tra 3 giorni/)); st = p.state;
  p = run(st, [e], at("2026-12-19T09:00")); const o = find(p, /^Oggi/); assert.ok(o); assert.match(o.body, /^Ore 20:30, Cinema Galleria, Bari\./); st = p.state;
  p = run(st, [e], at("2026-12-19T18:20")); assert.ok(find(p, /Tra poco/)); st = p.state;
  p = run(st, [e], at("2026-12-19T19:00")); assert.equal(p.sends.length, 0);
});

test("modifiche, bigliettini e voti", () => {
  const avail = { mar: yes(1), luc: yes(2), pon: yes(3) };
  let e = ev({ avail });
  let st = run(warm, [e], at("2026-12-02T10:00")).state;
  e = ev({ avail, edits: [{ at: at("2026-12-03T12:00"), text: "orario: 20:30 → 21:00" }], info: Object.assign({}, ev().info, { start: "21:00", editedAt: at("2026-12-03T12:00") }) });
  let p = run(st, [e], at("2026-12-03T12:10"));
  const m = find(p, /Modificata/); assert.ok(m); assert.deepEqual(m.to.sort(), ["luc", "pon"]); assert.match(m.body, /^Marilù ha cambiato: orario/);
  e.notes = { luc: [{ name: "Lucia", text: "Chi passa a prendermi?", at: at("2026-12-03T13:00") }] };
  p = run(p.state, [e], at("2026-12-03T13:10"));
  const n = find(p, /Bigliettino/); assert.ok(n); assert.ok(!n.to.includes("luc")); assert.ok(n.to.includes("mar") && n.to.includes("pon"));
  assert.equal(n.body, "Lucia: Chi passa a prendermi?");
  st = run(p.state, [e], at("2026-12-10T20:15")).state;             // conferma
  p = run(st, [e], at("2026-12-13T11:00"));
  const v = find(p, /Com'è andata/); assert.ok(v); assert.deepEqual(v.to.sort(), ["luc", "pon"], "chi organizza non vota");
});

test("contest il primo del mese", () => {
  const avail = { mar: yes(at("2026-11-20T10:00"), ["2026-11-28"]), luc: yes(at("2026-11-20T11:00"), ["2026-11-28"]), pon: yes(at("2026-11-20T12:00"), ["2026-11-28"]) };
  const e = ev({ from: "2026-11-28", to: "2026-11-28", createdAt: at("2026-11-20T09:00"), deadline: at("2026-11-25T20:00"), avail, rate: { luc: 5, pon: 4 } });
  const p = run(warm, [e], at("2026-12-01T10:00"));
  const c = find(p, /Contest di novembre 2026/); assert.ok(c);
  assert.match(c.body, /Marilù con \d+ punti/); assert.equal(c.to.length, 6);
});

test("idee spente di default", () => {
  const p = run(warm, [], at("2026-12-02T10:00"), { ideas: [{ id: "i1", text: "Escape room", byId: "luc", byName: "Lucia", createdAt: at("2026-12-02T09:00") }] });
  assert.ok(find(p, /Nuova idea/));
  assert.equal(route(p.sends, subs, people).length, 0);
  const on = subs.map(s => Object.assign({}, s, { prefs: { ideas: true } }));
  assert.equal(route(p.sends, on, people).length, 5, "a tutti tranne Lucia");
});

test("altre comitive: link e nome nel titolo", () => {
  const p = run(warm, [ev()], at("2026-12-02T10:00"), { gid: "abc123", groupName: "Milano" });
  const s = find(p, /Nuova proposta/);
  assert.equal(s.link, "https://fl2026vm.github.io/kfs/?g=abc123#e-e1"); assert.match(s.title, /^Milano · /);
});

test("avvisi del fondatore: a tutti, a una proposta, a una persona", () => {
  const notice = (id, over) => Object.assign({ id, title: "Cena di Natale", body: "Votate la data entro venerdì", to: "all", ref: "", urgent: false, by: "vit2", byName: "Vittorio", createdAt: at("2026-12-02T09:00") }, over || {});
  const e = ev({ avail: { mar: yes(1), luc: yes(2) } });
  const base = { people, subs, events: [e], appUrl: "https://fl2026vm.github.io/kfs/", gid: "" };
  let p = planNotices(Object.assign({}, base, { notices: [notice("n1")], state: warm, now: at("2026-12-02T10:00") }));
  assert.equal(p.sends.length, 1); assert.equal(p.sends[0].to.length, 6, "tutti, anche chi lo scrive");
  assert.equal(p.sends[0].body, "Votate la data entro venerdì\n— Vittorio"); assert.equal(p.sends[0].cat, "notice");
  /* secondo avviso a tutti nello stesso giorno: scartato */
  const q = planNotices(Object.assign({}, base, { notices: [notice("n2", { createdAt: at("2026-12-02T11:00") })], state: p.state, now: at("2026-12-02T11:05") }));
  assert.equal(q.sends.length, 0); assert.deepEqual(q.updates, [{ id: "n2", status: "skipped", reason: "limite" }]);
  /* a chi ha risposto a una proposta, più chi organizza; con il link alla proposta */
  const r = planNotices(Object.assign({}, base, { notices: [notice("n3", { to: "event", ref: "e1" })], state: p.state, now: at("2026-12-02T11:05") }));
  assert.deepEqual(r.sends[0].to.sort(), ["luc", "mar"]); assert.match(r.sends[0].link, /#e-e1$/);
  /* a una persona, anche se ha due accessi */
  const s = planNotices(Object.assign({}, base, { notices: [notice("n4", { to: "person", ref: "vit2" })], state: p.state, now: at("2026-12-02T11:05") }));
  assert.deepEqual(s.sends[0].to, ["vit"]);
  assert.equal(route(s.sends, subs, people).length, 1);
  /* di notte aspetta, se non è urgente */
  const n = planNotices(Object.assign({}, base, { notices: [notice("n5", { to: "person", ref: "luc" })], state: p.state, now: at("2026-12-02T23:30") }));
  assert.equal(n.sends.length + n.updates.length, 0);
  const u = planNotices(Object.assign({}, base, { notices: [notice("n6", { to: "person", ref: "luc", urgent: true })], state: p.state, now: at("2026-12-02T23:30") }));
  assert.equal(u.sends.length, 1);
  /* già spedito: non si ripete */
  const again = planNotices(Object.assign({}, base, { notices: [notice("n1")], state: p.state, now: at("2026-12-02T12:00") }));
  assert.equal(again.sends.length, 0); assert.deepEqual(again.updates, [{ id: "n1", status: "sent" }]);
  /* chi ha spento gli avvisi del fondatore non li riceve */
  const off = subs.map(x => x.uid === "luc" ? Object.assign({}, x, { prefs: { notice: false } }) : x);
  assert.equal(route(p.sends, off, people).length, 5);
});
