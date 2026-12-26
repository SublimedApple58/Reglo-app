/**
 * fix/foto-fascicolo-app (26/12/2026) — file del fascicolo GIÀ salvati in HEIC.
 *
 * Chrome non apre l'HEIC: nel fascicolo web la foto dà «L'immagine non si
 * apre» e la copia avatar 512 non si è mai creata (sharp non decodifica HEVC).
 * Per ogni utente con `image` o `signatureKey` in `.heic`/`.heif` lo script:
 *   - legge l'HEIC, lo converte in JPEG a piena risoluzione e lo salva accanto
 *     (stessa chiave, `.jpg`). L'HEIC resta su R2: MAI cancellato né toccato;
 *   - foto: `image` → JPEG; `photoUploadedKey` e `photoVerifiedKey` seguono il
 *     JPEG solo se erano quelli dell'HEIC (autore e conferma restano); copia
 *     avatar 512 rifatta dal JPEG e registrata su `imageAvatar`;
 *   - firma: `signatureKey` → JPEG; `signatureUploadedKey` lo segue se era l'HEIC;
 *   - documenti del fascicolo (`AutoscuolaDocument.frontKey`/`backKey`: identità,
 *     patente, tessera, permesso, ricevuta, documenti extra, anche del genitore):
 *     l'HEIC si riconosce dai BYTE (l'app lo carica anche come `.jpg`); la chiave
 *     passa al JPEG accanto (`<uuid>.jpg` o `<uuid>-view.jpg`).
 * Gli aggiornamenti valgono solo se la chiave è ancora l'HEIC (un caricamento
 * nel frattempo vince). Ogni modifica finisce in un file JSON per il ritorno.
 *
 * Uso (dal worktree):
 *   DOTENV_CONFIG_PATH=.env.prod NODE_OPTIONS=--require=dotenv/config \
 *     npx tsx scripts/heic-to-jpeg.ts --prod                 # PROVA: legge, converte in memoria, elenca; non scrive
 *   ... npx tsx scripts/heic-to-jpeg.ts --prod --apply       # scrive (solo con l'ok di Tiziano)
 *   ... npx tsx scripts/heic-to-jpeg.ts --prod --revert <file.json>   # rimette le chiavi di prima
 *   (opzionale) --user <id>  per un solo utente
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import sharp from "sharp";

import { AVATAR_CACHE_CONTROL, avatarVariantKey, buildAvatarJpeg } from "../lib/images/avatar-variant";
import { heicJpegKey, heicToJpeg, isHeic } from "../lib/images/heic";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const revertArg = args.indexOf("--revert");
const REVERT_FILE = revertArg >= 0 ? args[revertArg + 1] : null;
const userArg = args.indexOf("--user");
const ONLY_USER = userArg >= 0 ? args[userArg + 1] : null;

const prisma = new PrismaClient();
const HEIC = /\.(heic|heif)$/i;

type Change = {
  table?: "User" | "AutoscuolaDocument";
  userId: string;
  documentId?: string;
  field: "photo" | "signature" | "frontKey" | "backKey";
  heicKey: string;
  jpegKey: string;
  before: Record<string, string | null>;
  after: Record<string, string | null>;
};

function r2() {
  const bucket = process.env.R2_BUCKET_NAME ?? process.env.R2_BUCKET;
  const endpointRaw = process.env.R2_ENDPOINT;
  if (!bucket || !endpointRaw || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
    throw new Error("Variabili R2 mancanti (R2_BUCKET_NAME, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY)");
  }
  const trimmed = endpointRaw.replace(/\/+$/, "");
  const endpoint = trimmed.endsWith(`/${bucket}`) ? trimmed.slice(0, -(bucket.length + 1)) : trimmed;
  const client = new S3Client({
    region: process.env.R2_REGION ?? "auto",
    endpoint,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
    forcePathStyle: true,
  });
  return { client, bucket };
}

async function main() {
  if (/prod/i.test(process.env.DOTENV_CONFIG_PATH ?? "") && !args.includes("--prod")) {
    throw new Error("heic-to-jpeg: su prod serve anche --prod.");
  }
  const mode = REVERT_FILE ? `REVERT da ${REVERT_FILE}` : APPLY ? "APPLY (scrive)" : "PROVA (nessuna scrittura)";
  console.log(`heic-to-jpeg · ${process.env.APP_ENV ?? "(APP_ENV non impostato)"} · ${mode}`);
  if (REVERT_FILE) return revert(REVERT_FILE);

  const { client, bucket } = r2();
  const users = await prisma.user.findMany({
    where: {
      ...(ONLY_USER ? { id: ONLY_USER } : {}),
      // Tutte le foto e firme su R2 (non gli URL esterni): l'HEIC si riconosce dai byte.
      OR: [{ image: { startsWith: "users/" } }, { signatureKey: { startsWith: "users/" } }],
    },
    select: {
      id: true,
      name: true,
      image: true,
      imageAvatar: true,
      photoUploadedKey: true,
      photoVerifiedKey: true,
      signatureKey: true,
      signatureUploadedKey: true,
      companyMembers: { select: { company: { select: { name: true } } } },
    },
    orderBy: { updatedAt: "desc" },
  });
  console.log(`${users.length} utenti con foto o firma su R2 da controllare\n`);

  const changes: Change[] = [];
  let failed = 0;
  for (const u of users) {
    const school = u.companyMembers.map((m) => m.company.name).join(", ") || "—";
    for (const field of ["photo", "signature"] as const) {
      const heicKey = field === "photo" ? u.image : u.signatureKey;
      if (!heicKey || !heicKey.startsWith("users/")) continue;
      const jpegKey = heicJpegKey(heicKey);
      try {
        if (!HEIC.test(heicKey)) {
          const head = await client.send(new GetObjectCommand({ Bucket: bucket, Key: heicKey, Range: "bytes=0-63" }));
          const first = await head.Body?.transformToByteArray();
          if (!first || !isHeic(null, Buffer.from(first))) continue;
        }
        const obj = await client.send(new GetObjectCommand({ Bucket: bucket, Key: heicKey }));
        const bytes = await obj.Body?.transformToByteArray();
        if (!bytes) throw new Error("oggetto vuoto");
        const jpeg = await heicToJpeg(Buffer.from(bytes));
        const meta = await sharp(jpeg).metadata();
        const exists = await client
          .send(new HeadObjectCommand({ Bucket: bucket, Key: jpegKey }))
          .then(() => true)
          .catch(() => false);

        const change: Change =
          field === "photo"
            ? {
                userId: u.id,
                field,
                heicKey,
                jpegKey,
                before: {
                  image: u.image,
                  imageAvatar: u.imageAvatar,
                  photoUploadedKey: u.photoUploadedKey,
                  photoVerifiedKey: u.photoVerifiedKey,
                },
                after: {
                  image: jpegKey,
                  imageAvatar: avatarVariantKey(jpegKey),
                  photoUploadedKey: u.photoUploadedKey === heicKey ? jpegKey : u.photoUploadedKey,
                  photoVerifiedKey: u.photoVerifiedKey === heicKey ? jpegKey : u.photoVerifiedKey,
                },
              }
            : {
                userId: u.id,
                field,
                heicKey,
                jpegKey,
                before: { signatureKey: u.signatureKey, signatureUploadedKey: u.signatureUploadedKey },
                after: {
                  signatureKey: jpegKey,
                  signatureUploadedKey: u.signatureUploadedKey === heicKey ? jpegKey : u.signatureUploadedKey,
                },
              };

        console.log(`• ${u.id} · ${u.name} · ${school} · ${field === "photo" ? "foto" : "firma"}`);
        console.log(
          `    HEIC ${(bytes.length / 1024 / 1024).toFixed(1)} MB → JPEG ${meta.width}×${meta.height} ${(jpeg.length / 1024 / 1024).toFixed(1)} MB${exists ? " (JPEG già presente su R2, si riscrive uguale)" : ""}`,
        );
        for (const k of Object.keys(change.after)) {
          if (change.before[k] !== change.after[k]) console.log(`    ${k}: ${change.before[k] ?? "null"}\n      → ${change.after[k]}`);
        }

        if (APPLY) {
          await client.send(
            new PutObjectCommand({ Bucket: bucket, Key: jpegKey, Body: jpeg, ContentType: "image/jpeg" }),
          );
          if (field === "photo") {
            const avatar = await buildAvatarJpeg(jpeg);
            await client.send(
              new PutObjectCommand({
                Bucket: bucket,
                Key: avatarVariantKey(jpegKey),
                Body: avatar,
                ContentType: "image/jpeg",
                CacheControl: AVATAR_CACHE_CONTROL,
              }),
            );
            const res = await prisma.user.updateMany({ where: { id: u.id, image: heicKey }, data: change.after });
            if (!res.count) throw new Error("la foto è cambiata nel frattempo: saltato");
          } else {
            const res = await prisma.user.updateMany({ where: { id: u.id, signatureKey: heicKey }, data: change.after });
            if (!res.count) throw new Error("la firma è cambiata nel frattempo: saltato");
          }
          console.log("    ✓ scritto");
        }
        changes.push(change);
      } catch (error) {
        failed++;
        console.warn(`  ! ${u.id} ${field}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  failed += await documents(client, changes);

  console.log(`\n${changes.length} da convertire${failed ? `, ${failed} con errore` : ""}.`);
  if (APPLY && changes.length) {
    const dir = join(homedir(), "Developer", "reglo", "backups");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `heic-to-jpeg-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    writeFileSync(file, JSON.stringify(changes, null, 2));
    console.log(`Registro per il ritorno: ${file}`);
  } else if (!APPLY) {
    console.log("PROVA: niente scritto né su R2 né sul DB.");
  }
}

/** Rimette le chiavi di prima (gli HEIC non sono mai stati toccati; i JPEG restano su R2, innocui). */
async function revert(file: string) {
  const changes = JSON.parse(readFileSync(file, "utf8")) as Change[];
  for (const c of changes) {
    if (c.table === "AutoscuolaDocument" && c.documentId) {
      const field = c.field as "frontKey" | "backKey";
      const res = await prisma.autoscuolaDocument.updateMany({ where: { id: c.documentId, [field]: c.jpegKey }, data: c.before });
      console.log(`documento ${c.documentId} ${field}: ${res.count ? "ripristinato" : "saltato (chiave cambiata nel frattempo)"}`);
      continue;
    }
    const where = c.field === "photo" ? { id: c.userId, image: c.jpegKey } : { id: c.userId, signatureKey: c.jpegKey };
    const res = await prisma.user.updateMany({ where, data: c.before });
    console.log(`${c.userId} ${c.field}: ${res.count ? "ripristinato" : "saltato (chiave cambiata nel frattempo)"}`);
  }
}

/**
 * Documenti del fascicolo: ogni fronte e retro si guarda nei primi 64 byte
 * (Range), perché l'estensione non basta. Restituisce quanti errori.
 */
async function documents(client: S3Client, changes: Change[]): Promise<number> {
  const bucket = process.env.R2_DOCUMENTS_BUCKET || process.env.R2_BUCKET_NAME || process.env.R2_BUCKET!;
  const docs = await prisma.autoscuolaDocument.findMany({
    where: {
      ...(ONLY_USER ? { studentId: ONLY_USER } : {}),
      OR: [{ frontKey: { not: null } }, { backKey: { not: null } }],
    },
    select: { id: true, studentId: true, name: true, kind: true, holder: true, frontKey: true, backKey: true, company: { select: { name: true } } },
  });
  console.log(`\n${docs.length} documenti con immagini da controllare (bucket documenti)`);
  let failed = 0;
  for (const d of docs) {
    for (const field of ["frontKey", "backKey"] as const) {
      const heicKey = d[field];
      if (!heicKey || heicKey.endsWith("-view.jpg")) continue;
      try {
        const head = await client.send(new GetObjectCommand({ Bucket: bucket, Key: heicKey, Range: "bytes=0-63" }));
        const first = await head.Body?.transformToByteArray();
        if (!first || !isHeic(null, Buffer.from(first))) continue;
        const obj = await client.send(new GetObjectCommand({ Bucket: bucket, Key: heicKey }));
        const bytes = await obj.Body?.transformToByteArray();
        if (!bytes) throw new Error("oggetto vuoto");
        const jpeg = await heicToJpeg(Buffer.from(bytes));
        const meta = await sharp(jpeg).metadata();
        const jpegKey = heicJpegKey(heicKey);
        const change: Change = {
          table: "AutoscuolaDocument",
          userId: d.studentId,
          documentId: d.id,
          field,
          heicKey,
          jpegKey,
          before: { [field]: heicKey },
          after: { [field]: jpegKey },
        };
        console.log(`• documento ${d.id} · ${d.name} (${d.kind}, ${d.holder}) · allievo ${d.studentId} · ${d.company.name} · ${field === "frontKey" ? "fronte" : "retro"}`);
        console.log(`    HEIC ${(bytes.length / 1024 / 1024).toFixed(1)} MB → JPEG ${meta.width}×${meta.height} ${(jpeg.length / 1024 / 1024).toFixed(1)} MB`);
        console.log(`    ${field}: ${heicKey}\n      → ${jpegKey}`);
        if (APPLY) {
          await client.send(new PutObjectCommand({ Bucket: bucket, Key: jpegKey, Body: jpeg, ContentType: "image/jpeg" }));
          const res = await prisma.autoscuolaDocument.updateMany({ where: { id: d.id, [field]: heicKey }, data: { [field]: jpegKey } });
          if (!res.count) throw new Error("il documento è cambiato nel frattempo: saltato");
          console.log("    ✓ scritto");
        }
        changes.push(change);
      } catch (error) {
        failed++;
        console.warn(`  ! documento ${d.id} ${field}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  return failed;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
