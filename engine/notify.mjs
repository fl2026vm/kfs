/* KFS · invio delle notifiche. Lo lancia GitHub Actions ogni 15 minuti.
   Legge l'agenda di ogni comitiva da Firestore, decide cosa mandare (core.mjs) e lo spedisce con Firebase Cloud Messaging.
   Variabili:  FIREBASE_SA  la chiave del service account (JSON), messa nei segreti del repository
               APP_URL      l'indirizzo del sito, es. https://fl2026vm.github.io/kfs/
               DRY=1        prova: dice quanti avvisi manderebbe, non spedisce e non salva niente
   Il repository è pubblico e lo sono anche i log: qui non si stampano mai nomi, titoli o testi, solo numeri. */
process.env.TZ = "Europe/Rome";
import { readFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { plan, planNotices, route, group, D1 } from "./core.mjs";

const DRY = !!process.env.DRY;
const APP_URL = (process.env.APP_URL || "").replace(/\/?$/, "/");
if (!process.env.FIREBASE_SA) { console.log("::warning::Manca il segreto FIREBASE_SA: il motore è fermo finché non lo aggiungi (vedi README)."); process.exit(0); }
let sa;
try { sa = JSON.parse(process.env.FIREBASE_SA); } catch (e) { console.error("FIREBASE_SA non è un JSON valido: incolla tutto il file della chiave, graffe comprese."); process.exit(1); }
initializeApp({ credential: cert(sa) });
const db = getFirestore(), fcm = getMessaging();

const ms = v => (v && typeof v.toMillis === "function" ? v.toMillis() : (typeof v === "number" ? v : 0));
function docs(snap) {
  const out = [];
  snap.forEach(d => {
    const x = d.data(); x.id = d.id; x.createdAt = ms(x.createdAt);
    if (x.avail) for (const k in x.avail) if (x.avail[k]) x.avail[k].at = ms(x.avail[k].at);
    if (x.info && x.info.editedAt) x.info.editedAt = ms(x.info.editedAt);
    out.push(x);
  });
  return out;
}

async function loadGroup(gid) {
  const col = n => (gid ? db.collection("kfs_g").doc(gid).collection(n) : db.collection("kfs_" + n));
  const gk = gid || "main", now = Date.now();
  const [evS, pS, iS, mS, sS, st, meta, nS] = await Promise.all([
    col("events").where("createdAt", ">", new Date(now - 75 * D1)).orderBy("createdAt", "desc").limit(150).get(),   // bastano gli ultimi 75 giorni: meno letture su Firebase
    col("people").get(),
    col("ideas").orderBy("createdAt", "desc").limit(30).get(),
    col("memories").where("createdAt", ">", new Date(now - 2 * D1)).get(),
    db.collection("kfs_push").where("g", "==", gk).get(),
    db.collection("kfs_notify").doc(gk).get(),
    gid ? db.collection("kfs_g").doc(gid).collection("meta").doc("info").get() : null,
    col("broadcast").where("status", "==", "queued").get()
  ]);
  const people = {};
  pS.forEach(d => { const x = d.data(); people[d.id] = { name: x.name || "", seen: ms(x.seen), as: typeof x.as === "string" ? x.as : "", also: Array.isArray(x.also) ? x.also.filter(v => typeof v === "string") : [] }; });
  const subs = [];
  sS.forEach(d => { const x = d.data(); if (x.token) subs.push({ ref: d.ref, uid: x.uid, token: x.token, prefs: x.prefs || {} }); });
  return {
    gid, gk, people, subs, events: docs(evS), ideas: docs(iS), memories: docs(mS), notices: docs(nS), noticeRef: id => col("broadcast").doc(id),
    state: st.exists ? st.data() : null, groupName: meta && meta.exists ? (meta.data().name || "") : ""
  };
}

async function deliver(msgs) {
  let ok = 0, bad = 0, gone = 0;
  for (let i = 0; i < msgs.length; i += 500) {
    const batch = msgs.slice(i, i + 500);
    const res = await fcm.sendEach(batch.map(m => ({
      token: m.token,
      data: { title: m.title, body: m.body, link: m.link, tag: m.tag, cat: m.cat },
      webpush: { headers: { Urgency: "high", TTL: String(2 * 86400) } }
    })));
    for (let j = 0; j < res.responses.length; j++) {
      const r = res.responses[j];
      if (r.success) { ok++; continue; }
      bad++;
      const code = (r.error && r.error.code) || "";
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") {
        gone++; await batch[j].ref.update({ token: "" }).catch(() => {});
      } else console.warn("invio non riuscito:", code, r.error && r.error.message);
    }
  }
  return { ok, bad, gone };
}

/* avviso a tutta la prima comitiva lanciato da GitHub («Run workflow»): il testo si legge dall'evento, non dalle variabili,
   così non finisce nei log pubblici. Va in coda come un avviso del fondatore scritto dall'app e parte in questo stesso giro. */
{
  let inp = {};
  try { if (process.env.GITHUB_EVENT_PATH) inp = (JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).inputs) || {}; } catch (e) {}
  const testo = String(inp.avviso_testo || "").trim(), titolo = String(inp.avviso_titolo || "").trim();
  if (testo && !DRY) {
    await db.collection("kfs_broadcast").add({ title: (titolo || "KFS").slice(0, 60), body: testo.slice(0, 240), to: "all", ref: "", urgent: inp.avviso_urgente === true || inp.avviso_urgente === "true",
      by: "github", byName: String(inp.avviso_firma || "Vittorio").slice(0, 40), key: "", createdAt: new Date(), status: "queued" });
    console.log("Avviso a tutti messo in coda da GitHub.");
  }
}

const groups = [""];
(await db.collection("kfs_g").listDocuments()).forEach(ref => groups.push(ref.id));

/* prova dal motore: PROVA_A=Nome manda una notifica a tutti i telefoni di quella persona, e basta */
if (process.env.PROVA_A) {
  const want = process.env.PROVA_A.trim().toLowerCase(); let n = 0;
  for (const gid of groups) {
    const g = await loadGroup(gid), G = group(g.people);
    const all = await db.collection("kfs_push").where("g", "==", g.gk).get();
    all.forEach(d => { const x = d.data(); console.log("[" + g.gk + "] dispositivo:", x.ua || "?", "·", x.token ? "acceso" : "spento"); });
    const mine = g.subs.filter(s => G.nameOf(s.uid).trim().toLowerCase() === want);
    if (!mine.length) continue;
    const r = await deliver(mine.map(s => ({ ref: s.ref, token: s.token, cat: "prova", title: "KFS · prova dal motore",
      body: "Funziona! Da qui arriveranno nuove proposte, ultimi posti, conferme e promemoria.", link: APP_URL + "?g=" + g.gk, tag: "prova" })));
    n += r.ok; console.log("[" + g.gk + "]", mine.length, "telefoni trovati · spediti", r.ok, "· non riusciti", r.bad);
  }
  console.log(n ? "Prova spedita." : "Nessun telefono con le notifiche accese per quel nome.");
  process.exit(0);
}

let total = 0;
for (const gid of groups) {
  const g = await loadGroup(gid);
  const now = Date.now();
  const p = plan({ gid: g.gid, groupName: g.groupName, people: g.people, events: g.events, ideas: g.ideas, memories: g.memories, subs: g.subs, state: g.state, now, appUrl: APP_URL });
  const msgs = route(p.sends, g.subs, g.people);
  const N = planNotices({ gid: g.gid, groupName: g.groupName, people: g.people, events: g.events, subs: g.subs, notices: g.notices, state: p.state, now, appUrl: APP_URL });
  const tag = "[" + g.gk + "]";
  if (p.first) console.log(tag, "primo giro: segno come già visti", Object.keys(p.state.sent).length, "avvisi passati, non mando niente.");
  else if (p.quiet) console.log(tag, "ore di silenzio: riprovo dopo le 8.");
  const byCat = {}; p.sends.forEach(x => { byCat[x.cat] = (byCat[x.cat] || 0) + 1; });
  console.log(tag, g.events.length, "proposte,", g.subs.length, "dispositivi con notifiche,", p.sends.length, "avvisi", JSON.stringify(byCat) + ",", msgs.length, "messaggi,", g.notices.length, "avvisi del fondatore in coda.");
  if (DRY) continue;
  if (msgs.length) { const r = await deliver(msgs); total += r.ok; console.log(tag, "spediti", r.ok, "· non riusciti", r.bad, "· dispositivi spenti", r.gone); }
  /* avvisi del fondatore: uno per volta, così ognuno sa a quante persone è arrivato */
  const G = group(g.people);
  for (const s of N.sends) {
    const m = route([s], g.subs, g.people);
    const r = m.length ? await deliver(m) : { ok: 0, bad: 0 };
    total += r.ok;
    const reached = new Set(m.map(x => G.canon((g.subs.filter(z => z.token === x.token)[0] || {}).uid)));
    await g.noticeRef(s.noticeId).update({ status: "sent", sentAt: new Date(), people: reached.size, phones: r.ok }).catch(e => console.warn("aggiornamento avviso:", e.message));
    console.log(tag, "avviso del fondatore: destinatari", s.to.length, "· persone raggiunte", reached.size, "· telefoni", r.ok);
  }
  for (const u of N.updates) await g.noticeRef(u.id).update(u.reason ? { status: u.status, reason: u.reason } : { status: u.status }).catch(() => {});
  await db.collection("kfs_notify").doc(g.gk).set(N.state);
}
console.log(DRY ? "Prova finita: niente spedito, niente salvato." : "Fatto: " + total + " notifiche spedite.");
process.exit(0);
