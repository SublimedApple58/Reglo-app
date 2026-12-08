# Specifiche dei web service della Motorizzazione («Prenota Patente»)

Qui stanno i **contratti ufficiali** (WSDL) dei web service del CED della Motorizzazione che Reglo userà per la pratica d'esame, il foglio rosa e le esercitazioni di guida. Progetto completo: `plans/gestionale/003-integrazione-motorizzazione-progetto.md` (nella cartella `~/Developer/reglo/plans/`, fuori da questo repo). Task: REG-878.

Nessun codice dell'app legge ancora questi file: servono al client SOAP (REG-891), ai tipi XML (REG-898, REG-899), alla validazione nei test (REG-907) e al server finto (REG-908).

## Da dove vengono

| | |
|---|---|
| Documento | *MIT-EP06-MUT-RichiestaPatenti_SpecificheWebServices* **v1.1** (marzo 2023) |
| Link | https://www.mit.gov.it/nfsmitgov/files/media/documentazione/2023-03/MIT-EP06-MUT-RichiestaPatenti_SpecificheWebServices.1.1.docx |
| Impronta sha256 del docx | `faa04e904636c0067e55cc46cb474c223519ab70a8efc5a08fc6575f22ca4547` |
| Come sono incorporati | 404 oggetti OLE in `word/embeddings/`; 203 contengono un WSDL, 3 sono doppioni identici → **200 servizi** |
| Appendice (foto e firma, codici d'errore) | *GRPW_SpecificheWebServices_GestioneRichiestePatenti_Appendice* v7.25: non contiene WSDL. Le regole di foto e firma (Appendice B) stanno in `lib/portal-image-specs.ts` |

Sono documenti pubblici del Ministero. I file `.wsdl` sono copiati **byte per byte**: non vanno modificati a mano.

## Cosa c'è

```
specs/
  README.md        questo file
  manifest.json    fonte, impronte e, per ogni servizio: percorso, file, operazioni, elementi Request/Response
  wsdl/
    <servizio>.wsdl                      es. dettaglioRichiestaEsame.wsdl
    gestioneCertificatoMedico/<op>.wsdl  i servizi del certificato medico stanno in una sottocartella
    permessoProvvisorioGuida/<op>.wsdl   idem per il permesso provvisorio
```

Il nome del file è il **percorso del servizio** dopo `/services/`, preso dal `soap:address` del WSDL. È quello da chiamare: `<indirizzo dell'ambiente>/PrenotaPatente-ws/services/<percorso>`.

## Rigenerare o controllare

```bash
node scripts/motorizzazione/extract-wsdl.mjs                 # scarica il docx dal sito MIT e riscrive wsdl/ e manifest.json
node scripts/motorizzazione/extract-wsdl.mjs --docx <file>   # da una copia locale del docx
node scripts/motorizzazione/extract-wsdl.mjs --check         # non scrive niente: esce con 1 se i file nel repo non corrispondono
```

Se l'impronta del docx scaricato cambia, lo script avvisa: il Ministero ha pubblicato una versione nuova. Si rigenera, si guarda il diff di `wsdl/` e si aggiorna `SOURCE` nello script e la tabella qui sopra. Serve solo `unzip` (c'è su macOS e Linux).

## Come leggere un WSDL

Ogni WSDL è autonomo: contiene **tutto** lo schema (per questo pesa ~80 KB) e **un solo servizio** con una operazione (tre servizi ne hanno due, vedi `manifest.json`).

1. Cerca l'elemento `<element name="<servizio>Request" type="dtt:XxxInputType"/>`: è il corpo della richiesta.
2. Apri `complexType name="XxxInputType"`: i campi in ordine. `minOccurs="0"` = facoltativo. Il primo è sempre `login`.
3. La risposta (`…Response`) è quasi sempre una `<choice>`: **o** il dettaglio + `messaggio[]` (avvisi), **o** una lista `errore[]` con `codiceErrore` e `descrizioneErrore`.
4. I `simpleType` danno lunghezze e valori ammessi (`length`, `maxLength`, `enumeration`, `pattern`): sono i controlli di formato da fare **prima** dell'invio (003 §5.3 punto 1).
5. File (PDF, foto, firma) viaggiano in base64 dentro l'XML (`FileType`).

Comandi utili:

```bash
# schema di un servizio in un file .xsd
xmllint --xpath '//*[local-name()="schema"]' wsdl/visualizzaSaldoCrediti.wsdl > /tmp/saldo.xsd

# validare un XML di richiesta (solo il corpo, senza busta SOAP)
xmllint --noout --schema /tmp/saldo.xsd richiesta.xml

# operazioni e elementi di tutti i servizi
node -e "for (const s of require('./manifest.json').services) console.log(s.path, s.requestElements.join(','))"
```

Esempio di corpo valido per `visualizzaSaldoCrediti` (namespace `http://www.dtt.it/xsd/PrenotaPatenteWS`, stile document/literal, `soapAction=""`):

```xml
<visualizzaSaldoCreditiRequest xmlns="http://www.dtt.it/xsd/PrenotaPatenteWS">
  <login><codicePin>12345678</codicePin></login>
  <motivoRichiesta>RICHIESTA PER ESAME</motivoRichiesta>
</visualizzaSaldoCreditiRequest>
```

## Servizi dell'MVP (003 §2.2)

| Uso in Reglo | Servizi (`wsdl/<nome>.wsdl`) |
|---|---|
| Aprire la pratica d'esame (il clic) | `inserimentoRichiestaEsameCertificatoMedicoDecurtazione` ⭐, `inserimentoRichiestaEsameDecurtazione`, `inserimentoRichiestaEsameCertificatoMedicoPagoPA`, `inserimentoRichiestaEsamePagoPA` |
| Seguire lo stato | `dettaglioRichiestaEsame`, `ricercaRichiestaEsame` |
| Documenti della pratica | `stampaModelloTT2112RichiestaEsame`, `facsimileRichiestaEsame` |
| Correggere | `modificaRichiestaEsame`, `modificaRichiestaEsameCertificatoMedico`, `modificaFotoFirmaRichiestaEsame` |
| Annullare | `annullaRichiestaEsamePagata`, `annullaRichiestaEsame`, `cancellazioneRichiestaEsame`, `eliminaRichiestaEsameCarrello` |
| Recuperare il credito | `recuperoCreditoRichiestaEsame`, `recuperoCreditoRichiestaEsameCertificatoMedico`, `ricercaRichiestaEsameRecuperoCredito` |
| Ritentare il pagamento | `ritentaPagamento*`: quale variante vale per la richiesta d'esame (es. `ritentaPagamentoDecurtazioneAgenzia`, `ritentaPagamentoPagoPAAgenzia`) si stabilisce in REG-899 leggendo i tipi d'ingresso |
| Foglio rosa | `ricercaFoglioRosaStampa`, `ricercaFoglioRosaRistampa`, `stampaFoglioRosa`, `ristampaFoglioRosa` |
| Borsellino (e prova delle credenziali) | `visualizzaSaldoCrediti` |
| Esercitazioni di guida | `inserimentoEsercitazioniGuida`, `modificaEsercitazioniGuida`, `cancellazioneEsercitazioniGuida`, `dettaglioEsercitazioniGuida`, `stampaAttestatoEsercitazioniGuida` |
| Certificato medico, prima fase | `gestioneCertificatoMedico/inserimentoPrimaFaseCertificatoMedicoAgenzia`, `gestioneCertificatoMedico/stampaRicevutaPrimaFase` |

Il test `tests/unit/motorizzazione/specs-manifest.test.ts` controlla che questi file ci siano e che le impronte corrispondano.

## Cose da sapere (verificate sui file)

- **L'indirizzo nei WSDL non si usa mai.** I `soap:address` puntano a nomi interni del Ministero (`ws-simot-be-prod.sidt.local`, `sviluppo.apps.dtt`, `localhost`…). Gli indirizzi veri (produzione via VPN, produzione «accesso da Internet», collaudo) li sceglie il client per ambiente: 003 §2.1. Nel manifest restano come `addressInWsdl` solo per riferimento.
- **Il blocco `login` contiene solo `codicePin`.** Utente e password non sono nei messaggi: come si passano è la domanda n. 1 al CED (003 §8).
- **PIN: lo schema ammette fino a 10 caratteri**, anche se il tipo si chiama `VarCharOtto` e il 003 dice «max 8». Vale lo schema per la validazione; la lunghezza reale del PIN si conferma col CED.
- **I tipi si ripetono in ogni WSDL ma non sono sempre uguali**: su 627 tipi con nome, 13 hanno definizioni diverse a seconda del WSDL (verifica dell'8/12/2026; tra questi `AbbinamentoManualeType`, usato da pagoPA). Tipi e validazione si generano quindi **dal WSDL del servizio che si chiama**, mai da uno schema «unico» messo insieme.
