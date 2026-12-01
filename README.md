# KFS · ke facciamo stasera?

L'agenda del gruppo WhatsApp: proponi un'attività, segna quando ci sei, vinci il contest del mese.
Il sito è `index.html` (un file solo) servito da GitHub Pages. I dati stanno su Firebase (piano gratuito).

## Notifiche

- **Sul telefono**: dalla pagina «Io» si accendono e si sceglie di cosa essere avvisati.
  Su iPhone servono KFS sulla schermata Home e iOS 16.4 o successivo.
- **Il motore** (`engine/`) gira su GitHub Actions (`.github/workflows/notifiche.yml`). GitHub da solo lo avvia di rado,
  quindi lo sveglia ogni 10 minuti uno script Google Apps Script di Vittorio («KFS · sveglia del motore notifiche»)
  con un token che può solo avviare questo lavoro. Il programma interno di GitHub resta come riserva. Il motore
  legge l'agenda, decide cosa mandare (`engine/core.mjs`) e spedisce con Firebase Cloud Messaging.
  Dalle 23 alle 8 non manda niente: gli avvisi aspettano il mattino.
- Cosa avvisa: nuove proposte · ultime 24 e 3 ore per chi non ha risposto · ne manca 1 · ultimi posti ·
  si fa / annullata / lista d'attesa / si è liberato un posto · promemoria 7 e 3 giorni prima, il giorno stesso e 2 ore prima ·
  modifiche · bigliettini e foto · all'organizzatore: nuovi iscritti, minimo raggiunto, tutto esaurito, poco tempo ·
  voto il giorno dopo · contest del mese · serie a rischio e agenda vuota · idee (spente di default).
- **Avvisi del fondatore**: dalla pagina «Io» il fondatore scrive un messaggio a tutto il gruppo (uno al giorno),
  a chi partecipa a una proposta o a una persona. Va in coda su Firebase e il motore lo spedisce al giro successivo.
- I log di GitHub Actions sono pubblici: il motore ci scrive solo numeri, mai nomi o testi.

### Messa in funzione (una volta)

1. Firebase → Impostazioni progetto → **Account di servizio** → «Genera nuova chiave privata»: scarica un file JSON.
2. Qui su GitHub → Settings → Secrets and variables → Actions → **New repository secret**:
   nome `FIREBASE_SA`, valore = tutto il contenuto del file JSON. Poi cancella il file dal computer.
3. Firebase → Firestore → Regole: pubblica `firestore.rules`.
4. Firebase → Authentication → Impostazioni → Domini autorizzati: aggiungi `fl2026vm.github.io`.
5. Actions → «Notifiche KFS» → Run workflow (con «Solo prova» spuntato) per vedere cosa manderebbe.

La chiave di servizio non va mai scritta nei file del repository: resta solo nel segreto.

### Collaudi

```
cd engine && npm install && npm test
```
