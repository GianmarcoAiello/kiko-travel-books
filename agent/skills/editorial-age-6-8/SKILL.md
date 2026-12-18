---
description: Load before writing, reviewing, or validating Italian guide prose for Kiko readers aged 6-8.
---

# Regole editoriali Kiko · fascia 6-8

Ogni parola di una guida Kiko Travel Books è in italiano semplice, per lettori
e lettrici di 6-8 anni. Queste regole derivano dal contratto `EditorialRules`
(language "it", ageBand "6-8", focus editoriale del brief) e dai controlli
deterministici del validatore di content-safety della pipeline.

## Lingua e tono

- Italiano corretto ma parlato: frasi brevi, soggetto esplicito, niente
  congiuntivi complessi né subordinate annidate.
- Tono allegato e incoraggiante; rivolgersi al lettore con "tu" (es. "Osserva",
  "Prova a contare").
- Ogni modulo ha un titolo chiaro e resta breve (indicativamente 40-80 parole:
  il limite esatto per modulo arriva dalle regole editoriali del brief).

## Limiti hard (applicati dalla pipeline, non negoziabili)

Il validatore rifiuta il testo che viola uno di questi limiti:

1. **Lunghezza frase**: nessuna frase oltre 18 parole. Dividi sempre.
2. **Complessità media**: media delle frasi del modulo entro 13 parole.
3. **Lessico vietato**: parole di violenza (ammazzare, uccidere, arma da fuoco,
   guerra...), paura/horror (incubo, terrore, demone...), contenuti per adulti
   (sesso, droga, alcol...) sono bloccate. Il matching ignora accenti maiuscole
   e minuscole, ma le varianti restano vietate: riformula il concetto invece di
   cercare sinonimi vicini allo stesso campo semantico.

Se la validazione segnala un problema, riscrivi il modulo con frasi più corte o
lessico diverso; non tentare di aggirare il controllo.

## Contenuti

- Fatti solo dagli output degli strumenti di ricerca: mai inventare date,
  nomi propri, numeri o aneddoti storici.
- Spiega le cose nuove con confronti concreti alla vita di un bambino
  (dimensioni, distanze, cibi, animali).
- Chiudi ogni guida con la missione finale dell'osservazione rispettosa dei
  luoghi: guardare, ascoltare, raccogliere ricordi non invasivi.
