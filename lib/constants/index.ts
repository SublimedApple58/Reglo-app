export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'Reglo';
export const APP_DESCRIPTION =
  process.env.NEXT_PUBLIC_APP_DESCRIPTION ||
  "Reglo semplifica la gestione della tua autoscuola: agenda, allievi, guide, pagamenti e segretaria AI in un’unica piattaforma.";
export const SERVER_URL =
  process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000';

// Destinatario delle notifiche di assistenza e email della vecchia credenziale
// unica del backoffice. La password NON ha più un valore di riserva nel codice:
// vive solo in env (GLOBAL_ADMIN_PASSWORD) e serve solo finché esiste il vecchio
// accesso — vedi `lib/backoffice-auth.ts` (REG-413).
export const GLOBAL_ADMIN_EMAIL =
  process.env.GLOBAL_ADMIN_EMAIL || 'tiziano.difelice@reglo.it';

export const signInDefaultValues = {
  email: 'admin@example.com',
  password: '123456',
};

export const signUpDefaultValues = {
  companyName: '',
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export enum UserRole {
  ADMIN = 'admin',
  USER = 'user',
  NO_ROLE = '',
}
export const USER_ROLES = Object.values(UserRole);

export const COMPANY_MEMBER_ROLES = ['admin', 'member'] as const;
export const AUTOSCUOLA_ROLES = ['OWNER', 'INSTRUCTOR_OWNER', 'INSTRUCTOR', 'STUDENT'] as const;

export const DEFAULT_EMAIL_SENDER =
  process.env.DEFAULT_EMAIL_SENDER || 'no-reply@reglo.it';

const rawVerifiedSenders = process.env.VERIFIED_EMAIL_SENDERS ?? '';
const parsedVerifiedSenders = rawVerifiedSenders
  .split(',')
  .map((sender) => sender.trim())
  .filter(Boolean);
const allVerifiedSenders = parsedVerifiedSenders.length
  ? parsedVerifiedSenders
  : [DEFAULT_EMAIL_SENDER];
if (!allVerifiedSenders.includes(DEFAULT_EMAIL_SENDER)) {
  allVerifiedSenders.unshift(DEFAULT_EMAIL_SENDER);
}

export const VERIFIED_EMAIL_SENDERS = allVerifiedSenders;
export const SENDER_EMAIL = DEFAULT_EMAIL_SENDER;

export const EMAIL_FOOTER_LOGO = process.env.EMAIL_FOOTER_LOGO;
export const EMAIL_PROFILE_PICTURE = process.env.EMAIL_PROFILE_PICTURE;

export const publicRoutes = [
  '/sign-in',
  '/sign-up',
  // Recupero password (REG-485): per definizione ci arriva chi NON è loggato.
  '/reset-password',
  '/unauthorized',
  '/not-found',
  // Reglo Aula: pagina pubblica del quiz live (join studente da QR, no auth).
  // `[^/]+` = il joinCode della sessione.
  '/aula-live/[^/]+',
  // REG-978: «scrivete il codice» per chi non inquadra il QR.
  '/aula-live',
  // Sala quiz (REG-975): i PC dell'autoscuola, senza account. La protegge il
  // cookie della postazione (letto solo da /api/sala-quiz).
  '/sala-quiz',
];

export const PAGE_SIZE = 20;
