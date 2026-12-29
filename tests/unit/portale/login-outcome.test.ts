import { classifyPortaleAuthText } from "@/lib/portale/login-outcome";

describe("esito di login e PIN del Portale", () => {
  it.each([
    ["Utente o password errati", "credentials-rejected"],
    ["Credenziali non valide. Riprovare.", "credentials-rejected"],
    ["Autenticazione fallita", "credentials-rejected"],
    ["Utenza bloccata per troppi tentativi errati", "account-locked"],
    ["L'utente è disabilitato, contattare l'assistenza", "account-locked"],
    ["La password è scaduta: è necessario cambiare la password", "password-expired"],
    ["Password scaduta", "password-expired"],
  ])("login: «%s» → %s", (text, out) => {
    expect(classifyPortaleAuthText(text, "login")).toBe(out);
  });

  it.each([
    ["PIN errato", "pin-rejected"],
    ["Il PIN inserito non è valido", "pin-rejected"],
    ["PIN non valido", "pin-rejected"],
    ["PIN bloccato: raggiunto il numero massimo di tentativi", "pin-locked"],
    ["Utenza bloccata", "account-locked"],
  ])("pin: «%s» → %s", (text, out) => {
    expect(classifyPortaleAuthText(text, "pin")).toBe(out);
  });

  it("le pagine normali non sono errori", () => {
    const home = "Benvenuto Profilo Accesso ai servizi Modulistica Gestione PIN e Utenze Modifica dati/password Patenti Foglio rosa e prove d'esame";
    expect(classifyPortaleAuthText(home, "login")).toBeNull();
    expect(classifyPortaleAuthText("Richiesta patenti Ricerca richieste Inserimento richiesta", "pin")).toBeNull();
    expect(classifyPortaleAuthText("Inserire Pin per accedere al sistema", "pin")).toBeNull();
  });
});
