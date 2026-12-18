import type { CompanyService } from "@prisma/client";

export const SERVICE_KEYS = [
  "AUTOSCUOLE",
] as const;

export type ServiceKey = (typeof SERVICE_KEYS)[number];

export type ServiceStatus = "active" | "disabled";

export type ServiceLimits = {
  documentsPerMonth?: number;
  workflowRunsPerMonth?: number;
  aiCreditsPerMonth?: number;
  availabilityWeeks?: number;
  studentReminderMinutes?: number;
  instructorReminderMinutes?: number;
  slotFillChannels?: ("push" | "whatsapp" | "email")[];
  studentReminderChannels?: ("push" | "whatsapp" | "email")[];
  instructorReminderChannels?: ("push" | "whatsapp" | "email")[];
  appBookingActors?: "students" | "instructors" | "both";
  instructorBookingMode?: "manual_full" | "manual_engine";
  weeklyBookingLimitEnabled?: boolean;
  weeklyBookingLimit?: number;
  /** Blocco automatico prenotazioni quando l'allievo supera la soglia di guide
   * da pagare non saldate. Impostazione a livello di autoscuola. */
  autoBookingBlockEnabled?: boolean;
  autoBookingBlockThreshold?: number;
  /** REG-840: soglia del blocco a tempo, in minuti. */
  autoBookingBlockThresholdMinutes?: number;
  examPriorityEnabled?: boolean;
  examPriorityDaysBeforeExam?: number;
  examPriorityBlockNonExam?: boolean;
  voiceFeatureEnabled?: boolean;
  voiceProvisioningStatus?: "not_started" | "provisioning" | "pending_approval" | "ready" | "error";
  voiceLineRef?: string | null;
  voiceDisplayNumber?: string | null;
  voicePendingOrderId?: string | null;
  voicePendingPhoneNumber?: string | null;
  voicePendingPhoneSid?: string | null;
  voiceAssistantEnabled?: boolean;
  voiceBookingEnabled?: boolean;
  voiceLanguage?: "it-IT";
  voiceLegalGreetingEnabled?: boolean;
  voiceOfficeHours?: {
    daysOfWeek: number[];
    startMinutes: number;
    endMinutes: number;
  } | null;
  voiceHandoffPhone?: string | null;
  voiceHandoffDuringCallEnabled?: boolean;
  voiceHandoffDuringCallInstructions?: string;
  voiceFallbackMode?: "transfer_or_callback";
  voiceRecordingEnabled?: boolean;
  voiceTranscriptionEnabled?: boolean;
  voiceRetentionDays?: 90;
  voiceInstructions?: string;
  voiceAllowedActions?: Array<"faq" | "lesson_info" | "booking">;
  voiceAssistantVoice?: string;
  voiceCustomGreeting?: string | null;
  studentNotesEnabled?: boolean;
  /**
   * @deprecated Use `quizSeats` + `phasesEnabled` instead. Kept temporarily for
   * read compatibility during the student-phase rollout; the field is removed
   * from the DB JSONB by the migration. Will be deleted from this type once
   * all consumers have been refactored.
   */
  quizEnabled?: boolean;
  /**
   * Phases of the student journey that this autoscuola offers. At least one
   * must be active. Default `['PRATICA']` (legacy behaviour). When `'TEORIA'`
   * is included, the company can grant quiz seats and students born under it
   * land in AWAITING (or TEORIA if auto-assign + seat available).
   */
  phasesEnabled?: Array<"TEORIA" | "PRATICA">;
  /**
   * Number of nominal quiz licenses the autoscuola has purchased. Counter of
   * consumed seats = `COUNT(CompanyMember WHERE quizSeatGrantedAt IS NOT NULL)`.
   * Once a seat is granted to a student it is burnt for life (non-reassignable),
   * so this counter only grows. Default 0.
   */
  quizSeats?: number;
  /**
   * If true, new students registering via the autoscuola code receive a quiz
   * seat (and TEORIA phase) automatically — provided seats are available.
   * If false, they land in AWAITING and the titolare assigns manually.
   * Toggle OFF→ON triggers FIFO promotion of existing AWAITING students.
   * Only relevant when `'TEORIA'` is in `phasesEnabled`. Default false.
   */
  autoAssignQuizOnSignup?: boolean;
  /**
   * REG-815 — fase di partenza di chi si registra dall'app: In attesa, Teoria
   * (licenza quiz se libera) o Foglio rosa. Sostituisce `autoAssignQuizOnSignup`,
   * che resta allineato (vero solo con TEORIA) e fa da ripiego se questo manca.
   * Conta solo con 'TEORIA' in `phasesEnabled`. Vedi lib/autoscuole/signup-start-phase.ts.
   */
  signupStartPhase?: "AWAITING" | "TEORIA" | "PRATICA";
  /**
   * Reglo Aula — lezioni di teoria in aula (slide + quiz live).
   * Quando true la company vede il modulo Aula. Default false.
   * Vedi docs/features/reglo-aula.md.
   */
  aulaEnabled?: boolean;
  /**
   * Reglo Road (REG-638) — guida in diretta: modalità Road sul telefono
   * dell'istruttore (GPS, percorso, segnalazioni) e mappa dal vivo in web.
   * Si accende SOLO dal backoffice. Nasce spento: vale solo `=== true`.
   * Vedi docs/features/reglo-road.md.
   */
  roadEnabled?: boolean;
  /**
   * Reglo Gestionale (REG-961) — fascicolo digitale, cassa e fatture,
   * Motorizzazione (plans/gestionale/002 e 003). Si accende SOLO dal
   * backoffice, nasce spento per tutte: vale solo `=== true`. Finché è spento
   * l'autoscuola non vede e non riceve niente di nuovo (nessuna route, nessun
   * file diverso). Pensato per poter funzionare anche da solo: non dipende da
   * Road, Aula, Segretaria o dal resto della suite.
   * Vedi docs/features/gestionale-module.md.
   */
  gestionaleEnabled?: boolean;
  /**
   * REG-872 — quando il modulo Gestionale è stato acceso la prima volta (ISO).
   * Chi è allievo da prima è «già iscritto». Vedi
   * `lib/autoscuole/fascicolo/existing-students.ts`.
   */
  gestionaleSince?: string;
  /**
   * REG-872 — gli allievi già iscritti all'accensione: `skip` = non si
   * bloccano né si disturbano, `dossier` = compilano tutti il fascicolo
   * (bloccati finché la segreteria non dà il via). Assente = non ancora
   * scelto, vale come `skip`. Si cambia solo dal backoffice.
   */
  gestionaleExistingStudents?: "skip" | "dossier";
  /**
   * Documenti del fascicolo (REG-846): quando chiedere il certificato medico e
   * i documenti aggiuntivi per patente. Letto da `documentSettings()` in
   * `lib/autoscuole/documents`; vale solo col modulo Gestionale acceso.
   */
  gestionaleDocuments?: unknown;
  /**
   * Modalità "solo Segretaria": la company ha attivato SOLO il modulo
   * segreteria vocale AI, non l'intera suite autoscuole. Quando true la web
   * app mostra unicamente l'area Segretaria + le sue impostazioni (niente
   * Agenda/Allievi/Rinnovi né gli altri pane di configurazione). Richiede
   * `voiceFeatureEnabled: true` per avere contenuto. Default false.
   * Vedi docs/features/secretary-only.md.
   */
  secretaryOnly?: boolean;
  /**
   * Tipo di account della company sul servizio AUTOSCUOLE. Assente = autoscuola
   * normale. "consorzio" = consorzio di autoscuole (mezzi pesanti condivisi):
   * la web app mostra Agenda | Autoscuole | Fatturazione e le impostazioni
   * consorzio (Prezzi). Mutuamente esclusivo con `secretaryOnly`.
   * Vedi docs/features/consorzio.md.
   */
  accountKind?: "consorzio";
  /**
   * Company che è un'**autoscuola consorziata**: id della company consorzio a
   * cui è collegata. Denormalizzazione di `ConsorzioSchool.linkedCompanyId`,
   * scritta SOLO dalle azioni di collegamento/scollegamento (backoffice), che
   * aggiornano le due cose nella stessa transazione.
   *
   * Esiste per il percorso di lettura: il gate di ogni pagina deve sapere "sei
   * una consorziata" senza una query cross-company a ogni render, e i limits
   * stanno già in cache Redis (segmento SETTINGS). Le action che attraversano
   * il confine fra i due tenant NON si fidano di questo campo: rileggono
   * `ConsorzioSchool`, che è l'autorità.
   *
   * Combinato con lo stato del servizio dà i tre stati della consorziata:
   * servizio ACTIVE = autoscuola piena + agenda consorzio; servizio DISABLED =
   * vista ridotta (richieste di guida al consorzio e poco altro). Una company
   * DISABLED **senza** questo campo resta il vicolo cieco di sempre.
   * Vedi docs/features/consorzio.md.
   */
  affiliateOf?: string;
  /**
   * Prezzi del consorzio verso le autoscuole consorziate (solo accountKind
   * "consorzio"). `hourlyByCategory` = tariffa oraria in € per categoria
   * (prezzo guida = durata/60 × tariffa). Cancellazioni tardive: oltre il
   * cutoff si applica la penale in % del prezzo della guida.
   */
  consorzioPricing?: {
    hourlyByCategory?: Partial<Record<string, number>>;
    /** Default 48 */
    lateCancellationCutoffHours?: number;
    /** Default 100 */
    lateCancellationPenaltyPct?: number;
    /** Preavviso minimo (ore) di una richiesta guida autoscuola → consorzio. Default 8 */
    guideRequestMinLeadHours?: number;
  };
};

export type CompanyServiceInfo = {
  key: ServiceKey;
  status: ServiceStatus;
  limits: ServiceLimits | null;
};

export const SERVICE_LABELS: Record<ServiceKey, string> = {
  AUTOSCUOLE: "Reglo Autoscuole",
};

export const DEFAULT_SERVICE_LIMITS: Record<ServiceKey, ServiceLimits> = {
  AUTOSCUOLE: {},
};

export const normalizeCompanyServices = (
  services: CompanyService[] | null | undefined,
): CompanyServiceInfo[] => {
  if (!services?.length) return [];
  return services.map((service) => ({
    key: service.serviceKey as ServiceKey,
    status: service.status === "ACTIVE" ? "active" : "disabled",
    limits: (service.limits ?? null) as ServiceLimits | null,
  }));
};

export const isServiceActive = (
  services: CompanyServiceInfo[] | null | undefined,
  key: ServiceKey,
  fallbackActive = true,
) => {
  if (!services || services.length === 0) return fallbackActive;
  const match = services.find((service) => service.key === key);
  if (!match) return fallbackActive;
  return match.status === "active";
};

export const getServiceLimits = (
  services: CompanyServiceInfo[] | null | undefined,
  key: ServiceKey,
) => {
  const match = services?.find((service) => service.key === key);
  if (!match?.limits) return DEFAULT_SERVICE_LIMITS[key];
  return { ...DEFAULT_SERVICE_LIMITS[key], ...match.limits };
};

/**
 * true se la company è in modalità "solo Segretaria" (ha attivato solo il
 * modulo segreteria vocale AI). Guida il gating della web app: nav, landing e
 * pane impostazioni mostrano solo l'area Segretaria.
 */
export const isSecretaryOnly = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean => getServiceLimits(services, "AUTOSCUOLE").secretaryOnly === true;

/**
 * true se la company è un CONSORZIO di autoscuole (limits.accountKind =
 * "consorzio"). Guida il gating della web app: nav a 3 tab (Agenda |
 * Autoscuole | Fatturazione), impostazioni con il sub-tab Prezzi, niente
 * aree solo-autoscuola. Vedi docs/features/consorzio.md.
 */
export const isConsortium = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean => getServiceLimits(services, "AUTOSCUOLE").accountKind === "consorzio";

/**
 * true se la company ha acceso Reglo Road (REG-638) dal backoffice. Vale solo
 * `=== true` e mai per consorzio / «solo Segretaria» / consorziata senza Reglo:
 * lì l'agenda delle guide in auto non c'è.
 */
/**
 * Modulo Teoria acceso (fase TEORIA fra quelle dell'autoscuola). Lo usa la
 * sala quiz (REG-975): impostazioni e pagina esistono solo con la Teoria.
 */
export const isTheoryEnabled = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean => {
  const phases = getServiceLimits(services, "AUTOSCUOLE").phasesEnabled;
  return (
    Array.isArray(phases) &&
    phases.includes("TEORIA") &&
    !isSecretaryOnly(services) &&
    !isAffiliateWithoutReglo(services)
  );
};

export const isRoadEnabled = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean =>
  getServiceLimits(services, "AUTOSCUOLE").roadEnabled === true &&
  !isSecretaryOnly(services) &&
  !isConsortium(services) &&
  !isAffiliateWithoutReglo(services);

/**
 * true se la company ha acceso Reglo Aula dal backoffice (`aulaEnabled`). Come
 * Road: mai in solo-Segretaria, nei consorzi o negli affiliati senza Reglo. Il
 * ruolo (titolare/istruttore) lo guarda chi chiama: vedi `lib/aula/access.ts`.
 */
export const isAulaEnabled = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean =>
  getServiceLimits(services, "AUTOSCUOLE").aulaEnabled === true &&
  !isSecretaryOnly(services) &&
  !isConsortium(services) &&
  !isAffiliateWithoutReglo(services);

/**
 * true se la company ha acceso il modulo Reglo Gestionale (REG-961) dal
 * backoffice. Vale solo `=== true`; mai per un consorzio, che non è
 * un'autoscuola. Non guarda lo stato del servizio né gli altri moduli: il
 * gestionale deve poter vivere da solo.
 */
export const isGestionaleEnabled = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean =>
  getServiceLimits(services, "AUTOSCUOLE").gestionaleEnabled === true &&
  !isConsortium(services);

/**
 * Id della company CONSORZIO a cui questa autoscuola è collegata, oppure null.
 * Null-safe su stringhe vuote: un `affiliateOf: ""` scritto per sbaglio non
 * deve far credere che la company sia una consorziata.
 */
export const affiliateConsorzioId = (
  services: CompanyServiceInfo[] | null | undefined,
): string | null => {
  const value = getServiceLimits(services, "AUTOSCUOLE").affiliateOf;
  return typeof value === "string" && value.trim().length > 0 ? value : null;
};

/** true se la company è un'autoscuola collegata a un consorzio (servizio attivo o no). */
export const isConsorzioAffiliate = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean => affiliateConsorzioId(services) !== null;

/**
 * true per la **vista ridotta**: consorziata che non ha (ancora) comprato
 * Reglo. È l'unico caso in cui un servizio DISABLED non mostra il cartello
 * bloccante ma una app funzionante in piccolo.
 */
export const isAffiliateWithoutReglo = (
  services: CompanyServiceInfo[] | null | undefined,
): boolean =>
  isConsorzioAffiliate(services) && !isServiceActive(services, "AUTOSCUOLE", true);
