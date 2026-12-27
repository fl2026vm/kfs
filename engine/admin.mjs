/* KFS · manutenzione dell'archivio, lanciata a mano da GitHub Actions (workflow «Manutenzione KFS»).
   AZIONE=cerca    elenca le proposte di tutte le comitive. L'elenco esce cifrato con la chiave pubblica admin.pub.pem:
                   il log è pubblico, in chiaro si stampano solo numeri; lo legge solo chi ha la chiave privata.
   AZIONE=elimina  PERCORSO=kfs_events/<id> oppure kfs_g/<comitiva>/events/<id>: cancella la proposta e i suoi ricordi. */
import { readFileSync } from "node:fs";
import { publicEncrypt, randomBytes, createCipheriv, constants } from "node:crypto";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const AZIONE = process.env.AZIONE || "", PERCORSO = (process.env.PERCORSO || "").trim();
if (!process.env.FIREBASE_SA) { console.log("::error::Manca il segreto FIREBASE_SA."); process.exit(1); }
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = getFirestore();
const ms = v => (v && typeof v.toMillis === "function" ? v.toMillis() : (typeof v === "number" ? v : 0));

function seal(obj) {
  const key = randomBytes(32), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  const k = publicEncrypt({ key: readFileSync(new URL("./admin.pub.pem", import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  return [k, iv, c.getAuthTag(), data].map(b => b.toString("base64")).join(".");
}

if (AZIONE === "cerca") {
  const out = [];
  const add = snap => snap.forEach(d => {
    const x = d.data();
    out.push({ p: d.ref.path, t: x.title || "", o: x.orgName || "", f: x.from || "", to: x.to || "", dl: x.deadline || 0, c: ms(x.createdAt), a: Object.keys(x.avail || {}).length });
  });
  add(await db.collection("kfs_events").get());
  add(await db.collectionGroup("events").get());
  console.log("Proposte trovate:", out.length);
  console.log("CIFRATO " + seal(out));
} else if (AZIONE === "elimina") {
  const m = /^(kfs_events|kfs_g\/([\w-]+)\/events)\/([\w-]+)$/.exec(PERCORSO);
  if (!m) { console.log("::error::Percorso non valido."); process.exit(1); }
  const ref = db.doc(PERCORSO), snap = await ref.get();
  if (!snap.exists) { console.log("::warning::La proposta non c'è (forse è già stata eliminata)."); process.exit(0); }
  const mem = await db.collection(m[2] ? `kfs_g/${m[2]}/memories` : "kfs_memories").where("eventId", "==", m[3]).get();
  const batch = db.batch();
  mem.forEach(d => batch.delete(d.ref));
  batch.delete(ref);
  await batch.commit();
  console.log("Proposta eliminata: 1 · ricordi eliminati:", mem.size);
} else { console.log("::error::Azione sconosciuta."); process.exit(1); }
