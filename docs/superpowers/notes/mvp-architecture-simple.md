# Kiko MVP — simple architecture schema

```
┌──────────┐  login   ┌────────────┐
│ Browser  │◀────────▶│   Clerk    │
│(genitore)└────┬─────┴────────────┘
               │
      ┌────────▼─────────────────────────┐
      │ Next.js app (Vercel)             │
      │ UI guide + API /api/guides/*     │
      └───────────────┬──────────────────┘
                      │ comandi · query · policy
      ┌───────────────▼──────────────────┐
      │ Application core                 │
      │ lifecycle GuideJob (writer unico)│
      └───┬─────────────┬───────────┬────┘
          ▼             ▼           ▼
   ┌────────────┐ ┌──────────┐ ┌───────────────────┐
   │ Neon       │ │ Vercel   │ │ eve agent         │
   │ Postgres   │ │ Blob     │ │ sessione durabile │
   │ job/eventi/│ │ PDF·img· │ │ ask_question =    │
   │ artefatti  │ │ SVG      │ │ conferma itinerario│
   └────────────┘ └────▲─────┘ └─────────┬─────────┘
                       │                 │ typed tools
                       │        ┌────────▼────────────┐
                       │        │ workflow-steps      │
                       │        │ + validatori det.   │
                       │        │ (vincoli nel codice)│
                       │        └──┬───────────┬──────┘
                       │           │           │
                       │  ┌────────▼────────┐ ┌▼───────────────┐
                       │  │ AI Gateway      │ │ Chromium       │
                       │  │ LLM + immagini  │ │ PDF A4 +       │
                       │  ├─────────────────┤ │ ispezione      │
                       │  │ Exa web search  │ └───────┬────────┘
                       │  └─────────────────┘         │
                       └──────────────────────────────┘
                          PDF finale → download protetto (HMAC)
```

Regole chiave:
- **eve possiede l'esecuzione** (turni, pause/resume); **l'app possiede la verità di business** (GuideJob). Le transizioni di stato avvengono solo dentro gli `execute` dei tool.
- **Creatività al modello** (planner/composer via AI Gateway), **vincoli al codice** (validatori, mappe deterministiche, bounded repair).
- Gli artefatti passano per riferimento (ID), mai binari nello stato del workflow.
- Ogni dipendenza esterna sta dietro un port → sostituibile con un adapter solo (vedi [costi e vie d'uscita](./mvp-costs-exit-paths.md)).
