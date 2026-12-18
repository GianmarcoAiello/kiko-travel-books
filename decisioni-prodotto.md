# Kiko Travel Books — Decisioni di prodotto

> **Documento di ripartenza**
>
> Questo documento raccoglie le decisioni e gli orientamenti emersi dal brainstorming iniziale. Descrive ciò che è stato concordato, distinguendolo dalle scelte tecniche ancora aperte. Non sostituisce una specifica tecnica definitiva.

## 1. Concept

**Kiko Travel Books** è una piattaforma basata su **Vercel Eve** che genera guide di viaggio per bambini, personalizzate sul viaggio che la famiglia sta per fare.

Il genitore, oppure un amico o un parente che vuole fare un regalo, inserisce una destinazione e le tappe del viaggio — o chiede al sistema di suggerirle — e riceve una guida illustrata, principalmente in formato PDF stampabile.

La guida contiene informazioni, curiosità, mappe e giochi legati ai luoghi che il bambino visiterà realmente.

### Promessa di prodotto

> **Una guida di viaggio personalizzata per bambini, costruita sui luoghi che visiteranno davvero.**

Il riferimento editoriale è una sorta di **Lonely Planet per bambini**: non un diario di viaggio e non soltanto un activity book generico.

## 2. Obiettivo del prodotto

Il prodotto deve aiutare il bambino a partecipare al viaggio:

- preparandosi alla destinazione;
- conoscendo in anticipo i luoghi da visitare;
- riconoscendo monumenti, elementi e dettagli durante la visita;
- svolgendo attività collegate a ciò che vede;
- comprendendo curiosità e informazioni in un linguaggio adatto alla sua età;
- vivendo il viaggio come un’esplorazione, senza trasformare la guida in un diario personale.

## 3. Clienti principali

### Acquirente per uso proprio

Genitori che stanno organizzando un viaggio e vogliono coinvolgere il bambino prima e durante la partenza.

### Acquirente regalo

Amici e parenti che vogliono regalare una guida a una famiglia o a un bambino che sta per viaggiare.

Questa seconda modalità è importante: il prodotto deve poter essere acquistato anche senza conoscere ogni dettaglio dell’itinerario o senza dover configurare un libro complesso.

## 4. Tipi di guida

La piattaforma dovrà supportare due modalità principali.

### 4.1 Guide generiche pronte all’uso

Guide su destinazioni o temi, valide per molte famiglie e acquistabili direttamente.

Esempi iniziali possibili:

- Giappone;
- Roma;
- Parigi;
- Londra;
- New York.

Le guide generiche servono a:

- mostrare concretamente il prodotto;
- offrire esempi e pagine campione;
- rendere il prodotto facilmente regalabile;
- creare un catalogo editoriale;
- validare formato, contenuti, attività e linguaggio;
- fornire un benchmark qualitativo per le guide personalizzate.

Le prime guide potranno essere più curate e controllate rispetto a una generazione completamente libera. Questo non contraddice l’uso di Eve: consente di costruire e validare la grammatica editoriale prima di automatizzarla completamente.

### 4.2 Guide personalizzate

Guide generate a partire da:

- destinazione;
- tappe inserite dal genitore;
- eventuale numero di giorni e ordine delle tappe;
- fascia d’età;
- preferenze semplici sulle attività.

Il sistema può anche suggerire un itinerario o completare quello inserito dall’utente, ma il genitore deve poterlo confermare e modificare prima della generazione finale.

La guida personalizzata deve apparire come una nuova uscita della stessa collana delle guide generiche, non come un prodotto tecnicamente o visivamente estraneo.

## 5. Cosa il prodotto è e cosa non è

### Il prodotto è

- una guida turistica illustrata per bambini;
- un prodotto editoriale personalizzato;
- un supporto per preparare il viaggio;
- una raccolta di contenuti collegati a luoghi reali;
- un PDF stampabile nell’MVP;
- una guida modulare con attività selezionate dal sistema;
- una piattaforma di generazione coordinata da agenti Eve.

### Il prodotto non è

- un diario di viaggio;
- un’app di navigazione;
- una mappa per orientarsi fisicamente;
- un chatbot generico per bambini;
- un avatar digitale del bambino;
- un prodotto che richiede il nome del bambino;
- un prodotto che richiede la personalizzazione del volto o dell’aspetto del bambino;
- un servizio audio obbligatorio;
- un servizio di stampa obbligatorio nell’MVP.

## 6. Ruolo della mascotte Kiko

**Kiko** è il nome temporaneo della mascotte proprietaria.

Kiko serve a:

- dare un’identità di brand alla collana;
- rendere riconoscibili le guide;
- dare continuità alla voce editoriale;
- introdurre sezioni e attività;
- spiegare curiosità con tono amichevole;
- incoraggiare il bambino durante l’esplorazione.

Kiko è soprattutto una mascotte editoriale comune a tutti i prodotti. Non è obbligatorio che rappresenti il bambino, che conosca il suo nome o che funzioni come assistente conversazionale personale.

La piattaforma Eve genera e verifica la guida; Kiko è la voce narrativa e visiva che caratterizza il risultato.

### Principi per Kiko

Kiko dovrà avere una guida editoriale stabile con:

- personalità;
- tono;
- lessico;
- livello di entusiasmo;
- regole per spiegare storia e cultura;
- comportamenti da evitare;
- regole di rappresentazione visiva;
- separazione chiara tra fatti reali e fantasia narrativa.

Kiko può usare immaginazione e metafore, ma non deve presentare come fatti storici eventi inventati.

## 7. Personalizzazione

La personalizzazione principale riguarda il **viaggio**, non l’identità del bambino.

### Personalizzazioni importanti

- destinazione;
- tappe da visitare;
- ordine o raggruppamento delle tappe;
- eventuale numero di giorni;
- fascia d’età;
- attività da includere o escludere;
- livello generale di approfondimento.

### Personalizzazioni non necessarie nell’MVP

- nome del bambino;
- avatar;
- somiglianza fisica;
- foto del bambino;
- profilo psicologico dettagliato;
- prompt liberi per ogni pagina;
- scelta di font, colori o layout;
- revisione di ogni curiosità o testo.

La personalizzazione deve essere percepita come forte perché la guida parla dei luoghi che la famiglia visiterà davvero, senza richiedere al genitore di progettare il libro.

## 8. Principio UX

> **Il genitore sceglie il viaggio; il sistema sceglie il libro.**

La UX deve evitare complicazioni e ridurre al minimo le decisioni richieste all’utente.

Il sistema deve fare molto lavoro internamente, ma chiedere poco lavoro al genitore.

### Flusso personalizzato indicativo

1. L’utente sceglie una guida pronta oppure crea una guida personalizzata.
2. Inserisce la destinazione.
3. Inserisce le tappe, oppure chiede al sistema di suggerirle.
4. Conferma o modifica rapidamente le tappe proposte.
5. Seleziona la fascia d’età.
6. Seleziona un profilo semplice di attività oppure accetta le attività predefinite.
7. Conferma il riepilogo.
8. Il sistema genera la guida.
9. L’utente riceve il PDF finale.

### Cosa deve poter fare l’utente

- aggiungere una tappa;
- rimuovere una tappa;
- correggere una tappa ambigua;
- modificare l’ordine o il giorno;
- includere o escludere alcune categorie di attività;
- scegliere la fascia d’età;
- scegliere un formato o un livello generale, se necessario.

### Cosa non deve essere obbligato a fare

- scegliere ogni singola pagina;
- progettare la struttura della guida;
- scegliere quale gioco associare a ogni luogo;
- correggere manualmente ogni testo;
- scegliere font, colori o dimensioni delle colonne;
- decidere il numero esatto di pagine;
- usare prompt liberi per ottenere un risultato valido.

## 9. Attività e giochi

Le attività devono partire da un catalogo standard di moduli editoriali progettati e verificati. Non devono essere inventate completamente da zero a ogni generazione.

### Attività comuni possibili

- mappa illustrata;
- curiosità sulla destinazione;
- “cerca questo dettaglio”;
- gioco di osservazione;
- pagina da colorare;
- mini-quiz;
- missione collegata a una tappa;
- caccia al tesoro;
- gioco per gli spostamenti;
- labirinto;
- unisci i puntini;
- trova le differenze;
- abbinamenti;
- indovinelli;
- parole della lingua locale;
- attività su cibo, animali, natura o cultura.

### Attività di base

Le guide dovrebbero includere automaticamente un nucleo di attività coerente, salvo incompatibilità:

- mappa;
- curiosità;
- almeno un’attività di osservazione;
- almeno un’attività visuale o da colorare;
- una missione o un gioco finale.

### Attività opzionali

Il genitore potrà aggiungere o togliere categorie, ma in modo semplice. Non è necessario esporre una lista lunga di opzioni tecniche.

Possibili profili UX:

- **Esploratore:** più missioni e cacce al tesoro;
- **Artista:** più disegni e attività da colorare;
- **Curioso:** più curiosità e quiz;
- **Completo:** un mix equilibrato.

In alternativa, il sistema può proporre automaticamente un set standard e consentire solo poche aggiunte o esclusioni.

### Regola editoriale

Ogni tappa principale dovrebbe avere almeno:

1. un contenuto informativo o narrativo;
2. almeno un’attività osservabile, giocabile o creativa.

## 10. Fasce d’età

Il prodotto deve supportare fasce d’età diverse, così che la famiglia possa continuare a usarlo mentre il bambino cresce e il linguaggio diventa progressivamente più ricco.

Fasce editoriali iniziali:

- 3–5 anni;
- 6–8 anni;
- 8–10 anni;
- 10–12 anni;
- 12+ anni.

Le soglie possono essere perfezionate in seguito. Le fasce rappresentano livelli editoriali, non regole scientifiche rigide.

### 3–5 anni

Il bambino può non saper leggere autonomamente.

La guida deve essere pensata per essere letta insieme a un adulto e deve usare:

- testi brevissimi;
- istruzioni visuali;
- icone grandi;
- attività di indicazione, ricerca, conteggio e colorazione;
- poche parole per pagina;
- domande che l’adulto può leggere ad alta voce;
- immagini più importanti del testo.

### 6–8 anni

Fascia di transizione verso la lettura autonoma.

Caratteristiche:

- frasi brevi;
- parole semplici;
- curiosità sintetiche;
- quiz con risposte chiare;
- missioni in pochi passaggi;
- equilibrio tra immagini e testo;
- possibilità di lettura autonoma con supporto.

### 8–10 anni

Caratteristiche:

- maggiore autonomia;
- curiosità più ricche;
- testi più lunghi;
- collegamenti storici e geografici semplici;
- quiz che richiedono ragionamento;
- mappe con legenda più articolata;
- vocabolario più ampio.

### 10–12 anni

Caratteristiche:

- maggiore profondità informativa;
- informazioni storiche più precise;
- connessioni tra luoghi;
- domande aperte;
- attività di osservazione e ricerca;
- tono meno infantile.

### 12+ anni

Possibile evoluzione verso una guida divulgativa junior con:

- curiosità più sofisticate;
- enigmi;
- percorsi tematici;
- maggiore autonomia;
- tono più ironico e informativo;
- linguaggio vicino a quello di una guida per ragazzi.

La mascotte resta riconoscibile, ma il linguaggio e le attività devono crescere con il lettore.

## 11. La mappa

La mappa illustrata è una funzionalità necessaria e deve essere presente nelle guide.

### Definizione

La mappa è una rappresentazione **illustrata, orientativa e narrativa** della destinazione o dell’itinerario. Non è destinata alla navigazione reale.

### Obiettivi

- mostrare la relazione tra le tappe;
- dare al bambino un’idea del percorso;
- introdurre la destinazione;
- numerare o collegare le missioni;
- rendere i luoghi riconoscibili;
- offrire un elemento da osservare, completare o colorare.

### Vincoli

La mappa non deve:

- sostituire un’app di navigazione;
- promettere precisione topografica o in scala;
- indicare tempi di percorrenza non verificati;
- suggerire percorsi fisici affidabili senza adeguate fonti;
- confondere il gioco con informazioni operative di sicurezza.

### Direzione per l’MVP

Usare una mappa semplificata geograficamente, con trattamento illustrato e relazioni plausibili tra le tappe. Può essere approssimata, ma non arbitraria.

### Decisione tecnica sulle mappe

La strategia scelta per le prime guide è un approccio **ibrido, con composizione deterministica**:

- il planner o researcher produce un `map brief` strutturato;
- un tool deterministico compone la struttura della mappa in SVG o formato vettoriale equivalente;
- etichette, marker, collegamenti, legende e relazioni vengono costruiti a partire dai dati validati;
- gli elementi decorativi e gli asset illustrativi sono pre-approvati e riutilizzabili;
- la generazione raster libera non deve controllare direttamente luoghi, etichette, posizioni o relazioni geografiche.

Il `map brief` dovrebbe includere almeno:

```json
{
  "type": "destination-overview",
  "destination": "Japan",
  "places": [
    { "label": "Tokyo", "relativePosition": "east" },
    { "label": "Kyoto", "relativePosition": "west" }
  ],
  "relationships": [
    { "from": "Tokyo", "to": "Kyoto", "kind": "journey" }
  ],
  "requiredLabels": ["Japan", "Tokyo", "Kyoto"],
  "navigationUse": false
}
```

Il componente di composizione deve garantire:

- presenza di tutte le tappe approvate;
- assenza di duplicati non intenzionali;
- correttezza delle etichette;
- relazioni geografiche generali plausibili;
- coerenza con il tipo di mappa richiesto;
- dimensioni e formato adatti alla stampa;
- output ripetibile e idempotente.

La mappa può usare:

- sfondi vettoriali semplici;
- texture e decorazioni pre-approvate;
- icone di luoghi;
- monumenti in line-art;
- simboli geografici;
- elementi di fauna o natura;
- elementi della mascotte Kiko.

Quando possibile, le icone dei monumenti dovrebbero essere riutilizzate anche nelle pagine informative e nelle attività da colorare, così da mantenere continuità visiva nella guida.

Per l’MVP non è necessario generare uno sfondo artistico completamente nuovo a ogni richiesta. Eventuali sfondi raster o decorativi generati con strumenti esterni dovranno essere creati in anticipo, validati e memorizzati in un catalogo; la composizione per la singola guida deve rimanere deterministica.

### Principi definitivi per le mappe

```text
Precisione cartografica: non necessaria
Coerenza geografica e relazionale: necessaria
Etichette corrette: obbligatorie
Navigazione reale: esclusa
Qualità vettoriale: preferita
Generazione libera dei dati: esclusa
```

Gli agenti decidono il significato editoriale della mappa; il codice garantisce che il risultato contenga gli elementi corretti e sia stampabile e coerente.

### Impatto sulle guide di test del Giappone

Le configurazioni A e B possono condividere:

- stile della mappa;
- asset del Giappone;
- sfondo generale;
- icone di Tokyo e Kyoto;
- legenda;
- sistema di marker.

Cambieranno invece:

- luoghi evidenziati;
- relazioni tra tappe;
- elementi tematici;
- eventuali mappe locali;
- numerazione delle missioni;
- icone culturali o naturalistiche pertinenti.

Le mappe dovranno quindi essere diverse nei contenuti, ma riconoscibili come prodotti della stessa collana.

### Contratto centrale: `GuidePlan`

La pipeline adotta `GuidePlan` come artefatto intermedio canonico e fonte di verità della generazione. Il PDF non è la fonte di verità: è l’output finale di un piano già strutturato e validato.

Il flusso concettuale è:

```text
Configurazione guida
        ↓
GuidePlan validato
        ↓
Contenuti e asset
        ↓
Documento renderizzabile
        ↓
PDF
```

`GuidePlan` deve rappresentare almeno:

- metadati della guida: destinazione, fascia d’età, lingua e tipo di guida;
- strategia editoriale: pilastri obbligatori, pesi adattivi e livello di approfondimento;
- apertura: introduzione, geografia e mappe;
- tappe validate, con contenuti richiesti, attività, asset e riferimenti alle mappe;
- sezioni trasversali: cibo, cultura, curiosità, fauna/natura e altri temi pertinenti;
- chiusura;
- vincoli: formato, intervallo di pagine e regole di validazione.

Gli agenti devono comunicare principalmente tramite contratti strutturati e non tramite testo libero. I validatori deterministici devono controllare almeno schema, copertura dei pilastri, tappe approvate, mappe, attività, asset, limiti di pagina e vincoli di stampa.

Guide generiche e personalizzate devono usare lo stesso contratto. Il renderer deve rimanere sostituibile e una singola sezione deve poter essere rigenerata senza ricostruire necessariamente l’intera guida.

Questa decisione mantiene la struttura editoriale gerarchica già definita, lasciando al sistema la possibilità di adattare contenuti e numero di pagine senza rendere imprevedibile il risultato.

### Approcci esclusi per l’MVP

La generazione di una mappa completa come singola immagine raster viene esclusa come soluzione strutturale perché rende inaffidabili:

- testi ed etichette;
- presenza e conteggio delle tappe;
- posizionamento relativo;
- coerenza tra guide;
- verifica automatica;
- qualità delle rigenerazioni.

La generazione libera potrà essere usata soltanto per elementi puramente decorativi e privi di significato geografico o informativo, se il risultato viene approvato e catalogato prima dell’uso.

### Fonti tecniche dello spike

- [Typst SVG reference](https://typst.app/docs/reference/svg/)
- [Typst image reference](https://typst.app/docs/reference/visualize/image/)
- [D3 for Print Cartography](https://clhenrick.io/blog/-d3-for-print-carto/)
- [Map Generator v3](https://github.com/evanapplegate/map-generator-v3)
- [Understanding Hallucinations in Diffusion Models](https://papers.nips.cc/paper/2024/file/f29369d192b13184b65c6d2515474d78-Paper-Conference.pdf)

Questa decisione è coerente con il principio generale: **creatività agli agenti, vincoli al codice**.

## 12. Struttura editoriale modulare

Il numero di pagine è indicativo. Non deve essere un valore fisso deciso a priori dall’utente.

Il sistema sceglie la composizione entro limiti minimi e massimi, in base a:

- destinazione;
- numero di tappe;
- fascia d’età;
- attività selezionate;
- livello di approfondimento;
- formato.

### Moduli possibili

- copertina;
- introduzione alla destinazione;
- presentazione di Kiko;
- mappa;
- pagina di orientamento;
- scheda di una tappa;
- curiosità storica o culturale;
- “guarda bene”;
- missione;
- caccia al tesoro;
- quiz;
- labirinto;
- unisci i puntini;
- disegno da colorare;
- parole da conoscere;
- gioco per lo spostamento;
- chiusura o missione finale.

### Principio di composizione

> **Struttura e vincoli controllati, contenuti generati e variati dagli agenti.**

Gli agenti possono selezionare e riempire moduli validati, ma non devono inventare ogni volta sia la struttura sia il sistema di impaginazione.

## 13. Guide generiche e personalizzate: stessa grammatica

Le guide generiche e personalizzate devono condividere:

- struttura di base;
- stile visivo;
- ruolo di Kiko;
- categorie di attività;
- regole per fascia d’età;
- criteri di qualità;
- componenti di layout.

La differenza principale è la fonte delle tappe:

- nelle guide generiche sono scelte editorialmente;
- nelle guide personalizzate sono inserite o approvate dal genitore.

Questo consente di riutilizzare contenuti e componenti, mantenendo una qualità coerente.

## 14. Architettura agentica concettuale

L’unica scelta tecnica considerata certa è:

> **Vercel Eve è il framework per la configurazione e l’orchestrazione degli agenti.**

Tutte le altre scelte tecnologiche restano aperte e dovranno essere valutate separatamente.

### Pipeline concettuale

1. raccolta della richiesta;
2. normalizzazione della destinazione e delle tappe;
3. suggerimento o completamento dell’itinerario, se richiesto;
4. conferma delle tappe da parte dell’utente;
5. pianificazione editoriale della guida;
6. ricerca e verifica delle informazioni sui luoghi;
7. selezione delle attività;
8. composizione di testi e contenuti;
9. progettazione della mappa;
10. generazione degli asset;
11. rendering del documento;
12. validazione;
13. correzione automatica o segnalazione dell’errore;
14. consegna del PDF.

### Componenti agentiche possibili

- orchestratore;
- itinerary planner;
- destination researcher;
- children’s guide editor;
- activity designer;
- map designer;
- publisher/quality agent.

Non è necessario che ogni componente sia un agente separato o visibile all’utente.

### Principio di responsabilità

Usare agenti per decisioni creative, interpretative e di selezione. Usare codice deterministico per vincoli, controlli e trasformazioni ripetibili.

Esempi di controlli da non affidare soltanto al modello:

- validazione dello schema;
- limiti di pagine;
- presenza degli asset;
- formato e dimensioni del documento;
- overflow;
- risoluzione minima delle immagini;
- validità di un gioco;
- numero massimo di iterazioni;
- stato del job;
- idempotenza delle operazioni.

## 15. Stati concettuali del processo

La generazione può essere modellata con stati simili a:

```text
draft
→ itinerary-confirmation
→ planning
→ researching
→ composing
→ rendering
→ validating
→ ready
```

Se è necessaria un’azione dell’utente:

```text
needs-user-input
```

L’intervento obbligatorio dovrebbe essere limitato a casi come:

- tappa ambigua;
- destinazione non riconosciuta;
- itinerario non valido;
- conflitto con la fascia d’età;
- errore che impedisce la generazione.

## 16. Anteprima e consegna

Nell’MVP non è obbligatorio generare un’anteprima personalizzata prima del PDF.

Le guide generiche e le pagine campione possono mostrare in anticipo:

- qualità visiva;
- stile di Kiko;
- tipo di mappa;
- esempi di attività;
- differenze tra fasce d’età;
- struttura del prodotto.

Il flusso personalizzato può quindi essere:

```text
Configura
→ conferma le tappe
→ genera
→ ricevi il PDF finale
```

In futuro si potrà aggiungere la rigenerazione di una singola sezione o pagina, senza introdurre una revisione obbligatoria dell’intero libro.

## 17. MVP consigliato

### Funzioni

1. scegliere una guida pronta oppure crearne una personalizzata;
2. inserire una destinazione;
3. inserire o approvare le tappe;
4. scegliere una fascia d’età;
5. accettare attività standard o modificarne poche categorie;
6. generare una guida PDF;
7. includere sempre una mappa illustrata;
8. adattare contenuti e attività alla fascia d’età;
9. rispettare limiti dinamici di lunghezza e impaginazione.

### Contenuto minimo della guida

- copertina;
- introduzione alla destinazione;
- mappa illustrata;
- sezione per le tappe principali;
- curiosità adatte all’età;
- attività standard;
- almeno un elemento visuale o da colorare;
- missione o attività finale.

### Fuori dall’MVP

- diario di viaggio;
- memoria tra viaggi;
- audio-guide;
- avatar del bambino;
- nome obbligatorio;
- Amazon KDP;
- stampa automatica;
- editor avanzato pagina per pagina;
- navigazione reale;
- chat autonoma con il bambino;
- importazione automatica di prenotazioni;
- supporto immediato a tutte le lingue e fasce d’età.

La distribuzione tramite PDF è prioritaria. La copia stampata e Amazon KDP saranno valutate in seguito.

## 18. Opportunità futura: crescita con il bambino

La piattaforma può diventare un’abitudine familiare grazie a:

- Kiko come elemento ricorrente;
- struttura riconoscibile;
- livelli di difficoltà;
- fasce d’età progressive;
- rubriche e missioni ricorrenti;
- collezione di destinazioni;
- timbri o badge fisici;
- eventuali richiami a viaggi precedenti.

La memoria dei viaggi passati è una possibile estensione futura, non un requisito iniziale. Potrà essere usata per creare richiami editoriali, per esempio:

> “La volta scorsa Kiko ha esplorato Parigi; questa volta scoprirà Roma.”

## 19. Decisioni tecniche ancora aperte

Oltre alla scelta di Vercel Eve, devono ancora essere valutati:

- modello o modelli utilizzati;
- sistemi di ricerca e fonti per i dati sui luoghi;
- generazione o selezione delle immagini;
- formato intermedio dei contenuti;
- motore di rendering PDF;
- storage degli asset e dei documenti;
- database e persistenza;
- autenticazione;
- pagamenti;
- esecuzione dei job lunghi;
- osservabilità e gestione degli errori;
- privacy e gestione dei dati relativi ai minori;
- costi e tempi di generazione;
- deployment e scalabilità.

Queste decisioni non devono essere considerate già prese sulla base delle ipotesi presenti nella prima idea del progetto.

## 20. Principi guida

1. **Il viaggio viene prima del profilo del bambino.** La personalizzazione principale riguarda luoghi e itinerario.
2. **La UX deve essere semplice.** Il sistema deve fare il lavoro complesso internamente.
3. **La mappa è obbligatoria.** Deve essere utile come orientamento narrativo, non come navigazione.
4. **La guida non è un diario.** Deve informare, preparare e coinvolgere.
5. **Le attività partono da moduli standard.** La qualità deve essere controllabile.
6. **Le pagine sono dinamiche.** Il sistema decide la lunghezza entro limiti definiti.
7. **Le fasce d’età sono editoriali.** Linguaggio e attività devono crescere con il bambino.
8. **Kiko è una mascotte comune.** Non serve personalizzarla per ogni bambino.
9. **Guide generiche e personalizzate condividono la stessa collana.**
10. **Eve è il framework certo; il resto va validato.**
11. **Creatività agli agenti, vincoli al codice.**
12. **Prima qualità e validazione, poi distribuzione estesa.**

## 21. Verifica della documentazione Eve

La documentazione di Eve è stata verificata tramite Context7 usando la libreria ufficiale `/vercel/eve`. Le note seguenti distinguono le capacità documentate dalle decisioni applicative ancora aperte.

### 21.1 Struttura filesystem-first

Eve documenta una struttura standard basata sulla cartella `agent/`:

```text
agent/
├── agent.ts          # Configurazione del modello e del runtime
├── instructions.md   # Istruzioni sempre attive dell’agente
├── tools/            # Funzioni tipizzate chiamabili dal modello
├── skills/           # Procedure caricate quando necessarie
├── channels/         # Canali di comunicazione
└── schedules/        # Esecuzioni ricorrenti
```

La discovery di Eve documenta inoltre slot per `connections/`, `sandbox/`, `hooks/`, `extensions/` e `subagents/`.

Una possibile organizzazione concettuale per Kiko è:

```text
agent/
├── instructions.md
├── agent.ts
├── skills/
│   ├── editorial-guide.md
│   ├── age-bands.md
│   ├── activity-catalog.md
│   ├── map-design.md
│   └── kiko-style.md
├── tools/
│   ├── normalize_itinerary.ts
│   ├── research_destination.ts
│   ├── build_guide_plan.ts
│   ├── select_activities.ts
│   ├── compose_map.ts
│   ├── render_guide.ts
│   └── validate_guide.ts
├── subagents/
│   ├── researcher/
│   ├── guide-editor/
│   ├── activity-designer/
│   └── publisher/
├── connections/
└── sandbox/
```

Questa struttura è un’ipotesi di organizzazione e non costituisce ancora uno schema tecnico definitivo.

### 21.2 Tool tipizzati

Eve documenta `defineTool` con schema di input Zod e funzione asincrona di esecuzione. I tool Kiko dovrebbero quindi produrre output strutturati invece di testo libero quando la fase successiva necessita di dati affidabili.

Esempi di output che dovrebbero avere schemi espliciti:

- normalizzazione della destinazione e delle tappe;
- scheda di ricerca di un luogo;
- piano editoriale della guida;
- selezione delle attività;
- brief della mappa;
- risultato del rendering;
- report di validazione.

La validazione dello schema, i limiti di lunghezza, la presenza degli asset, il formato del documento, l’overflow, la risoluzione delle immagini, la validità dei giochi, il numero massimo di iterazioni e l’idempotenza devono essere controllati da codice deterministico, non affidati soltanto al modello.

### 21.3 Sessioni, turni, step e durabilità

La documentazione corrente di Eve descrive un modello in tre livelli:

```text
Sessione
└── Turno
    └── Step/checkpoint
```

Una sessione Eve è una conversazione durevole che può durare giorni o settimane e sopravvivere a riavvii e nuovi deploy. Gli step costituiscono checkpoint durevoli del lavoro. La persistenza dello stato operativo della sessione è gestita dal runtime Workflow di Eve tramite i risultati degli step; non è quindi necessario introdurre automaticamente Redis, KV o Upstash per questo scopo.

Per Kiko, la generazione può essere modellata come una sessione con step simili a:

```text
Sessione di generazione
├── normalizzazione delle tappe
├── conferma dell’itinerario
├── ricerca dei luoghi
├── piano editoriale
├── selezione delle attività
├── composizione della mappa
├── rendering
└── validazione
```

La durabilità della sessione non rende automaticamente idempotenti le chiamate a provider esterni. Le operazioni di ricerca, generazione asset, storage e rendering dovranno comunque avere retry, timeout, chiavi di idempotenza e limiti di costo adeguati.

È utile distinguere:

```text
Stato della sessione Eve/Workflow
    ≠
Database applicativo del prodotto
```

Un database separato potrà essere utile per utenti, catalogo delle guide, metadati dei PDF, ordini, analytics, destinazioni curate e memoria dei viaggi passati, ma questa è una decisione ancora aperta.

### 21.4 Human-in-the-Loop

Eve documenta stati di attesa durevoli per approvazioni e domande. Quando un’esecuzione entra in attesa, può rimanere sospesa anche a lungo e riprendere dal punto corretto quando l’utente risponde.

Per Kiko, l’intervento dell’utente dovrebbe essere limitato ai casi eccezionali:

- tappa ambigua;
- destinazione non riconosciuta;
- itinerario non valido;
- conflitto con la fascia d’età;
- errore non recuperabile automaticamente.

La complessità del ciclo agentico non deve essere trasferita nella UX: la normale configurazione della guida deve restare breve e semplice.

### 21.5 Sub-agenti

Eve supporta la delega a sub-agenti. La documentazione distingue tra deleghe one-shot e la possibilità sperimentale di mantenere sessioni persistenti dei sub-agenti tramite `subagentPersistentSessions`.

Per l’MVP è preferibile non rendere tutti gli specialisti persistenti. Una configurazione iniziale plausibile è:

```text
Agente principale Eve
├── ricerca one-shot
├── selezione attività one-shot
├── composizione contenuti one-shot
└── validazione one-shot
```

La persistenza della sessione principale è più importante della persistenza autonoma di ogni specialista. I sub-agenti persistenti potranno essere valutati solo quando esisterà un caso d’uso concreto per continuare una delega nel tempo.

### 21.6 Sandbox e rendering

Eve documenta la possibilità di configurare un backend sandbox Vercel. La sandbox può essere il luogo isolato in cui eseguire rendering, controlli sugli asset e altre trasformazioni.

Occorre mantenere separati:

```text
Sandbox Eve
    = ambiente isolato di esecuzione

Motore PDF
    = tecnologia concreta usata per creare il documento
```

La documentazione di Eve non determina quale motore PDF, formato intermedio o sistema di impaginazione scegliere.

### 21.7 Canale web, client e autenticazione

Eve documenta:

- un client connesso all’host Eve;
- integrazioni frontend per messaggi e stato della sessione;
- gestione delle richieste di approvazione e delle domande;
- un canale web basato su Next.js disponibile durante l’inizializzazione;
- configurazioni di autenticazione per i channel.

Queste capacità rendono plausibile una web app con UX semplice e stato di generazione visibile, ma non obbligano ancora a scegliere Next.js, uno specifico sistema di autenticazione o una determinata architettura frontend.

### 21.8 Architettura Eve aggiornata per Kiko

Il modello architetturale consigliato è:

```text
Interfaccia web semplice
        ↓
Canale Eve
        ↓
Sessione Eve durevole
        ↓
Agente orchestratore
        ↓
Tool tipizzati e sub-agenti specialistici
        ↓
Sandbox per rendering e verifica
        ↓
PDF finale
```

La pipeline applicativa può essere:

```text
raccolta richiesta
→ normalizzazione tappe
→ eventuale suggerimento itinerario
→ conferma tappe
→ piano editoriale
→ ricerca e verifica
→ selezione attività
→ composizione contenuti
→ progettazione mappa
→ generazione asset
→ rendering
→ validazione
→ correzione o segnalazione
→ consegna PDF
```

### 21.9 Decisioni ancora aperte dopo la verifica Eve

La verifica della documentazione non decide automaticamente:

- modello o modelli utilizzati;
- provider e fonti della ricerca;
- generazione o selezione delle immagini;
- formato intermedio dei contenuti;
- motore PDF;
- storage degli asset e dei documenti;
- database applicativo;
- autenticazione utenti;
- pagamenti;
- deployment dei job e gestione dei costi;
- osservabilità;
- policy di retry e idempotenza dei provider;
- privacy e gestione dei dati relativi ai minori.

Queste restano decisioni da valutare separatamente. La scelta certa continua a essere soltanto l’uso di Eve come framework per configurare e orchestrare gli agenti.

## 22. Fonti tecniche consultate

- Documentazione e repository ufficiale Eve indicizzati in Context7: [`/vercel/eve`](https://github.com/vercel/eve)
- Guide Eve consultate: struttura del progetto, tool, esecuzione e durabilità, sessioni, Human-in-the-Loop, sub-agenti, sandbox, client, frontend, autenticazione e deployment.
- Snapshot della documentazione Vercel consultato localmente: lo snapshot `vercel-llms-full.txt` (non incluso nel repo, 7.7MB di docs vendorate)
- URL dello snapshot: [`https://vercel.com/docs/llms-full.txt`](https://vercel.com/docs/llms-full.txt)

## 23. Confronto con la documentazione Vercel completa

È stato salvato nel repository lo snapshot completo disponibile all’URL `https://vercel.com/docs/llms-full.txt`, che include sia la documentazione specifica di Eve sia la documentazione generale della piattaforma Vercel. La sezione seguente confronta le informazioni rilevanti con quanto già verificato tramite Context7.

### 23.1 Conferme

La documentazione Vercel conferma i punti principali già raccolti:

- Eve è un framework open source, filesystem-first, per agenti backend durevoli.
- L’agente viene definito sotto `agent/` e il framework scopre, valida e compila i file in un’app eseguibile.
- `agent/instructions.md` contiene il prompt sempre attivo.
- `agent/agent.ts` contiene la configurazione runtime tramite `defineAgent`.
- I file in `agent/tools/` definiscono tool tipizzati e il nome del file diventa il nome del tool esposto al modello.
- Le skill sono procedure o materiale di riferimento caricati on demand.
- I sub-agent sono agenti figli separati, con cronologia e stato distinti, per compiti focalizzati.
- Connections contiene integrazioni tipizzate con servizi esterni.
- Il sandbox fornisce un ambiente di calcolo e filesystem isolato.
- Eve usa Vercel Workflows per sessioni durevoli e ripresa dopo cold start, deploy o pause lunghe.
- Eve espone endpoint HTTP per creare sessioni e collegarsi allo stream della sessione.
- Vercel Sandbox è adatto all’esecuzione isolata di comandi o codice generato/non fidato.
- Eve può essere eseguito localmente, su Vercel o su un host Node.js a lunga esecuzione.

Questi punti rafforzano l’architettura già annotata nel documento:

```text
Interfaccia web semplice
        ↓
Canale HTTP/Eve
        ↓
Sessione Eve durevole
        ↓
Agente orchestratore
        ↓
Tool tipizzati e sub-agent specialistici
        ↓
Sandbox per rendering e verifica
        ↓
PDF finale
```

### 23.2 Precisazioni e correzioni rispetto alle ipotesi precedenti

#### Il modello non è una decisione già presa

La documentazione mostra che `agent/agent.ts` può usare model string risolte tramite Vercel AI Gateway, ad esempio:

```ts
import { defineAgent } from 'eve';

export default defineAgent({
  model: 'openai/gpt-5.4-mini',
});
```

Il modello dell’esempio non è una raccomandazione per Kiko. La documentazione specifica inoltre che Eve può usare AI Gateway oppure chiamare direttamente provider AI tramite AI SDK. Restano quindi aperti:

- modello principale;
- eventuali modelli diversi per fasi diverse;
- uso o meno di AI Gateway;
- fallback tra provider;
- costi, latenza e qualità.

L’ipotesi iniziale di usare un modello Anthropic specifico non deve essere considerata una decisione.

#### La persistenza ha costi e limiti di piattaforma

La durabilità non è gratuita né illimitata. La documentazione chiarisce che Eve può usare:

- Vercel Functions;
- Vercel Workflows;
- Vercel Sandbox;
- AI Gateway;
- provider di modelli.

Ogni risorsa ha costi e limiti propri. In particolare, incidono:

- numero di sessioni e turni;
- numero di chiamate al modello e ai tool;
- token di input, cache e output;
- quantità di dati trasmessi nello streaming;
- uso e durata del sandbox;
- snapshot, rete e storage;
- persistenza e replay dei Workflow.

La promessa di generazione rapida dovrà quindi essere misurata insieme a costo e affidabilità. Il target di latenza non può essere fissato senza un test con una guida rappresentativa.

#### Il rendering PDF deve rispettare i limiti di più risorse

La sandbox non elimina i limiti di Functions, Workflows, Sandbox, provider e canali. Una guida completa potrebbe usare molte chiamate, asset e dati streamed.

Per questo è necessario progettare:

- moduli con dimensione controllata;
- risultati intermedi compatti;
- retry idempotenti;
- rigenerazione parziale dei moduli falliti;
- limiti di iterazioni;
- gestione di timeout e rate limit;
- eventuale separazione tra sessione utente e job di produzione.

Non è corretto assumere che un unico turno monolitico possa produrre sempre una guida lunga senza avvicinarsi ai limiti del runtime.

#### Fluid Compute è un supporto, non una garanzia di prodotto

La documentazione indica che su Vercel gli agenti Eve vengono eseguiti tramite Functions e che Fluid Compute è abilitato di default nei nuovi progetti. Questo può aiutare i turni lunghi e lo streaming, ma non sostituisce Workflow, non elimina i limiti di runtime e non garantisce da solo un tempo di generazione specifico.

#### Il sandbox di Eve è concettualmente unico per agente

La documentazione descrive un sandbox per ogni agente Eve. Questo non implica che ogni fase debba avere un sandbox separato. Per Kiko conviene iniziare con un ambiente isolato ben definito e separare le fasi tramite directory, file intermedi e tool con contratti chiari.

Sandbox separati o snapshot potranno essere valutati solo se emergono requisiti reali di isolamento, parallelismo o riuso.

### 23.3 Nuove capacità rilevanti emerse

#### AI Gateway e autenticazione OIDC

I model string possono essere risolti tramite Vercel AI Gateway e, in ambiente Vercel, la documentazione indica l’uso di Vercel OIDC invece della gestione diretta delle chiavi dei provider per l’accesso al modello.

Questo è un possibile vantaggio operativo, ma non obbliga a usare AI Gateway. Le credenziali per servizi esterni non relativi al modello dovranno essere gestite separatamente tramite Connections, environment variables o il meccanismo appropriato del provider.

#### Vercel Connect per integrazioni esterne

La documentazione indica Vercel Connect per gestire OAuth token e API key di servizi esterni. Questo è potenzialmente utile per:

- fonti di ricerca;
- servizi di immagini;
- storage o servizi editoriali;
- eventuali provider futuri.

Non è ancora deciso quali connessioni usare. Non bisogna inserire credenziali o configurazioni di provider direttamente nel prompt dell’agente.

#### Agent Runs e osservabilità integrata

Ogni progetto Eve su Vercel dispone di una vista Agent Runs nel dashboard senza richiedere necessariamente un file `agent/instrumentation.ts`. La vista può mostrare:

- sessioni e turni;
- tool call;
- reasoning registrato;
- tempi;
- token input, cache e output;
- deployment e trigger.

È possibile aggiungere OpenTelemetry tramite `agent/instrumentation.ts` per inviare gli span a un backend esterno.

Questa capacità è utile per misurare la guida rappresentativa, ma introduce un requisito di privacy: se l’agente elabora dati personali o sensibili, la raccolta e la conservazione della telemetria devono essere valutate e dichiarate secondo le norme applicabili.

Per Kiko, la telemetria dovrà evitare di esporre più dati del necessario, soprattutto se in futuro verranno raccolti dati relativi a minori. Occorrerà valutare anche `recordInputs` e `recordOutputs` nel caso si attivi OpenTelemetry esterno.

#### Pricing e Spend Management

La documentazione suggerisce di stimare l’uso a partire da una singola attività rappresentativa, misurando:

1. numero di turni;
2. chiamate al modello e ai tool;
3. token input, cache e output;
4. quantità di dati nello stream;
5. uso di sandbox, rete, snapshot e persistenza.

Questa metodologia si adatta bene al progetto. Prima di fissare il target dei circa 30 secondi o un prezzo del prodotto bisognerà generare almeno una guida campione e registrare questi indicatori.

Vanno inoltre considerati alert e Spend Management per evitare che retry, rigenerazioni o provider esterni producano costi inattesi.

### 23.4 Conseguenze per la pipeline Kiko

La pipeline consigliata resta valida, ma va progettata come una sequenza di unità osservabili e ripetibili:

```text
raccolta richiesta
→ normalizzazione tappe
→ eventuale suggerimento itinerario
→ conferma tappe
→ piano editoriale
→ ricerca e verifica
→ selezione attività
→ composizione contenuti
→ progettazione mappa
→ generazione asset
→ rendering
→ validazione
→ correzione o segnalazione
→ consegna PDF
```

Per ogni fase dovranno essere definiti:

- input e output strutturati;
- dimensione massima del risultato;
- timeout;
- policy di retry;
- idempotency key;
- costo stimato;
- stato osservabile;
- criteri di successo e fallimento;
- possibilità di ripresa o rigenerazione parziale.

L’orchestratore Eve deve coordinare la pipeline, ma non deve essere l’unica sede dei controlli. Le verifiche di schema, limiti, asset, impaginazione, giochi e file devono rimanere deterministiche quando possibile.

### 23.5 Nuove questioni da aggiungere alla valutazione tecnica

Oltre alle decisioni già aperte, il confronto con la documentazione Vercel aggiunge queste domande:

- quale piano Vercel è necessario per Workflows, Sandbox, streaming e Agent Runs;
- quali limiti effettivi si applicano al numero di step, payload, replay e durata;
- se la generazione della guida deve essere un singolo turno o più sessioni/job;
- come gestire file intermedi e asset grandi senza inserirli nei risultati del Workflow;
- quali dati devono essere esclusi da Agent Runs e da OpenTelemetry;
- come configurare regioni, rete e isolamento del sandbox;
- quali provider esterni possono essere gestiti con Vercel Connect;
- come contabilizzare il costo delle immagini, della ricerca e del rendering oltre al costo del modello;
- quali alert di spesa e limiti applicare per utente e per guida;
- come mantenere la portabilità nel caso in cui in futuro si scelga un deployment non Vercel.

### 23.6 Stato delle decisioni dopo il confronto

Il confronto non modifica le decisioni di prodotto già prese. Conferma invece che l’architettura tecnica dovrà essere:

- semplice nella UX;
- filesystem-first nell’organizzazione Eve;
- durevole tramite Workflow;
- strutturata in tool tipizzati e moduli;
- isolata tramite sandbox per le fasi di esecuzione;
- osservabile tramite Agent Runs;
- attenta a costi, limiti, privacy e dati personali.

La sola scelta tecnica vincolante continua a essere:

> **Usare Vercel Eve come framework per configurare e orchestrare gli agenti.**

Il modello, AI Gateway, Vercel Connect, Sandbox, Workflows, database, motore PDF, provider di ricerca e provider immagini sono capacità o opzioni della piattaforma da valutare in base a test, costi, qualità e requisiti di prodotto; non sono ancora decisioni definitive.

## 24. Nota sulla natura della documentazione

`vercel-llms-full.txt` (non incluso nel repo) è uno snapshot locale della documentazione disponibile al momento del download. La documentazione di Eve segnala che il framework è ancora in beta e che API, comportamento e documentazione possono cambiare prima della disponibilità generale.

Prima di implementare codice Eve sarà necessario:

1. verificare la versione effettivamente installata;
2. leggere la documentazione bundled nella versione del pacchetto installato;
3. confrontare eventuali differenze con la documentazione online;
4. usare le guide specifiche prima di implementare ciascuna capability.

Lo snapshot viene conservato come riferimento e non come garanzia immutabile dell’API futura.

## 25. Fonti tecniche consultate

- Documentazione e repository ufficiale Eve indicizzati in Context7: [`/vercel/eve`](https://github.com/vercel/eve)
- Guide Eve consultate tramite Context7: struttura del progetto, tool, esecuzione e durabilità, sessioni, Human-in-the-Loop, sub-agenti, sandbox, client, frontend, autenticazione e deployment.
- Snapshot locale della documentazione Vercel: lo snapshot `vercel-llms-full.txt` (non incluso nel repo, 7.7MB di docs vendorate)
- URL dello snapshot: [`https://vercel.com/docs/llms-full.txt`](https://vercel.com/docs/llms-full.txt)
- Sezioni Vercel rilevanti: Concepts, eve, Pricing and Limits, Observability, Workflows, Sandbox, AI Gateway, Connect, Functions e Agent Runs.

> Le sezioni 21–24 sintetizzano e confrontano la documentazione tecnica; quando una capacità dipende dal piano, dalla versione o dalla configurazione di Vercel, deve essere verificata nuovamente prima dell’implementazione.

## 26. Principi guida consolidati

1. **Il viaggio viene prima del profilo del bambino.** La personalizzazione principale riguarda luoghi e itinerario.
2. **La UX deve essere semplice.** Il sistema deve fare il lavoro complesso internamente.
3. **La mappa è obbligatoria.** Deve essere utile come orientamento narrativo, non come navigazione.
4. **La guida non è un diario.** Deve informare, preparare e coinvolgere.
5. **Le attività partono da moduli standard.** La qualità deve essere controllabile.
6. **Le pagine sono dinamiche.** Il sistema decide la lunghezza entro limiti definiti.
7. **Le fasce d’età sono editoriali.** Linguaggio e attività devono crescere con il bambino.
8. **Kiko è una mascotte comune.** Non serve personalizzarla per ogni bambino.
9. **Guide generiche e personalizzate condividono la stessa collana.**
10. **Eve è il framework certo; il resto va validato.**
11. **Creatività agli agenti, vincoli al codice.**
12. **Prima qualità e validazione, poi distribuzione estesa.**
13. **Misurare una guida rappresentativa prima di fissare latenza e prezzo.**
14. **Durabilità, osservabilità e costi devono essere progettati insieme.**
15. **La telemetria deve rispettare privacy e minimizzazione dei dati.**
16. **Usare la documentazione della versione installata prima di implementare codice Eve.**
17. **Trattare gli snapshot della documentazione come riferimenti versionati, non come contratti immutabili.**

## 27. Stato del confronto tecnico

Il file `vercel-llms-full.txt` è stato salvato e confrontato con le informazioni raccolte tramite Context7. Non sono emerse contraddizioni sostanziali sui concetti fondamentali; la documentazione Vercel ha aggiunto dettagli su:

- AI Gateway e autenticazione OIDC;
- Vercel Connect;
- Agent Runs e OpenTelemetry;
- costi e limiti di Functions, Workflows, Sandbox e modelli;
- Fluid Compute;
- endpoint HTTP e streaming;
- necessità di progettare idempotenza, limiti e minimizzazione dei dati.

Le sezioni 23–25 contengono il confronto dettagliato, le domande tecniche aggiuntive e le fonti. In caso di futura revisione, mantenere una sola copia consolidata di queste informazioni.
