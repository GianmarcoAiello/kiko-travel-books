# Kiko Travel Books

> **Stato:** idea di prodotto / specifica preliminare. Le scelte tecnologiche e architetturali riportate sotto sono indicative e non ancora definitive; verranno discusse e validate in una fase successiva.

## 1. Visione del prodotto e caso d’uso MVP

**Kiko Travel Books** è una piattaforma SaaS/micro-agentica per la generazione automatizzata di libri di attività e guide di viaggio personalizzate per bambini, in PDF stampabili. I contenuti sono narrati da una mascotte proprietaria, Kiko, e costruiti a partire da itinerari reali forniti dai genitori.

### Obiettivo MVP

Generare in circa 30 secondi un PDF stampabile in formato A4 o A5, composto da 12–16 pagine, personalizzato per un bambino di 6 anni in viaggio a Roma per 3 giorni.

### Input del genitore

- **Nome del bambino:** Leo
- **Età:** 6 anni
- **Destinazione:** Roma
- **Durata:** 3 giorni
- **Tappe principali:** Colosseo, Fontana di Trevi, Villa Borghese
- **Interessi:** dinosauri, disegni da colorare, cacce al tesoro

### Output generato

- Mappe e cacce al tesoro visive per ciascun giorno.
- Curiosità storiche adattate all’età, narrate dalla mascotte Kiko.
- Illustrazioni vettoriali line-art dei monumenti e della mascotte, pronte da colorare.
- Mini-giochi, tra cui labirinti, quiz e unisci i puntini.
- Apertura e chiusura con un passaporto di viaggio da timbrare.

## 2. Architettura e possibili scelte tecnologiche

L’idea iniziale adotta la filosofia di una **Full-Stack Agentic Web App**, con un’architettura serverless e modulare. Lo stack seguente è un’ipotesi iniziale, non un vincolo progettuale.

| Componente | Tecnologia ipotizzata | Ruolo ipotizzato |
|---|---|---|
| Framework full-stack | Next.js 15 (App Router) | Web app, form di input, anteprima PDF e API |
| Agent framework | Vercel Eve (`npx eve@latest`) | Orchestrazione agentica basata sulla struttura del file system |
| LLM e AI gateway | Claude 3.5 Sonnet tramite Vercel AI Gateway | Planning, scrittura di racconti per bambini e generazione del codice Typst |
| Image generation engine | FLUX.1 [schnell] tramite API Fal.ai | Generazione di immagini line-art/coloring book con stile coerente |
| Layout e PDF engine | Typst CLI in un ambiente sandbox | Compilazione del markup programmatico in PDF ad alta qualità tipografica |
| Grounding e ricerca | Google Places API / Perplexity API | Verifica di dati reali su monumenti, orari e coordinate per ridurre le allucinazioni |
| Database e memoria | Supabase (PostgreSQL) | Profili dei bambini, storico dei viaggi e PDF generati |
| UI streaming | Vercel Chat SDK / `useEveAgent` | Streaming in tempo reale dello stato dell’agente verso il frontend |

> Le tecnologie, i provider, i modelli e l’eventuale uso di Vercel Eve devono essere rivalutati durante la progettazione tecnica. Anche il modello LLM e il motore di generazione immagini sono da considerarsi provvisori.

## 3. Struttura ipotizzata del progetto

La struttura seguente segue la possibile convenzione di Vercel Eve, ma potrà cambiare in base alle decisioni architetturali definitive:

```text
/
├── app/                        # Next.js App Router (frontend UI)
│   ├── page.tsx                # Form di input e dashboard di anteprima
│   └── api/                    # Endpoint per attivare l’agente
├── agent/                      # Core agent, se verrà adottato Vercel Eve
│   ├── instructions.md         # System prompt di Kiko e guardrail
│   ├── agent.ts                # Configurazione del modello
│   ├── skills/                 # Logiche e regole di contesto
│   │   ├── quiz-rules.md       # Generazione di giochi per fascia d’età
│   │   └── lineart-style.md    # Prompting per lo stile dei disegni da colorare
│   ├── tools/                  # Tool atomici chiamabili dall’agente
│   │   ├── search_facts.ts     # Ricerca di informazioni storiche verificate
│   │   ├── generate_image.ts   # Chiamata API per le illustrazioni
│   │   ├── compile_typst.ts    # Esecuzione di Typst nel sandbox
│   │   └── fetch_history.ts    # Recupero dei viaggi passati dal database
│   ├── sandbox/                # Sandbox per esecuzione Typst e verifica PDF
│   │   └── sandbox.ts          # Configurazione di risorse e rendering
│   └── sub-agents/             # Sub-agenti specializzati
│       └── publisher/          # Verifica di overflow e impaginazione
```

## 4. Requisiti funzionali e ciclo agentico

### Flusso di esecuzione ipotizzato

1. **Planner phase** — L’agente legge le istruzioni e scompone la richiesta del genitore in un piano JSON di 12–16 pagine.
2. **Research & content phase** — L’agente recupera curiosità reali tramite `search_facts.ts` e scrive racconti adatti a un bambino di 6 anni.
3. **Asset generation phase** — L’agente invoca `generate_image.ts` per le pagine che richiedono illustrazioni, producendo immagini in bianco e nero nello stile definito.
4. **Layout & compilation phase** — L’agente genera il markup Typst e invoca `compile_typst.ts` nell’ambiente sandbox.
5. **Verifica e consegna** — Il PDF viene verificato e reso disponibile per l’anteprima o il download.

### Ciclo di autocorrezione

Se Typst restituisce un errore di sintassi o il sandbox rileva che il testo fuoriesce dalla pagina, l’errore viene inviato all’agente publisher. Il publisher può:

- ridurre il testo di un numero controllato di parole;
- adattare le dimensioni della colonna o altri parametri di layout;
- ricompilare e verificare nuovamente il documento nello stesso flusso;
- interrompere il tentativo e restituire un errore comprensibile se non è possibile correggere il problema entro un limite di iterazioni.

I limiti, i criteri di verifica e il numero massimo di iterazioni sono ancora da definire.

## 5. Roadmap e idee da approfondire

### Memorizzazione e contesto continuo

Permettere a Kiko di fare riferimenti espliciti ai viaggi passati salvati nel database: per esempio, «A Parigi abbiamo visto la Torre Eiffel; a Roma vedremo il Colosseo!».

### Audio-guide sincronizzate

Inserire QR code nel PDF stampato che aprano un player web con la voce AI di Kiko, per descrivere il monumento durante il viaggio. L’eventuale provider di sintesi vocale è da scegliere.

### Integrazione print-on-demand

Inviare automaticamente il file generato a un servizio come Gelato o Prodigi per la spedizione a casa di una copia cartacea rilegata. Provider, costi e flusso operativo sono da valutare.

### Editor per i genitori

Offrire un’interfaccia con cui il genitore possa modificare singole pagine tramite micro-prompt, per esempio: «Cambia questo quiz con uno sui dinosauri».

## 6. Questioni ancora aperte

- Validare il problema e il formato del prodotto con genitori e bambini.
- Definire il perimetro esatto dell’MVP e il livello di personalizzazione minimo.
- Scegliere framework e runtime agentico, inclusa l’eventuale adozione di Vercel Eve.
- Valutare modelli LLM, costi, latenza, qualità e vincoli di utilizzo commerciale.
- Valutare il motore per immagini e la possibilità di ottenere uno stile coerente e adatto alla stampa.
- Definire il sistema di grounding, le fonti attendibili e la gestione degli aggiornamenti dei dati.
- Stabilire come eseguire Typst o un motore PDF equivalente in modo sicuro e affidabile.
- Definire schema dati, autenticazione, privacy dei dati dei minori e conservazione dei documenti.
- Stabilire i criteri automatici di qualità per testo, illustrazioni, impaginazione e accessibilità.
- Misurare il target di circa 30 secondi e identificare quali fasi possano essere asincrone o pre-generabili.
