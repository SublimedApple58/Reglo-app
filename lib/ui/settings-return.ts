/**
 * «Fatto» delle Impostazioni torna alla pagina da cui sono state aperte, come
 * su Airbnb (Tiziano, 20/12/2026). Il guscio dell'app ricorda l'ultimo indirizzo
 * fuori dalle Impostazioni; la memoria è solo del modulo: dopo un caricamento
 * completo (link diretto, refresh) è vuota e «Fatto» porta all'Agenda.
 */
let lastAppUrl: string | null = null;

export function isSettingsUrl(pathname: string, search: string) {
  return /\/user\/autoscuole\/?$/.test(pathname) && new URLSearchParams(search).get("tab") === "settings";
}

export function rememberAppUrl(pathname: string, search: string) {
  if (isSettingsUrl(pathname, search)) return;
  lastAppUrl = `${pathname}${search}`;
}

export function settingsReturnUrl(): string | null {
  return lastAppUrl;
}
