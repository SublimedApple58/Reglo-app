# Foto profilo + Firma allievo (con export Portale dell'automobilista)

**Stato:** implementato su branch `feature/foto-firma-allievo` (2026-08-04, per demo prospect). Controparte mobile: `reglo-mobile/docs/features/student-photo-signature.md`.

## Cosa fa

- L'allievo carica dall'app mobile la **foto profilo** (fotocamera/libreria) e appone la **firma** su un pad touch. Gli originali sono salvati **così come caricati/disegnati** (nessun adattamento in upload).
- Nel dettaglio allievo web (drawer di `AutoscuoleStudentsPage`, tab Riepilogo, sezione "Foto e firma") lo staff vede le anteprime e scarica ciascun asset in due varianti: **Originale** e **Adattata per Portale dell'automobilista** (crop/resize/compress al volo).

## Modello dati

- `User.image` (esistente, chiave R2): riusato come foto profilo — la foto caricata dall'allievo È l'avatar.
- `User.signatureKey` (nuovo, chiave R2): PNG trasparente della firma. Migrazione `20260804090000_add_user_signature_key` (additiva).
- Modulo «Gestionale» ([fascicolo-web.md](fascicolo-web.md)), migrazioni additive `20261210010000_reg865_photo_verified` e `20261210040000_reg965_uploaded_by`:
  - `User.photoVerifiedKey` / `photoVerifiedAt` / `photoVerifiedById`: la foto è verificata dalla segreteria quando `photoVerifiedKey === User.image`. Una foto nuova ha una chiave nuova e torna «in verifica» da sola.
  - `User.photoUploadedKey` / `photoUploadedById`, `User.signatureUploadedKey` / `signatureUploadedById`: chi ha caricato. L'autore vale solo se la chiave è quella di adesso. Li scrivono le due route dell'app (l'allievo) e la route web dello staff.

## Specifiche portale (costanti modificabili)

`lib/portal-image-specs.ts` — UNICA fonte: mm, dpi, formato, KB target e **limiti ufficiali** (Appendice B delle specifiche MIT v7.25, verificati il 08/12/2026, REG-843). Foto: 33×40mm @200dpi → 260×315 JPEG, obiettivo ≤27KB, massimo ufficiale 35KB, base/altezza 0,79–1. Firma: 30×6mm @200dpi → 236×47 JPEG, obiettivo ≤18KB, **massimo ufficiale 20KB**, altezza/base 0,18–0,22 (236×47 = 0,199). `checkPortalImage(spec, {bytes,width,height,dpi})` controlla un file contro i limiti (usato nei test; lo riuserà la Fase 1/F3 per i controlli d'invio). `SIGNATURE_ORIGINAL_SCALE` = scala di rasterizzazione dell'originale firma.

## File

| File | Ruolo |
|------|-------|
| `lib/portal-image-specs.ts` | Costanti specifiche portale |
| `lib/images/portal.ts` | Pipeline sharp: `photoToPortalVariant` (crop cover + loop qualità JPEG), `signatureToPortalVariant` (trim + flatten bianco + contain), `rasterizeSignature` (tratti vettoriali → SVG → PNG trasparente) |
| `app/api/mobile/profile/photo/route.ts` | POST multipart (Bearer mobile) → R2 `users/{userId}/photo-*`, aggiorna `User.image` |
| `app/api/mobile/profile/signature/route.ts` | POST JSON `{strokes,width,height,strokeWidth}` (Bearer mobile) → rasterizza server-side → R2 `users/{userId}/signature-*.png`, aggiorna `User.signatureKey` |
| `app/api/mobile/me/route.ts` | Esteso: `user.photoUrl` + `user.signatureUrl` (signed URL) |
| `app/api/students/[studentUserId]/media/[kind]/route.ts` | GET download web: `kind=photo\|signature`, `?variant=original\|portale`; auth sessione + staff della company attiva + allievo membro della stessa company; `Content-Disposition: attachment` |
| `app/api/students/[studentUserId]/media/[kind]/route.ts` (POST) | Caricamento dello staff. Foto: come prima, in più scrive sempre autore e verifica (`photoUploaded*`, `photoVerified*`), che si leggono solo a modulo «Gestionale» acceso. Firma (REG-965): solo a modulo acceso (403 altrimenti), dalla finestra del fascicolo |
| `lib/actions/student-media.actions.ts` | `getStudentMediaOverview(studentUserId)` → signed URL anteprime (stessa auth del download) |
| `components/pages/Autoscuole/StudentMediaSection.tsx` | Sezione "Firma" del drawer (anteprima + link Originale/Portale); passa gli URL al parent via onLoaded |
| `components/pages/Autoscuole/AutoscuoleStudentsPage.tsx` | Testata drawer: avatar 64px + bottone fotocamera (upload staff). REG-775: lo scarico della foto (Originale/Portale) sta in «Documenti» insieme alla firma, cioè `StudentMediaSection` nel Riepilogo |

## Note

- `sharp` e `server-only` ora dipendenze dirette in `package.json`.
- La firma NON viene inviata come immagine dal telefono: arrivano i tratti vettoriali e il server li rasterizza 1:1 (nessun modulo nativo mobile per lo screenshot del canvas).
- La variante portale è generata **on-the-fly a ogni download** (nessuna cache R2): specs ritoccabili senza rigenerare nulla.
- Il loop qualità JPEG sceglie la qualità più alta sotto `targetMaxKb`; se nemmeno alla qualità minima si sta sotto `limits.maxKb` (ufficiale) lancia un errore invece di dare un file che il Portale scarterebbe (in pratica non succede: la firma pesa pochi KB).
- **Due modalità (REG-961)**: la route di download sceglie `official` solo se l'autoscuola ha il **modulo Gestionale** acceso ([gestionale-module.md](gestionale-module.md)); per tutte le altre `legacy`, cioè il file esattamente come prima di REG-843 (72 dpi, obiettivo firma 35 KB = `legacyTargetMaxKb`, nessun errore). I pixel sono identici nelle due modalità. Quanto segue vale per `official`.
- Il JPEG dichiara **200 dpi** (prima usciva a 72 dpi, cioè una firma «larga 83 mm» per chi legge i DPI). Per scrivere i DPI senza copiare l'EXIF dell'originale (GPS, telefono) la pipeline passa da un PNG senza metadati.

## Foto negli avatar OVUNQUE (estensione 2026-08-04)

Ogni avatar a iniziali mostra la foto profilo se presente, via **risoluzione batched client-side** (nessun serializer di lista toccato):

- `lib/actions/user-photos.actions.ts` — `getUserPhotoUrls({userIds, instructorIds})`: company-scoped, funziona da web (sessione) e mobile (Bearer, via `getActiveCompanyContext`).
- `app/api/autoscuole/user-photos/route.ts` — GET per il mobile (`ids`/`instructorIds` CSV).
- `components/ui/user-photo.tsx` — cache modulo + batching 50ms; hook `useUserPhotoUrl`/`useInstructorPhotoUrl`, wrapper `UserPhotoCircle` (foto se c'è, children=iniziali altrimenti), `invalidateUserPhoto`.
- Siti patchati web: `AutoscuoleStudentsPage` (StudentAvatar: lista+drawer), `AutoscuoleAgendaPage` (allievi esame ×3, istruttori week/day), `InstructorsTab`, `GroupLessonManageDialog`/`CreateDialog`, `AdminUsersPage`, `AutoscuoleVoicePage`.
- Upload web staff: bottone fotocamera sull'avatar del drawer → `POST /api/students/[id]/media/photo`.
- **Esclusi (fallback iniziali, eventuale follow-up)**: `OwnerNotificationsBell` (payload senza userId), `components/shared/header/user-button.tsx` (header legacy), picker mobile label-only.

## Copia avatar 512 px (REG-639 giro Road, 28/10/2026)

Gli originali restano intatti (richiesta esplicita, servono per i documenti), ma pesavano anche 2–3 MB e l'app li scaricava interi per ogni avatar. Ora accanto a ogni foto profilo c'è una copia quadrata 512 px JPEG, `<image>.avatar-512.jpg`, con `Cache-Control: public, max-age=31536000, immutable`.

- `lib/images/avatar-variant.ts`: chiave della copia, `currentAvatarKey(image, imageAvatar)` (la copia vale solo se deriva dall'`image` attuale), `buildAvatarJpeg` (sharp: rotazione EXIF, crop centrato, JPEG q82). Senza `server-only`: la usa anche lo script.
- `lib/storage/avatar.ts`: `saveAvatarVariant()`, chiamata dopo ogni scrittura di `User.image`: upload mobile (`/api/mobile/profile/photo`), foto allievo (`/api/students/[id]/media/photo`), upload web (`/api/uploads/avatar`, `saveUserAvatar`). Best-effort: se fallisce l'avatar resta l'originale.
- **HEIC/HEIF** (fix/foto-fascicolo-app, 26/12/2026): Chrome non lo apre e lo `sharp` precompilato non decodifica HEVC. `lib/storage/viewable-upload.ts` (punto unico per foto, firma e documenti del fascicolo, vedi `docs/features/documenti-allievo.md`) `storeViewableUpload()` (usata da `/api/mobile/profile/photo` e `/api/students/[id]/media/[kind]`) salva l'HEIC originale com'è (`…/photo-<uuid>.heic`, mai cancellato) e accanto il JPEG a piena risoluzione (`…/photo-<uuid>.jpg`, `heic-convert` puro JS, `lib/images/heic.ts`): `User.image`/`signatureKey` e i campi «caricata da» puntano al JPEG e la copia avatar si fa dal JPEG. Recupero dei file già salvati in HEIC: `scripts/heic-to-jpeg.ts` (prova di default, `--apply`, `--revert <file>`).
- `User.imageAvatar` (migrazione `20261102120000_user_image_avatar`, additiva). `account-deletion` la azzera con `image`.
- `getUserPhotoUrls` serve la copia quando è valida, altrimenti l'originale.
- Foto già caricate: `scripts/avatar-variants.ts` (prova / `--apply` / `--revert`, su prod anche `--prod`). Idempotente; il revert azzera `imageAvatar` e cancella solo le copie.
- Nuovo percorso che scrive `User.image` → chiamare `saveAvatarVariant` (se no l'avatar resta l'originale, mai una foto vecchia).

## Connessioni

- **Avatar web esistente** (`app/api/uploads/avatar`, `lib/actions/storage.actions.ts`): stesso campo `User.image` — un upload dall'app sostituisce l'avatar mostrato ovunque (voluto).
- **Storage R2**: `lib/storage/r2.ts` condiviso con avatar/logo/company-documents.
- **Mobile**: tipi `UserPublic.photoUrl/signatureUrl`, `UploadMediaPayload`, `UploadSignatureInput` in `reglo-mobile/src/types/regloApi.ts`.
- **Cancellazione account (REG-629)**: `deleteAndAnonymizeUserAccount` azzera `image` e `signatureKey` e cancella i due file da R2 (best-effort). Vedi [former-students.md](former-students.md).
