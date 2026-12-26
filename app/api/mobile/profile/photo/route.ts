import { NextResponse } from 'next/server';
import { prisma } from '@/db/prisma';
import { parseBearerToken, getMobileToken } from '@/lib/mobile-auth';
import { getSignedAssetUrl } from '@/lib/storage/r2';
import { storeViewableUpload } from '@/lib/storage/viewable-upload';
import { randomUUID } from 'crypto';
import { syncTodoAfterChange } from '@/lib/autoscuole/fascicolo/todo-notifications';
import { saveAvatarVariant } from '@/lib/storage/avatar';

export const runtime = 'nodejs';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heic',
};

export async function POST(request: Request) {
  try {
    const token = parseBearerToken(request.headers.get('authorization'));
    if (!token) {
      return NextResponse.json(
        { success: false, message: 'Token mancante.' },
        { status: 401 }
      );
    }

    const mobileToken = await getMobileToken(token);
    if (!mobileToken) {
      return NextResponse.json(
        { success: false, message: 'Token non valido.' },
        { status: 401 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: 'File mancante.' },
        { status: 400 }
      );
    }

    const extension = IMAGE_TYPES[file.type];
    if (!extension) {
      return NextResponse.json(
        { success: false, message: 'Formato immagine non supportato.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { success: false, message: 'Immagine troppo grande (max 15MB).' },
        { status: 400 }
      );
    }

    // L'originale viene salvato esattamente com'è stato caricato:
    // nessun resize/compressione in upload (richiesta esplicita).
    // Un HEIC resta su R2 com'è, ma la chiave usata è il JPEG accanto (Chrome
    // non apre l'HEIC): vedi lib/storage/viewable-upload.ts.
    const { key, buffer } = await storeViewableUpload({
      key: `users/${mobileToken.userId}/photo-${randomUUID()}.${extension}`,
      buffer: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
    });

    await prisma.user.update({
      where: { id: mobileToken.userId },
      // REG-965: l'ha caricata l'allievo (o chi usa l'app per sé).
      data: { image: key, photoUploadedKey: key, photoUploadedById: mobileToken.userId },
    });
    syncTodoAfterChange(mobileToken.companyId);
    // Copia avatar 512 px accanto all'originale (che resta intatto).
    await saveAvatarVariant({ userId: mobileToken.userId, imageKey: key, original: buffer });

    const url = await getSignedAssetUrl(key);

    return NextResponse.json({ success: true, data: { key, url } });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Upload non riuscito',
      },
      { status: 500 }
    );
  }
}
