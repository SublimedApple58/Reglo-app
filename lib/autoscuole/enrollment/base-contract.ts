/**
 * Contratto e informativa BASE di Reglo (decisione del 10/12): valgono per ogni
 * autoscuola finché non ne pubblica di suoi. Un testo pubblicato
 * dall'autoscuola prende il posto di quello base, tipo per tipo.
 *
 * Nel registro firme una firma del testo base ha `templateId` null, la sua
 * `templateVersion` (questa) e l'impronta del testo (`textSha256`).
 * MAI cambiare questi testi senza alzare BASE_CONTRACT_VERSION: le impronte
 * delle firme già fatte devono restare verificabili con la storia git.
 * Fonte: plans/gestionale/rilascio/contratto-base.md e informativa-base.md.
 */

export const BASE_CONTRACT_VERSION = 1;
const BASE_PUBLISHED_AT = new Date("2026-12-10T00:00:00.000Z");

export type ContractTemplateLike = {
  /** null = testo base di Reglo. */
  id: string | null;
  kind: string;
  version: number;
  title: string;
  body: string;
  publishedAt: Date | null;
};

export const BASE_CONTRACT: ContractTemplateLike = {
  id: null,
  kind: "contract",
  version: BASE_CONTRACT_VERSION,
  title: "Contratto di iscrizione",
  body: "# 1. Oggetto\nL'autoscuola prepara l'allievo all'esame per la patente scelta al momento dell'iscrizione: lezioni di teoria, guide pratiche e le pratiche presso la Motorizzazione (Ufficio della Motorizzazione Civile). Il contratto vale tra l'allievo e l'autoscuola. Reglo è solo lo strumento con cui l'autoscuola gestisce iscrizioni, documenti e guide.\n\n# 2. Iscrizione\nL'iscrizione vale dalla firma di questo contratto. L'allievo consegna i documenti richiesti dal fascicolo: documento d'identità, codice fiscale, certificato medico, foto e firma, e gli altri che la legge chiede per la patente scelta. L'allievo garantisce che i dati e i documenti sono veri e aggiornati e avvisa l'autoscuola se cambiano.\n\n# 3. Allievi minorenni\nPer un allievo minorenne il contratto lo firma anche un genitore o chi esercita la responsabilità genitoriale, che si impegna anche per i pagamenti. L'allievo firma per la sua parte. Le comunicazioni importanti vanno anche al genitore.\n\n# 4. Prezzi e pagamenti\nI prezzi sono quelli del listino dell'autoscuola in vigore al momento dell'iscrizione, che l'autoscuola mette a disposizione dell'allievo prima della firma. Il listino indica cosa è compreso nel prezzo e cosa si paga a parte (per esempio guide aggiuntive, ripetizione degli esami, duplicati).\nLe spese dovute alla Motorizzazione e allo Stato (diritti, imposte di bollo, bollettini) sono a carico dell'allievo: l'autoscuola può anticiparle e chiederne il rimborso.\nI pagamenti si fanno nei modi e nei tempi indicati dall'autoscuola. Ogni pagamento ha la sua ricevuta o fattura.\n\n# 5. Guide e disdette\nLe guide si prenotano con l'app Reglo o in sede, secondo la disponibilità degli istruttori e dei veicoli. L'allievo si presenta puntuale, con il foglio rosa e un documento valido, in condizioni idonee alla guida.\nUna guida si può disdire senza costi entro il preavviso indicato dall'autoscuola. Una guida disdetta dopo quel termine, o non fatta per assenza dell'allievo, può essere addebitata. Se la guida salta per causa dell'autoscuola, si recupera senza costi.\nL'istruttore può interrompere la guida se ci sono condizioni di pericolo o se l'allievo non è in condizioni di guidare.\n\n# 6. Esami e Motorizzazione\nL'autoscuola presenta le domande e prenota gli esami presso la Motorizzazione nei tempi che questa mette a disposizione: le date d'esame non dipendono dall'autoscuola. L'autoscuola accompagna l'allievo all'esame di guida con il veicolo dell'autoscuola.\nGli esami vanno sostenuti entro i termini e il numero di tentativi previsti dalla legge. Se un termine scade o un esame non è superato, si rifanno le pratiche necessarie, con le spese indicate nel listino.\n\n# 7. Durata e recesso\nIl contratto dura fino al conseguimento della patente o alla scadenza dei termini di legge per gli esami.\nSe il contratto è firmato a distanza (per esempio dall'app, senza essere in sede), l'allievo può recedere entro 14 giorni dalla firma senza dare motivi e senza costi, come previsto dal Codice del Consumo (artt. 52 e seguenti), con una comunicazione scritta all'autoscuola. Se l'allievo chiede di cominciare le lezioni o le guide prima della fine dei 14 giorni, in caso di recesso paga solo quello che ha già ricevuto.\nDopo i 14 giorni l'allievo può comunque recedere in qualsiasi momento con una comunicazione scritta: paga le lezioni, le guide e le spese già sostenute fino a quel momento, secondo il listino.\nL'autoscuola può recedere se l'allievo non paga quanto dovuto dopo un sollecito scritto o se tiene comportamenti che mettono a rischio la sicurezza, restituendo quanto pagato per servizi non ancora resi.\n\n# 8. Comunicazioni\nLe comunicazioni tra autoscuola e allievo possono avvenire tramite l'app Reglo, per email o per messaggio ai recapiti indicati nel fascicolo.\n\n# 9. Dati personali\nI dati dell'allievo e del genitore sono trattati come descritto nell'informativa privacy, che fa parte di questa iscrizione.\n\n# 10. Legge applicabile e foro\nIl contratto è regolato dalla legge italiana. Per ogni controversia con un allievo consumatore è competente il giudice del luogo in cui l'allievo risiede o ha il domicilio, come previsto dal Codice del Consumo. Resta possibile ricorrere alle procedure di risoluzione alternativa delle controversie previste dalla legge.",
  publishedAt: BASE_PUBLISHED_AT,
};

export const BASE_PRIVACY: ContractTemplateLike = {
  id: null,
  kind: "privacy",
  version: BASE_CONTRACT_VERSION,
  title: "Informativa privacy",
  body: "# Chi tratta i dati\nIl titolare del trattamento è l'autoscuola a cui ti iscrivi. I suoi recapiti sono nell'app Reglo e in sede.\nReglo S.r.l., sede legale a Roma, P.IVA e C.F. 18736761000, PEC reglosrl@pec.it, che fornisce all'autoscuola l'app e il gestionale, tratta i dati per conto dell'autoscuola come responsabile del trattamento (art. 28 del Regolamento UE 2016/679, «GDPR»), solo secondo le sue istruzioni e con misure di sicurezza adeguate.\n\n# Quali dati\n- Dati anagrafici e di contatto: nome, cognome, data e luogo di nascita, codice fiscale, cittadinanza, residenza, telefono, email.\n- Documenti: documento d'identità, permesso di soggiorno se serve, tessera sanitaria, foto e firma per la patente.\n- Certificato medico e anamnesi per l'idoneità alla guida: sono dati relativi alla salute e si trattano solo perché la legge li richiede per la patente.\n- Dati della pratica e del percorso: lezioni, guide, esami, pagamenti, valutazioni dell'istruttore.\n- Durante le guide, se l'istruttore usa la funzione percorso, la posizione del veicolo.\n- Per gli allievi minorenni, i dati e il documento del genitore o tutore che firma.\n- Dati tecnici dell'app (dispositivo, indirizzo IP, registro delle firme) per sicurezza e prova delle firme.\n\n# Perché e su quale base\n- Iscrizione, lezioni, guide, esami e pagamenti: per eseguire il contratto (art. 6, par. 1, lett. b GDPR).\n- Pratiche presso la Motorizzazione, obblighi fiscali e contabili: per obblighi di legge (art. 6, par. 1, lett. c). Il certificato medico si tratta per gli stessi obblighi (art. 9, par. 2, lett. g).\n- Sicurezza dell'app, prova delle firme e difesa dei diritti: per legittimo interesse dell'autoscuola (art. 6, par. 1, lett. f).\n- Comunicazioni facoltative (per esempio promozioni o foto sui social): solo con il tuo consenso, che puoi ritirare quando vuoi senza conseguenze sull'iscrizione.\nI dati richiesti per l'iscrizione e per la patente sono necessari: senza, l'autoscuola non può iscriverti né presentare le pratiche.\n\n# A chi vanno\nAlla Motorizzazione e agli altri uffici pubblici quando la legge lo richiede, ai medici abilitati per la visita, ai fornitori che aiutano l'autoscuola (Reglo e i servizi tecnici che usa per server, archiviazione e messaggi, tutti come responsabili del trattamento), a consulenti e commercialisti dell'autoscuola. I dati non si vendono e non si diffondono.\nSe un fornitore tratta dati fuori dall'Unione Europea, lo fa solo con le garanzie previste dal GDPR, come le clausole contrattuali tipo della Commissione Europea.\n\n# Per quanto tempo\nI dati della pratica si conservano per tutta la durata del percorso e poi per il tempo previsto dalla legge: fino a 10 anni per contratto, documenti contabili e fiscali. Documenti d'identità, certificato medico e posizioni delle guide si cancellano quando non servono più per la pratica o per la difesa dei diritti. I dati trattati con il consenso si conservano finché non lo ritiri.\n\n# I tuoi diritti\nPuoi chiedere all'autoscuola di accedere ai tuoi dati, correggerli, cancellarli, limitarne il trattamento, riceverli in un formato leggibile (portabilità) e opporti ai trattamenti basati sul legittimo interesse (artt. 15–22 GDPR). Per un allievo minorenne i diritti li esercita il genitore o tutore.\nPuoi anche presentare reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).\n\n# Sicurezza\nI dati viaggiano cifrati, i documenti stanno in archivi privati accessibili solo all'autoscuola e a chi la aiuta, e ogni accesso è protetto da credenziali personali.",
  publishedAt: BASE_PUBLISHED_AT,
};

/** Il testo in vigore: quello dell'autoscuola se l'ha pubblicato, altrimenti quello base. */
export function withBaseFallback<T extends { kind: string }>(
  kind: "contract" | "privacy",
  own: T | null,
): T | ContractTemplateLike {
  if (own) return own;
  return kind === "contract" ? BASE_CONTRACT : BASE_PRIVACY;
}
