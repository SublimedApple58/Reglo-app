/**
 * Piano 010 fase B2 — universal link (iOS) e App Links (Android) dell'app Reglo,
 * SOLO per i link del quiz in aula: il QR della console punta a
 * `https://app.reglo.it/aula-live/CODICE` (`lib/aula/public-url.ts`). Tutto il
 * resto di app.reglo.it continua ad aprirsi nel browser.
 *
 * Identificativi da reglo-mobile/app.json; impronta della CHIAVE DI FIRMA di
 * Google Play (Play Console → Integrità app), non quella di caricamento: un APK
 * firmato in locale con la chiave di caricamento non viene verificato.
 * Per aggiungere percorsi o app: si aggiunge qui, non si toglie.
 */
export const APPLE_TEAM_ID = "9Q22XT467J";
export const IOS_BUNDLE_ID = "com.tiziano.developer.reglo-mobile";
export const ANDROID_PACKAGE = "com.tiziano.developer.reglomobile";
export const ANDROID_SHA256_FINGERPRINTS = [
  "E1:39:26:E5:29:39:93:A7:E9:94:09:D8:9A:C1:72:28:09:28:9D:98:2D:A8:6C:F9:1F:D4:25:AB:28:83:F1:7C",
];

/** Pagina di sola sviluppo, mai un link per l'app. */
const EXCLUDED = ["/aula-live/cover-render", "/en/aula-live/cover-render", "/it/aula-live/cover-render"];
/** Il QR (senza lingua) e le stesse pagine dopo il rimando di lingua del web. */
const AULA_PATHS = ["/aula-live", "/aula-live/*", "/en/aula-live/*", "/it/aula-live/*"];

export function appleAppSiteAssociation() {
  const appID = `${APPLE_TEAM_ID}.${IOS_BUNDLE_ID}`;
  return {
    applinks: {
      // iOS 12 e prima: `appID` + `paths` (le esclusioni con NOT, prima).
      apps: [],
      details: [
        {
          appID,
          paths: [...EXCLUDED.map((p) => `NOT ${p}`), ...AULA_PATHS],
          // iOS 13+: `appIDs` + `components` (vincono su `paths`).
          appIDs: [appID],
          components: [
            ...EXCLUDED.map((p) => ({ "/": p, exclude: true, comment: "solo sviluppo" })),
            ...AULA_PATHS.map((p) => ({ "/": p, comment: "quiz in aula" })),
          ],
        },
      ],
    },
  };
}

export function androidAssetLinks() {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: ANDROID_SHA256_FINGERPRINTS,
      },
    },
  ];
}
