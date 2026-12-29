# Segretaria — impostazioni (Impostazioni › Segretaria)

Pagina della segretaria AI nell'overlay Impostazioni (`?tab=settings&pane=voice`).
Rifatta in UI v2 nel piano 004, fase 10 (20/12/2026). Il motore della voce è in
[voice-ai.md](voice-ai.md); l'accesso «solo Segretaria» in [secretary-only.md](secretary-only.md).

## File

- `components/pages/Autoscuole/VoiceSettingsPane.tsx` — la pagina (`data-testid="voice-settings-pane"`).
- `components/pages/Autoscuole/VoiceInactiveState.tsx` — modulo spento (`voiceFeatureEnabled` falso): «Richiedi attivazione».
- `components/pages/Autoscuole/dialogs/VoiceLineTutorialModal.tsx` — tutorial di attivazione (deviazione di chiamata, numero di trasferimento) e «Attiva linea».
- Dati: `getAutoscuolaSettings` / `updateAutoscuolaSettings` (`lib/actions/autoscuole-settings.actions.ts`), campi `voice*`.
- Mattoni UI v2: `SettingRow`, `SettingsSidePanel`, `PanelTitle`, `Tiles`, `TIME_FIELD`, `FADE` (`settings-v2/atoms.tsx`), `FloatingField` (`settings-v2/AddButton.tsx`), `SectionHead`, `RowLink`, `compressDays` (`instructors-v2/shared.tsx`), `Btn`/`Sheet` (`components/agenda-v3/kit.tsx`).

## Stati della pagina

1. **Caricamento**: skeleton v2 (`SkBar`) con l'impalcatura delle righe.
2. **Modulo spento**: `VoiceInactiveState`.
3. **Linea spenta** (`voiceAssistantEnabled` falso):
   - linea pronta (`voiceProvisioningStatus === "ready"` e `voiceLineRef`): «Linea telefonica» + CTA primaria (lime) «Attiva linea» → tutorial;
   - non pronta: «Linea in configurazione», CTA spenta (niente più avviso giallo).
4. **Linea attiva**: una pagina sola a sezioni (al posto delle vecchie quattro schede, quindi niente più `?sub=`):

| Sezione | Riga | Controllo | Campo |
|---|---|---|---|
| Linea | Linea attiva | interruttore → conferma «Disattivare la linea?» (`Sheet`) | `voiceAssistantEnabled` |
| | Numero di trasferimento | «Modifica» → pannello | `voiceHandoffPhone` (obbligatorio a linea attiva) |
| | Orari di ufficio | «Modifica» → pannello (giorni a tessere, inizio–fine) | `voiceOfficeHours` |
| Cosa può fare | Rispondere alle domande | interruttore | `voiceAllowedActions` ∋ `faq` |
| | Dare informazioni sulle lezioni | interruttore | `voiceAllowedActions` ∋ `lesson_info` |
| | Prenotare guide | interruttore | `voiceAllowedActions` ∋ `booking` **e** `voiceBookingEnabled` |
| In chiamata | Avviso legale | interruttore | `voiceLegalGreetingEnabled` |
| | Saluto | «Modifica» → pannello (interruttore + testo, max 500) | `voiceCustomGreeting` (vuoto = saluto standard) |
| | Trasferimento a una persona | «Modifica» → pannello (interruttore + «Quando trasferire», max 1000) | `voiceHandoffDuringCallEnabled`, `voiceHandoffDuringCallInstructions` |
| | Istruzioni | «Modifica» → pannello (testo, max 1500) | `voiceInstructions` |
| Registrazioni | Registra l'audio | interruttore | `voiceRecordingEnabled` |
| | Trascrivi le chiamate | interruttore | `voiceTranscriptionEnabled` |

## Regole

- **Interruttori**: salvano al tocco; l'interruttore si sposta subito e torna com'era se il server rifiuta (toast). Uno alla volta.
- **Pannelli**: bozza locale, un solo «Salva» (spento finché non cambi niente o se il dato non è valido: numero vuoto a linea attiva, nessun giorno, fine prima dell'inizio, saluto acceso ma vuoto). Lo stato arriva sempre dalla risposta del server.
- **Azioni**: ne resta accesa almeno una («Deve restare attiva almeno un'azione.»).
- **«Prenotare guide» = una riga sola** (decisione di Tiziano, 20/12/2026). Nel backend sono due campi: `voiceAllowedActions` (finisce nel prompt come «AZIONI CONSENTITE») e `voiceBookingEnabled` (accende gli strumenti `find_student` / `check_availability` / prenotazione in `lib/autoscuole/voice.ts`). Senza `voiceBookingEnabled` la segretaria non prenota comunque, quindi la riga mostra `voiceBookingEnabled`: accesa scrive `voiceBookingEnabled: true` e aggiunge `booking`; spenta scrive `false` e toglie `booking`. Il server (`autoscuole-settings.actions.ts`) rifiuta già `voiceBookingEnabled` senza l'azione `booking`.
- **Saluto spento** = `voiceCustomGreeting: null` (saluto standard), come prima.
- Colori: neutri, CTA `#222`; nessun lime, navy o giallo.

## Test

- `tests/e2e/autoscuole-smoke.spec.ts` (Segretaria): pagina a sezioni («Cosa può fare», «Prenotare guide», «Orari di ufficio») oppure invito ad attivare la linea.
- Test id: `voice-line`, `voice-action-faq`, `voice-action-lesson-info`, `voice-booking`, `voice-panel-save`, `voice-deactivate-confirm`, `voice-handoff-input`, `voice-greeting-input`, `voice-rules-input`, `voice-instructions-input`.
