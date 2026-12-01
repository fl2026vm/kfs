/* KFS · ke facciamo stasera? — motore delle notifiche.
   Qui c'è solo la logica: dato lo stato dell'agenda decide chi avvisare, di cosa e con quali parole.
   Niente rete, niente Firebase: si collauda con dati finti (core.test.mjs).
   Le date si calcolano nell'ora italiana: il processo gira con TZ=Europe/Rome. */

export const H1 = 3600e3, D1 = 864e5;

/* categorie che ognuno può spegnere dall'app (la stessa lista c'è in index.html) */
export const CATS = {
  new:     { def: true,  label: "Nuove proposte" },
  seats:   { def: true,  label: "Ultimi posti e iscrizioni in scadenza" },
  outcome: { def: true,  label: "Conferme, annullamenti e lista d'attesa" },
  remind:  { def: true,  label: "Promemoria: 7 e 3 giorni prima, il giorno stesso, 2 ore prima" },
  changes: { def: true,  label: "Modifiche alle proposte" },
  chat:    { def: true,  label: "Bigliettini e foto" },
  org:     { def: true,  label: "Le mie proposte: iscrizioni, minimo raggiunto" },
  rate:    { def: true,  label: "Voti dopo l'attività" },
  contest: { def: true,  label: "Contest del mese e agenda vuota" },
  ideas:   { def: false, label: "Nuove idee nel barattolo" },
  notice:  { def: true,  label: "Avvisi scritti dal fondatore della comitiva" }
};
export function wants(prefs, cat) {
  const v = prefs && prefs[cat];
  return typeof v === "boolean" ? v : !!(CATS[cat] && CATS[cat].def);
}

/* ---------- date (identiche all'app) ---------- */
const pad = n => (n < 10 ? "0" : "") + n;
export const toISO = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const fromISO = s => { const p = String(s).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const isoPlus = (iso, n) => toISO(addDays(fromISO(iso), n));
function daysBetween(a, b) { const out = []; let d = fromISO(a), g = 0; const end = fromISO(b); while (d <= end && g++ < 120) { out.push(toISO(d)); d = addDays(d, 1); } return out; }
export const monthKey = ms => { const d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
const shiftMonth = (key, n) => { const p = key.split("-"); const d = new Date(+p[0], +p[1] - 1 + n, 1); return d.getFullYear() + "-" + pad(d.getMonth() + 1); };
export const weekIdx = iso => { const p = String(iso).split("-"); return Math.floor((Date.UTC(+p[0], +p[1] - 1, +p[2]) / D1 + 3) / 7); };
const fmt = (d, o) => new Intl.DateTimeFormat("it-IT", o).format(d);
const fmtDay = iso => fmt(fromISO(iso), { weekday: "short", day: "numeric", month: "short" });
const fmtDayLong = iso => fmt(fromISO(iso), { weekday: "long", day: "numeric", month: "long" });
const fmtWhen = ms => fmt(new Date(ms), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtHour = ms => fmt(new Date(ms), { hour: "2-digit", minute: "2-digit" });
const monthLabel = key => { const p = key.split("-"); return fmt(new Date(+p[0], +p[1] - 1, 1), { month: "long", year: "numeric" }); };
const daysTo = (fromIso, toIso) => Math.round((fromISO(toIso) - fromISO(fromIso)) / D1);
const atTime = (iso, hhmm) => { const d = fromISO(iso), p = String(hhmm).split(":"); d.setHours(+p[0], +p[1], 0, 0); return d.getTime(); };
const euro = n => String(n).replace(".", ",") + " €";
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const cut = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
function names(list) { list = list.filter(Boolean); if (list.length <= 1) return list[0] || ""; if (list.length > 3) return list.slice(0, 2).join(", ") + " e altri " + (list.length - 2); return list.slice(0, -1).join(", ") + " e " + list[list.length - 1]; }

/* ---------- regole del gioco (copiate dall'app: evaluate, canon, mergedAvail, mergedRate) ---------- */
export const PTS = { done: 50, perHead: 4, headCap: 40, speed: 30, rating: 20, cancelled: -20 };
const VOTE_DAYS = 7;

export function group(people) {
  people = people || {};
  /* come nell'app: "as" punta all'accesso principale, "also" unisce altri accessi; vince la radice più piccola */
  function root(id) {
    const path = [id]; let cur = id;
    for (let n = 0; n < 6; n++) {
      const p = people[cur]; if (!p || !p.as || !people[p.as]) return cur;
      cur = p.as; const i = path.indexOf(cur); if (i > -1) return path.slice(i).sort()[0]; path.push(cur);
    }
    return cur;
  }
  const rep = {};
  {
    const adj = {};
    for (const k in people) {
      const q = people[k]; if (!q || !Array.isArray(q.also)) continue;
      const a = root(k);
      q.also.forEach(o => { if (!people[o]) return; const b = root(o); if (a === b) return; (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); });
    }
    for (const r in adj) {
      if (rep[r]) continue;
      const comp = [r], seen = { [r]: 1 };
      for (let i = 0; i < comp.length; i++) (adj[comp[i]] || []).forEach(y => { if (!seen[y]) { seen[y] = 1; comp.push(y); } });
      const best = comp.slice().sort()[0];
      comp.forEach(x => { rep[x] = best; });
    }
  }
  function canon(id) { const r = root(id); return rep[r] || r; }
  function nameOf(id, fallback) { const c = canon(id), p = people[c], q = people[id]; return (p && p.name) || (q && q.name) || fallback || "?"; }
  const seenOf = id => (people[id] && people[id].seen) || 0;
  function mergedAvail(ev) {
    const out = {}, a = ev.avail || {};
    for (const id in a) {
      const e = a[id]; if (!e) continue;
      const c = canon(id), days = e.days || [], up = e.up || e.at || 0, first = days.length ? (e.at || 0) : null, cur = out[c];
      if (!cur) out[c] = { name: e.name, days, no: !!e.no, at: e.at || 0, up, first };
      else {
        if (first != null && (cur.first == null || first < cur.first)) cur.first = first;
        if (up > cur.up) { cur.name = e.name; cur.days = days; cur.no = !!e.no; cur.at = e.at || 0; cur.up = up; }
      }
    }
    for (const id in out) if (out[id].days.length && out[id].first != null && out[id].first < out[id].at) out[id].at = out[id].first;
    return out;
  }
  function mergedRate(ev) {
    const out = {}, when = {}, r = ev.rate || {};
    for (const id in r) { const c = canon(id), s = seenOf(id); if (!(c in out) || s >= when[c]) { out[c] = r[id]; when[c] = s; } }
    return out;
  }
  function evaluate(ev, now) {
    const avail = mergedAvail(ev), list = [], declined = [];
    for (const id in avail) {
      const a = avail[id]; if (!a) continue;
      if (a.days && a.days.length) list.push({ id, name: nameOf(id, a.name), days: a.days, at: a.at || 0 });
      else if (a.no) declined.push({ id, name: nameOf(id, a.name) });
    }
    list.sort((x, y) => x.at - y.at);
    const days = daysBetween(ev.from, ev.to), firstOk = toISO(new Date(ev.deadline));
    const anyOk = days.some(d => d >= firstOk);
    let best = null;
    days.forEach(d => {
      const all = list.filter(p => p.days.indexOf(d) > -1), inn = all.slice(0, ev.max), ok = !anyOk || d >= firstOk;
      if (ok && (!best || inn.length > best.inn.length)) best = { day: d, inn, wait: all.slice(ev.max) };
    });
    const count = best ? best.inn.length : 0;
    const closed = now >= ev.deadline, reached = count >= ev.min, full = count >= ev.max;
    const today = toISO(new Date(now)), rate = mergedRate(ev), orgC = canon(ev.orgId), stars = [], inIds = {};
    let zeros = 0;
    if (best) best.inn.forEach(p => { inIds[p.id] = 1; });
    for (const id in rate) { if (!inIds[id]) continue; if (rate[id] === 0) zeros++; else if (rate[id] >= 1 && rate[id] <= 5 && id !== orgC) stars.push(+rate[id]); }
    const avg = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : 0;
    const skipped = closed && reached && (rate[orgC] === 0 || (zeros >= 2 && zeros > stars.length));
    const status = closed ? (reached ? (skipped ? "skipped" : "confirmed") : "cancelled") : (full ? "full" : "open");
    const realized = status === "confirmed";
    let score = null;
    if (closed) {
      if (!reached) score = { total: PTS.cancelled };
      else if (skipped) score = { total: 0 };
      else {
        const t0 = Math.max(ev.createdAt, ev.resetAt || 0), tQ = Math.max(best.inn[ev.min - 1].at, t0), win = Math.max(1, ev.deadline - t0);
        const frac = Math.min(1, Math.max(0, (tQ - t0) / win));
        const heads = Math.min(PTS.headCap, PTS.perHead * count), speed = Math.round(PTS.speed * (1 - frac));
        const rb = stars.length ? Math.round((avg - 1) / 4 * PTS.rating) : 0;
        score = { total: PTS.done + heads + speed + rb };
      }
    }
    const dayPassed = closed && reached && best.day <= today;
    return {
      status, closed, reached, realized, skipped, best: count ? best : null, count, people: list, declined, score, rate, avail,
      happened: realized && dayPassed, upcoming: realized && best.day >= today, dayPassed,
      final: closed && (!reached || skipped || today > isoPlus(best.day, VOTE_DAYS))
    };
  }
  return { canon, nameOf, mergedAvail, mergedRate, evaluate };
}

/* classifica di un mese, come nella scheda Contest dell'app */
export function standings(G, events, mk, now) {
  const rows = {}; let pending = 0;
  events.forEach(ev => {
    if (ev.deadline > now || monthKey(ev.deadline) !== mk) return;
    const oc = G.canon(ev.orgId), r = G.evaluate(ev, now), o = rows[oc] || (rows[oc] = { id: oc, name: G.nameOf(ev.orgId, ev.orgName), pts: 0, ok: 0 });
    o.pts += r.score.total; if (r.realized) o.ok++;
    if (!r.final) pending++;
  });
  const list = Object.values(rows).sort((a, b) => b.pts - a.pts || b.ok - a.ok);
  return { list, pending, winner: list[0] && list[0].pts > 0 ? list[0] : null, definitive: pending === 0 };
}

/* ---------- il piano: cosa mandare adesso ----------
   input: { gid, groupName, people, events, ideas, memories, subs:[{uid,prefs}], state, now, appUrl }
   ogni avviso ha delle chiavi: una volta mandato (o scartato al primo giro) non si ripete.
   Dalle 23 alle 8 non parte niente: gli avvisi aspettano il mattino, se hanno ancora senso. */
export const QUIET_FROM = 23, QUIET_TO = 8;
export const isQuiet = now => { const h = new Date(now).getHours(); return h >= QUIET_FROM || h < QUIET_TO; };

export function plan(input) {
  const now = input.now, people = input.people || {}, events = input.events || [], subs = input.subs || [];
  const G = group(people);
  const first = !(input.state && input.state.sent);
  const sent = Object.assign({}, first ? {} : input.state.sent);
  const all = [...new Set(subs.map(s => G.canon(s.uid)))];
  const items = [];
  const d = new Date(now), H = d.getHours(), M = d.getMinutes(), today = toISO(d);
  const gk = input.gid || "main";
  const base = String(input.appUrl || "./");
  const link = id => base + "?g=" + encodeURIComponent(gk) + (id ? "#e-" + id : "");
  const pre = input.groupName ? input.groupName + " · " : "";
  const isNew = k => !sent[k];
  function add(it) { if (it.keys.some(isNew)) items.push(it); }

  /* ---- proposte ---- */
  events.forEach(ev => {
    if (!ev || !ev.id || !ev.deadline || !ev.from || !ev.to) return;
    const id = ev.id, r = G.evaluate(ev, now), org = G.canon(ev.orgId), orgName = G.nameOf(ev.orgId, ev.orgName);
    const t = cut(ev.title, 60), L = link(id), tag = "ev-" + id, I = ev.info || {}, hasInfo = !!(I.place && I.start);
    const av = r.avail, created = ev.createdAt || 0, left = ev.deadline - now;
    const answered = c => !!(av[c] && ((av[c].days && av[c].days.length) || av[c].no));
    const joined = Object.keys(av).filter(c => av[c].days && av[c].days.length);
    const pending = all.filter(c => c !== org && !answered(c));
    const others = all.filter(c => c !== org);
    const where = hasInfo ? cut(I.place.split(",")[0], 40) : "";
    const range = ev.from === ev.to ? fmtDayLong(ev.from) : "dal " + fmtDay(ev.from) + " al " + fmtDay(ev.to);
    const miss = ev.min - r.count, free = ev.max - r.count;
    const statusLine = r.count < ev.min ? (r.count ? (miss === 1 ? "Manca 1 persona" : "Mancano " + miss + " persone") + " per farla." : "Servono almeno " + ev.min + " persone.")
                                         : (free > 0 ? (free === 1 ? "Resta 1 posto." : "Restano " + free + " posti.") : "Posti esauriti, c'è la lista d'attesa.");

    if (!r.closed) {
      /* a chi deve ancora rispondere: un solo avviso per volta, il più urgente */
      const due = {
        new: now - created < 48 * H1,
        d3: left <= 3 * H1 && now - created >= 3 * H1,
        m1: r.count > 0 && miss === 1,
        s2: r.count >= ev.min && ev.max > ev.min && free > 0 && free <= 2,
        d24: left <= 24 * H1 && left > 3 * H1 && now - created >= 6 * H1
      };
      const live = ["new", "d3", "m1", "s2", "d24"].filter(k => due[k] && isNew(k + ":" + id));
      const keys = live.map(k => k + ":" + id);
      if (live[0] === "new")
        add({ keys, cat: "new", to: others, tag, link: L,
          title: pre + "Nuova proposta: " + t,
          body: orgName + " propone " + range + (hasInfo ? ", " + where + (I.cost > 0 ? ", " + euro(I.cost) + " a testa" : ", gratis") : "") + ". " + (r.count >= 2 ? statusLine + " " : "") + "Rispondi entro " + fmtWhen(ev.deadline) + "." });
      else if (live[0] === "d3")
        add({ keys, cat: "seats", to: pending, tag, link: L,
          title: pre + "Si chiude alle " + fmtHour(ev.deadline) + ": " + t, body: "Non hai ancora risposto. " + statusLine + " Basta un tocco per dire se ci sei." });
      else if (live[0] === "m1")
        add({ keys, cat: "seats", to: pending, tag, link: L,
          title: pre + "Ne manca 1! " + t, body: "Con una persona in più si fa. Ci sei? Si chiude " + fmtWhen(ev.deadline) + "." });
      else if (live[0] === "s2")
        add({ keys, cat: "seats", to: pending, tag, link: L,
          title: pre + "Ultimi posti: " + t, body: (free === 1 ? "Resta 1 posto" : "Restano 2 posti") + " su " + ev.max + ". Si chiude " + fmtWhen(ev.deadline) + "." });
      else if (live[0] === "d24")
        add({ keys, cat: "seats", to: pending, tag, link: L,
          title: pre + "Ultime 24 ore: " + t, body: "Non hai ancora risposto. " + statusLine + " Si chiude " + fmtWhen(ev.deadline) + "." });

      /* all'organizzatore: chi si iscrive, minimo raggiunto, tutto esaurito, poco tempo */
      const fresh = joined.filter(c => c !== org && isNew("j:" + id + ":" + c));
      const jk = fresh.map(c => "j:" + id + ":" + c), who = names(fresh.map(c => G.nameOf(c)));
      const said = who ? who + (fresh.length === 1 ? " c'è. " : " ci sono. ") : "";
      const o24 = left <= 24 * H1 && left > 3 * H1 && r.count < ev.min && now - created >= 6 * H1 && isNew("o24:" + id);
      if (r.status === "full" && isNew("of:" + id))
        add({ keys: ["of:" + id, "om:" + id].concat(jk), cat: "org", to: [org], tag, link: L,
          title: pre + "Tutto esaurito: " + t, body: (who ? who + (fresh.length === 1 ? " ha preso" : " hanno preso") + " gli ultimi posti. " : "") + "Siete " + r.count + ": chi arriva ora va in lista d'attesa." });
      else if (r.count >= ev.min && isNew("om:" + id))
        add({ keys: ["om:" + id].concat(jk), cat: "org", to: [org], tag, link: L,
          title: pre + "Minimo raggiunto: " + t, body: said + "Siete " + r.count + ": se resta così, si fa. Le iscrizioni chiudono " + fmtWhen(ev.deadline) + "." });
      else if (o24)
        add({ keys: ["o24:" + id].concat(jk), cat: "org", to: [org], tag, link: L,
          title: pre + "Poco tempo per " + t, body: said + (miss === 1 ? "Manca 1 persona" : "Mancano " + miss + " persone") + " e si chiude " + fmtWhen(ev.deadline) + ". Rimanda la proposta nel gruppo: basta il link." });
      else if (fresh.length)
        add({ keys: jk, cat: "org", to: [org], tag, link: L,
          title: pre + (fresh.length === 1 ? "Nuovo iscritto: " : "Nuovi iscritti: ") + t, body: said + "Siete " + r.count + " su " + ev.min + " minimo, " + ev.max + " posti." });
    }

    /* esito alla chiusura delle iscrizioni (fino a 3 giorni dopo) */
    if (r.closed && now - ev.deadline < 72 * H1) {
      if (r.status === "confirmed") {
        const b = r.best, inn = b.inn.map(p => p.id), wait = b.wait.map(p => p.id);
        const when = fmtDayLong(b.day) + (hasInfo ? ", ore " + I.start + ", " + where : "");
        const quota = I.cost > 0 ? " Quota " + euro(I.cost) + (ev.paypal ? ": il link PayPal è nella scheda." : ".") : "";
        const k = ["ok:" + id].concat(inn.map(c => "in:" + id + ":" + c), wait.map(c => "w:" + id + ":" + c));
        if (isNew("ok:" + id)) {
          add({ keys: k, cat: "outcome", to: [...new Set(inn.concat([org]))], tag, link: L,
            title: pre + "Si fa! " + t, body: cap(when) + ". Siete in " + r.count + "." + quota });
          if (wait.length)
            add({ keys: ["wl:" + id], cat: "outcome", to: wait, tag, link: L,
              title: pre + "Lista d'attesa: " + t, body: "Si fa " + fmtDayLong(b.day) + " ed è al completo. Se si libera un posto ti avviso subito." });
          const off = joined.filter(c => inn.indexOf(c) < 0 && wait.indexOf(c) < 0 && c !== org);
          if (off.length)
            add({ keys: ["nd:" + id], cat: "outcome", to: off, tag, link: L,
              title: pre + "Si fa " + fmtDay(b.day) + ": " + t, body: "Hanno scelto " + fmtDayLong(b.day) + ", un giorno in cui non c'eri. Sarà per la prossima!" });
        }
      } else if (r.status === "cancelled") {
        add({ keys: ["ko:" + id], cat: "outcome", to: [...new Set(joined.concat([org]))], tag, link: L,
          title: pre + "Annullata: " + t, body: "Non si è raggiunto il minimo (" + r.count + " su " + ev.min + "). " + (r.count ? "Riproponila con altre date: chi c'era ci sta." : "Riproponila con altre date.") });
      }
    }

    /* dopo la conferma: si libera un posto, qualcuno si toglie */
    if (r.status === "confirmed" && r.upcoming && sent["ok:" + id]) {
      const inn = r.best.inn.map(p => p.id);
      inn.forEach(c => {
        if (isNew("in:" + id + ":" + c))
          add({ keys: ["in:" + id + ":" + c], cat: "outcome", to: [c], tag, link: L,
            title: pre + "Sei dentro: " + t, body: "Si è liberato un posto: ci sei " + fmtDayLong(r.best.day) + (hasInfo ? ", ore " + I.start + ", " + where : "") + "." });
      });
      const gone = Object.keys(sent).filter(k => k.indexOf("in:" + id + ":") === 0).map(k => k.slice(("in:" + id + ":").length))
        .filter(c => inn.indexOf(c) < 0 && c !== org && isNew("out:" + id + ":" + c));
      if (gone.length)
        add({ keys: gone.map(c => "out:" + id + ":" + c), cat: "org", to: [org], tag, link: L,
          title: pre + "Cambio di programma: " + t, body: names(gone.map(c => G.nameOf(c))) + (gone.length === 1 ? " non c'è più" : " non ci sono più") + ". Ora siete " + r.count + "." });
    }

    /* promemoria a chi partecipa */
    if (r.status === "confirmed" && r.best && r.best.day >= today) {
      const b = r.best, inn = b.inn.map(p => p.id), dU = daysTo(today, b.day);
      const timed = hasInfo && /^\d\d:\d\d$/.test(I.start);
      const startMs = timed ? atTime(b.day, I.start) : 0;
      const meet = I.meet ? " Ritrovo: " + cut(I.meet, 50) + (I.meetTime ? " alle " + I.meetTime : "") + "." : "";
      const bring = I.bring ? " Porta: " + cut(I.bring, 60) + "." : "";
      const quota = I.cost > 0 ? " Quota " + euro(I.cost) + (ev.paypal ? ", si paga dal link nella scheda" : "") + "." : "";
      const fresh = sent["ok:" + id] && now - sent["ok:" + id] < 20 * H1;
      const lead = timed ? Math.max(0, startMs - (I.meetTime && /^\d\d:\d\d$/.test(I.meetTime) && I.meetTime < I.start ? atTime(b.day, I.meetTime) : startMs)) : 0;
      const r2 = timed && startMs - lead - now <= 2 * H1 + 15 * 60e3 && startMs > now;
      if ((dU === 7 || dU === 6) && H >= 10 && !fresh)
        add({ keys: ["r7:" + id], cat: "remind", to: inn, tag, link: L,
          title: pre + "Tra " + dU + " giorni: " + t, body: cap(fmtDayLong(b.day)) + (hasInfo ? ", ore " + I.start + ", " + where : "") + ". Siete in " + r.count + "." + quota });
      if ((dU === 3 || dU === 2) && H >= 10 && !fresh)
        add({ keys: ["r3:" + id, "r7:" + id], cat: "remind", to: inn, tag, link: L,
          title: pre + (dU === 2 ? "Dopodomani: " : "Tra 3 giorni: ") + t, body: cap(fmtDayLong(b.day)) + (hasInfo ? ", ore " + I.start + ", " + where : "") + "." + quota + bring });
      if (dU === 0 && r2)
        add({ keys: ["r2:" + id, "r0:" + id, "r3:" + id, "r7:" + id], cat: "remind", to: inn, tag, link: L,
          title: pre + "Tra poco: " + t, body: "Si comincia alle " + I.start + ", " + cut(I.place, 60) + "." + meet + bring });
      else if (dU === 0 && H >= 9 && (!timed || now < startMs))
        add({ keys: ["r0:" + id, "r3:" + id, "r7:" + id], cat: "remind", to: inn, tag, link: L,
          title: pre + "Oggi: " + t, body: (hasInfo ? "Ore " + I.start + ", " + cut(I.place, 60) + "." : "È oggi!") + meet + bring + quota });
    }

    /* modifiche dell'organizzatore (ultime 48 ore) */
    {
      const to = Object.keys(av).filter(c => c !== org && answered(c));
      const ed = (Array.isArray(ev.edits) ? ev.edits : []).filter(x => x && x.at > now - 48 * H1 && x.at > created + 60e3);
      const keys = ed.map(x => "e:" + id + ":" + x.at), texts = ed.filter(x => isNew("e:" + id + ":" + x.at)).map(x => cut(x.text, 90));
      const ia = I.editedAt || 0;
      const infoOnly = ia > now - 48 * H1 && ia > created + 120e3 && !ed.some(x => Math.abs(x.at - ia) < 5 * 60e3) && isNew("i:" + id + ":" + ia);
      if (infoOnly) { keys.push("i:" + id + ":" + ia); texts.push("dettagli aggiornati (luogo, orari o costi)"); }
      if (texts.length && !(r.closed && !r.reached))
        add({ keys, cat: "changes", to, tag, link: L,
          title: pre + "Modificata: " + t, body: orgName + " ha cambiato: " + texts.join(" · ") });
    }

    /* bigliettini (ultime 24 ore): a chi organizza, a chi ha risposto, a chi ha scritto; mai a chi l'ha scritto */
    {
      const notes = [];
      for (const u in (ev.notes || {})) (Array.isArray(ev.notes[u]) ? ev.notes[u] : []).forEach(n => {
        if (n && n.at > now - 24 * H1) notes.push({ by: G.canon(u), name: G.nameOf(u, n.name), text: n.text, at: n.at, key: "n:" + id + ":" + u + ":" + n.at });
      });
      const fresh = notes.filter(n => isNew(n.key)).sort((a, b) => a.at - b.at);
      if (fresh.length) {
        const pool = new Set([org].concat(Object.keys(av).filter(answered), notes.map(n => n.by)));
        const byBody = {};
        pool.forEach(c => {
          const mine = fresh.filter(n => n.by !== c); if (!mine.length) return;
          const last = mine[mine.length - 1];
          const body = last.name + ": " + cut(last.text, 110) + (mine.length > 1 ? " (+" + (mine.length - 1) + (mine.length === 2 ? " altro)" : " altri)") : "");
          (byBody[body] = byBody[body] || []).push(c);
        });
        const keys = fresh.map(n => n.key);
        const bodies = Object.keys(byBody);
        if (!bodies.length) items.push({ keys, cat: "chat", to: [], tag, link: L, title: "", body: "" });
        bodies.forEach((body, i) => items.push({ keys: i ? [] : keys, cat: "chat", to: byBody[body], tag, link: L,
          title: pre + "Bigliettino su " + t, body }));
      }
    }

    /* voti: il giorno dopo e, a chi non ha votato, quattro giorni dopo */
    if (r.status === "confirmed" && r.dayPassed) {
      const inn = r.best.inn.map(p => p.id).filter(c => c !== org && !(c in r.rate));
      if (today === isoPlus(r.best.day, 1) && H >= 11)
        add({ keys: ["v:" + id], cat: "rate", to: inn, tag, link: L,
          title: pre + "Com'è andata? " + t, body: "Dai un voto da 1 a 5: conta per il contest di " + orgName + ". Ci metti un secondo." });
      if (today === isoPlus(r.best.day, 5) && H >= 11)
        add({ keys: ["v5:" + id, "v:" + id], cat: "rate", to: inn, tag, link: L,
          title: pre + "Ultimi giorni per votare: " + t, body: "Il voto si chiude tra 2 giorni. Senza voti " + orgName + " perde punti nel contest." });
    }
  });

  /* ---- foto (ricordi) delle ultime 24 ore ---- */
  {
    const byEv = {};
    (input.memories || []).forEach(m => { if (m && m.id && m.eventId && (m.createdAt || 0) > now - 24 * H1 && isNew("p:" + m.id)) (byEv[m.eventId] = byEv[m.eventId] || []).push(m); });
    Object.keys(byEv).forEach(eid => {
      const ev = events.filter(e => e.id === eid)[0], list = byEv[eid];
      const keys = list.map(m => "p:" + m.id);
      if (!ev) { items.push({ keys, cat: "chat", to: [], title: "", body: "" }); return; }
      const r = G.evaluate(ev, now), mine = c => list.every(m => G.canon(m.byId) === c);
      const to = [...new Set((r.best ? r.best.inn.map(p => p.id) : []).concat([G.canon(ev.orgId)]))].filter(c => !mine(c));
      const who = [...new Set(list.map(m => G.nameOf(m.byId, m.byName)))];
      items.push({ keys, cat: "chat", to, tag: "ev-" + eid, link: link(eid),
        title: pre + "Nuovi ricordi: " + cut(ev.title, 60), body: names(who) + (who.length > 1 ? " hanno attaccato " : " ha attaccato ") + (list.length === 1 ? "una foto." : list.length + " foto.") });
    });
  }

  /* ---- idee (spente di default) ---- */
  (input.ideas || []).forEach(x => {
    if (!x || !x.id || (x.createdAt || 0) <= now - 48 * H1) return;
    const by = G.canon(x.byId);
    add({ keys: ["id:" + x.id], cat: "ideas", to: all.filter(c => c !== by), link: link(""), tag: "idee",
      title: pre + "Nuova idea nel barattolo", body: G.nameOf(x.byId, x.byName) + ": " + cut(x.text, 120) });
  });

  /* ---- contest e spunti ---- */
  {
    const cur = monthKey(now), prev = shiftMonth(cur, -1), S = standings(G, events, prev, now);
    const hadAny = events.some(ev => monthKey(ev.deadline) === prev && ev.deadline <= now);
    if (d.getDate() === 1 && H >= 10) {
      const w = S.winner;
      add({ keys: ["c:" + prev].concat(S.definitive && w ? ["cw:" + prev] : []), cat: "contest", to: all, link: link(""), tag: "contest",
        title: pre + "Contest di " + monthLabel(prev),
        body: !hadAny ? "Mese senza attività. Questo si riparte da zero: proponi tu la prima!"
          : (w ? (S.definitive ? "Vince " + w.name + " con " + w.pts + " punti. Complimenti! " : "In testa " + w.name + " con " + w.pts + " punti: manca qualche voto per l'ufficialità. ") : "Nessuno ha fatto punti. ") + "Nuovo mese, classifica azzerata." });
    } else if (S.winner && S.definitive && d.getDate() <= 15 && H >= 10 && sent["c:" + prev])
      add({ keys: ["cw:" + prev], cat: "contest", to: all, link: link(""), tag: "contest",
        title: pre + "È ufficiale: vince " + S.winner.name, body: "Contest di " + monthLabel(prev) + ": " + S.winner.pts + " punti. Tocca a voi batterlo questo mese." });
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if (d.getDate() === last - 3 && H >= 18) {
      const C = standings(G, events, cur, now);
      add({ keys: ["ce:" + cur], cat: "contest", to: all, link: link(""), tag: "contest",
        title: pre + "Ultimi giorni del contest", body: (C.list.length ? "In testa c'è " + C.list[0].name + ". " : "Classifica ancora vuota. ") + "Valgono le proposte che chiudono le iscrizioni entro il " + last + " " + fmt(d, { month: "long" }) + "." });
    }
    /* serie di settimane a rischio (giovedì sera) e agenda vuota (venerdì a pranzo) */
    const weeks = {}; let anyOpen = false, anySoon = false;
    events.forEach(ev => { if (!ev || !ev.deadline || !ev.from) return; const r = G.evaluate(ev, now); if (!r.closed) anyOpen = true; if (r.realized) { weeks[weekIdx(r.best.day)] = 1; if (r.upcoming) anySoon = true; } });
    const wk = weekIdx(today);
    let streak = 0, i = wk - 1; while (weeks[i]) { streak++; i--; }
    if (d.getDay() === 4 && H >= 18 && !weeks[wk] && streak > 0)
      add({ keys: ["st:" + wk], cat: "contest", to: all, link: link(""), tag: "serie",
        title: pre + "La serie è a rischio", body: plural(streak, "settimana", "settimane") + " di fila con un'attività insieme. Per non spezzarla ne serve una entro domenica: ke facciamo?" });
    if (d.getDay() === 5 && H >= 12 && !anyOpen && !anySoon && events.length)
      add({ keys: ["q:" + wk], cat: "contest", to: all, link: link(""), tag: "vuota",
        title: pre + "Agenda vuota", body: "Nessuna proposta aperta e niente in programma. Ke facciamo stasera? Proponi tu, bastano due minuti." });
  }

  /* primo giro: segno tutto come già visto, senza mandare niente */
  if (first) {
    items.forEach(it => it.keys.forEach(k => { sent[k] = now; }));
    return { sends: [], state: { sent: prune(sent, now), at: now, since: now }, quiet: false, first: true };
  }
  if (isQuiet(now)) return { sends: [], state: { sent: prune(sent, now), at: now, since: input.state.since || now }, quiet: true };
  const sends = [];
  items.forEach(it => {
    it.keys.forEach(k => { sent[k] = now; });
    const to = [...new Set(it.to.filter(Boolean))];
    if (to.length && it.title) sends.push({ cat: it.cat, to, title: it.title, body: it.body, link: it.link, tag: it.tag || "" });
  });
  return { sends, state: { sent: prune(sent, now), at: now, since: input.state.since || now }, quiet: false };
}
function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
/* le chiavi vecchie (oltre 120 giorni) non servono più */
function prune(sent, now) { const out = {}; for (const k in sent) if (sent[k] > now - 120 * D1) out[k] = sent[k]; return out; }

/* a quali dispositivi va ogni avviso: rispetta le preferenze di ognuno */
export function route(sends, subs, people) {
  const G = group(people), out = [];
  sends.forEach(s => {
    const to = new Set(s.to);
    subs.forEach(sub => {
      if (!sub.token || !to.has(G.canon(sub.uid)) || !wants(sub.prefs, s.cat)) return;
      out.push({ ref: sub.ref, token: sub.token, cat: s.cat, title: s.title, body: s.body, link: s.link, tag: s.tag });
    });
  });
  /* stesso dispositivo, stesso avviso: uno solo */
  const seen = new Set();
  return out.filter(m => { const k = m.token + "|" + m.title + "|" + m.body; if (seen.has(k)) return false; seen.add(k); return true; });
}

/* ---------- avvisi scritti a mano dal fondatore ----------
   notices: [{id, title, body, to:"all"|"event"|"person", ref, urgent, by, byName, createdAt}] ancora "in coda".
   A tutto il gruppo al massimo uno al giorno. Di notte aspettano, se non sono urgenti. */
export function planNotices(input) {
  const now = input.now, people = input.people || {}, events = input.events || [], subs = input.subs || [];
  const G = group(people), sent = Object.assign({}, (input.state && input.state.sent) || {});
  const all = [...new Set(subs.map(s => G.canon(s.uid)))];
  const gk = input.gid || "main", base = String(input.appUrl || "./");
  const pre = input.groupName ? input.groupName + " · " : "";
  const day = toISO(new Date(now)), quiet = isQuiet(now);
  const sends = [], updates = [];
  (input.notices || []).slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(n => {
    if (!n || !n.id) return;
    if (sent["b:" + n.id]) { updates.push({ id: n.id, status: "sent" }); return; }   // già spedito, mancava solo l'aggiornamento
    if (quiet && !n.urgent) return;                                                  // aspetta le 8
    let to = [], link = base + "?g=" + encodeURIComponent(gk);
    if (n.to === "all") {
      if (sent["ball:" + day]) { updates.push({ id: n.id, status: "skipped", reason: "limite" }); return; }
      sent["ball:" + day] = now; to = all;
    } else if (n.to === "event") {
      const ev = events.filter(e => e.id === n.ref)[0];
      if (!ev) { updates.push({ id: n.id, status: "skipped", reason: "proposta" }); return; }
      const r = G.evaluate(ev, now);
      const ids = r.status === "confirmed" || r.status === "skipped" ? r.best.inn.map(p => p.id) : Object.keys(r.avail).filter(c => r.avail[c].days && r.avail[c].days.length);
      to = [...new Set(ids.concat([G.canon(ev.orgId)]))];
      link += "#e-" + ev.id;
    } else if (n.to === "person") {
      if (!n.ref) { updates.push({ id: n.id, status: "skipped", reason: "persona" }); return; }
      to = [G.canon(n.ref)];
    } else { updates.push({ id: n.id, status: "skipped", reason: "destinatari" }); return; }
    sent["b:" + n.id] = now;
    const body = cut(n.body, 240) + (n.byName ? "\n— " + cut(n.byName, 30) : "");
    sends.push({ noticeId: n.id, cat: "notice", to, title: pre + cut(n.title, 60), body, link, tag: "avviso-" + n.id });
  });
  const state = Object.assign({}, input.state || {}, { sent });
  return { sends, updates, state };
}
