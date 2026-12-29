/**
 * Il punto di passaggio unico delle comunicazioni-evento (REG-604).
 *
 * Una chiamata, N canali, una riga di registro per canale. Prima esistevano
 * **21 punti di invio** che si scrivevano la cascata a mano — di solito una
 * push seguita da un'email — e nessuno di loro guardava i canali configurati
 * dall'autoscuola: quella impostazione governava solo i promemoria.
 *
 * ## Perché non sta dentro `communications.ts`
 *
 * I promemoria hanno una cascata loro, con dentro il motore delle regole e i
 * template di messaggio configurabili. Quelli sono **già** conformi ai canali.
 * Qui c'è il resto: annullamenti, spostamenti, chiusure, offerte, pagamenti,
 * esami. Il pezzo condiviso fra i due mondi è `reminder-channels.ts`, che è
 * l'unico posto che sa cosa vuol dire «i canali di quest'autoscuola».
 *
 * ## WhatsApp
 *
 * La struttura lo prevede già, ma oggi **nessuno** di questi messaggi ha un
 * template approvato da Meta, e fuori dalla finestra di 24 ore Meta non
 * consente testo libero. Per questo `supports` di default è `["push","email"]`:
 * quando il template arriverà, al punto di invio basterà allargare `supports` e
 * passare `whatsapp` — qui non cambia niente.
 */
import type { DeliveryChannel } from "@/lib/autoscuole/delivery-log";
import { deliverAndLog, logSkipped } from "@/lib/autoscuole/delivery-log";
import { deliverWhatsApp } from "@/lib/autoscuole/whatsapp-delivery";
import { PUSH_ONLY_KINDS } from "@/lib/autoscuole/whatsapp-templates";
import type { WhatsAppTemplateKind } from "@/lib/autoscuole/whatsapp-templates";
import { sendAutoscuolaPushToUsers } from "@/lib/autoscuole/push";
import { sendDynamicEmail } from "@/email";
import type { ChannelAudience } from "@/lib/autoscuole/reminder-channels";
import { resolveChannels } from "@/lib/autoscuole/reminder-channels";
import { deliverToEach } from "@/lib/autoscuole/channel-cascade";
import type { MessageChannelKey } from "@/lib/autoscuole/message-channels";
import { prisma } from "@/db/prisma";
import { isAudienceSilenced } from "@/lib/autoscuole/maintenance-gate";

/** I canali tecnicamente possibili oggi per un messaggio-evento. */
export const EVENT_CHANNELS = ["push", "email"] as const;

/** Messaggi che esistono solo come push: non c'è un'email da mandare. */
export const PUSH_ONLY = ["push"] as const;

/**
 * I messaggi-evento che hanno un template Meta approvato (decisione del 16/10:
 * guida annullata, spostata, cambio luogo, esame fissato).
 *
 * Esiste come costante e non come lista scritta a mano nei punti di invio
 * perché la domanda «quali messaggi possono finire su WhatsApp?» deve avere una
 * risposta sola e leggibile. Il secondo cancello — «esiste il template?» — lo
 * tiene `deliverWhatsApp`.
 */
export const EVENT_CHANNELS_WITH_WHATSAPP = ["push", "email", "whatsapp"] as const;

export type NotifyRecipient = {
  userId: string;
  email?: string | null;
  phone?: string | null;
};

export type NotifyInput = {
  companyId: string;
  /**
   * Un solo valore per due usi: finisce nel registro **e** in `data.kind`
   * della push, che è quello che il mobile legge per l'inbox. Tenerli separati
   * era un modo di farli divergere.
   */
  kind: string;
  /**
   * REG-771: la riga di «Promemoria e notifiche» da cui leggere i canali, se
   * diversa da `kind`. Serve quando lo stesso `kind` va a pubblici diversi con
   * righe diverse (lo spostamento: allievi e istruttori).
   */
  channelKey?: MessageChannelKey;
  audience: ChannelAudience;
  recipient: NotifyRecipient;
  title: string;
  body: string;
  /** Default `EVENT_CHANNELS`. Passa `PUSH_ONLY` per i messaggi senza email. */
  supports?: readonly DeliveryChannel[];
  /**
   * Canali già risolti dal chiamante, che scavalcano la lettura
   * dell'impostazione.
   *
   * Serve ai tre messaggi di **offerta** — posto libero, invito a guida di
   * gruppo, richiesta di sostituzione — che dal 22/10 (REG-500) escono solo
   * come push (`OFFER_CHANNELS`): sono proposte, non impegni presi. Prima
   * seguivano `slotFillChannels`, esposta in UI come «Cancellazioni» — nome
   * sbagliato per quello che faceva, tolta.
   */
  channels?: readonly DeliveryChannel[];
  /**
   * WhatsApp, quando il canale è fra quelli attivi.
   *
   * - `logKind`: con che nome registrare il tentativo, se diverso da `kind`.
   *   I tre messaggi di offerta lo usano per conservare le righe che
   *   scrivevano già prima di REG-604.
   * - `templateKind`: il template approvato da Meta. **Oggi nessuno di questi
   *   messaggi ne ha uno**, quindi resta vuoto e `deliverWhatsApp` registra
   *   uno `skipped` col motivo — che è esattamente il comportamento di prima
   *   (REG-500). Il giorno in cui il template esiste, si valorizza qui e
   *   l'invio parte senza altre modifiche.
   */
  whatsapp?: {
    logKind?: string;
    templateKind?: WhatsAppTemplateKind;
    values: Record<string, string>;
  };
  /** Payload della push. `kind` viene aggiunto da qui, non va ripetuto. */
  data?: Record<string, unknown>;
  appointmentId?: string | null;
  /** Lezioni v2: la lezione teorica (registro e anti-doppioni) e campi in più del registro. */
  blockId?: string | null;
  logExtra?: Record<string, string | number | null>;
  /** Oggetto dell'email, se diverso dal titolo (che porta l'emoji). */
  emailSubject?: string;
};

const pushOnlyKinds = new Set<string>(PUSH_ONLY_KINDS);

/**
 * REG-758: i cambi di programma che l'allievo non deve ricevere su una guida
 * di cui non sa ancora niente. Finché l'avviso «guida fissata» è in coda
 * (`creationNotice = "pending"`), annullarla o spostarla resta muto: se è
 * annullata l'avviso non parte proprio, se è spostata parte col nuovo orario.
 * Lo stesso vale se la coda l'ha scartata (`skipped`): non è mai stata
 * annunciata. Il recupero dell'inbox applica la stessa regola.
 */
const SILENT_WHILE_CREATION_PENDING = new Set([
  "appointment_cancelled",
  "appointment_rescheduled",
  "appointment_location_changed",
]);

async function creationNoticeStillQueued(input: NotifyInput): Promise<boolean> {
  if (input.audience !== "student" || !input.appointmentId) return false;
  if (!SILENT_WHILE_CREATION_PENDING.has(input.kind)) return false;
  const appointment = await prisma.autoscuolaAppointment.findUnique({
    where: { id: input.appointmentId },
    select: { creationNotice: true },
  });
  // `skipped` = la coda l'ha scartata senza annunciarla (annullata, già
  // iniziata, funzione spenta): l'allievo non la conosce neanche lui.
  return appointment?.creationNotice === "pending" || appointment?.creationNotice === "skipped";
}

/**
 * Manda il messaggio su tutti i canali accesi per lui (App, WhatsApp, Email,
 * in quest'ordine: vedi `message-channels.ts` e `channel-cascade.ts`).
 * **Non lancia mai**: un canale caduto non deve fermare gli altri né
 * l'operazione che l'ha generato.
 */
export async function notifyAutoscuolaUser(input: NotifyInput): Promise<void> {
  if (await creationNoticeStillQueued(input)) return;
  // REG-773: autoscuola in manutenzione → niente messaggi a chi è bloccato.
  // Resta una riga di registro: chi guarda «Ultimi invii» capisce il perché.
  // Il messaggio non si recupera allo sblocco.
  if (await isAudienceSilenced(input.companyId, input.audience)) {
    await logSkipped(
      {
        companyId: input.companyId,
        kind: input.kind,
        channel: "push",
        recipient: input.recipient.userId,
        appointmentId: input.appointmentId ?? null,
        studentId: input.audience === "student" ? input.recipient.userId : null,
        blockId: input.blockId ?? null,
        extra: input.logExtra,
        body: input.body,
      },
      "autoscuola in manutenzione",
    );
    return;
  }
  const supports = input.supports ?? EVENT_CHANNELS;
  const channels = input.channels
    ? supports.filter((channel) => input.channels!.includes(channel))
    : await resolveChannels(
        input.companyId,
        input.audience,
        supports,
        input.channelKey ?? input.kind,
      );
  if (!channels.length) return;

  const attempt = {
    companyId: input.companyId,
    kind: input.kind,
    appointmentId: input.appointmentId ?? null,
    studentId: input.audience === "student" ? input.recipient.userId : null,
    blockId: input.blockId ?? null,
    extra: input.logExtra,
    body: input.body,
  };

  // REG-767: su tutti e soli i canali accesi per questa comunicazione (era la
  // cascata di REG-500, che si fermava al primo canale che consegnava).
  await deliverToEach(channels, {
    push: () =>
      deliverAndLog(
        { ...attempt, channel: "push", recipient: input.recipient.userId },
        (userId) =>
          sendAutoscuolaPushToUsers({
            companyId: input.companyId,
            userIds: [userId],
            title: input.title,
            body: input.body,
            data: { kind: input.kind, ...(input.data ?? {}) },
          }),
      ),
    // Un cancello oltre ai canali: i messaggi esclusi da WhatsApp per scelta —
    // gli inviti, decisione del 21/09 per costo e rischio di segnalazione. Il
    // secondo cancello, «esiste un template approvato?», lo tiene già
    // `deliverWhatsApp`, che in caso negativo registra il motivo invece di
    // sbattere contro il fornitore.
    ...(input.whatsapp && !pushOnlyKinds.has(input.kind)
      ? {
          whatsapp: () =>
            deliverWhatsApp(
              {
                ...attempt,
                kind: input.whatsapp!.logKind ?? input.kind,
                recipient: input.recipient.phone ?? "",
              },
              {
                values: input.whatsapp!.values,
                ...(input.whatsapp!.templateKind
                  ? { templateKind: input.whatsapp!.templateKind }
                  : {}),
              },
            ),
        }
      : {}),
    email: () =>
      deliverAndLog(
        { ...attempt, channel: "email", recipient: input.recipient.email ?? "" },
        (to) =>
          sendDynamicEmail({
            to,
            subject: input.emailSubject ?? input.title,
            body: input.body,
          }),
      ),
  });
}

/**
 * Lo stesso messaggio a più persone. Serio: in serie, non in parallelo — ogni
 * invio scrive una riga di registro, e N invii paralleli su un invito di
 * gruppo da 180 destinatari aprirebbero 360 scritture insieme.
 */
export async function notifyAutoscuolaUsers(
  recipients: NotifyRecipient[],
  input: Omit<NotifyInput, "recipient">,
): Promise<void> {
  for (const recipient of recipients) {
    await notifyAutoscuolaUser({ ...input, recipient });
  }
}
