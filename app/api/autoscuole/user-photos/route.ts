import { NextResponse } from 'next/server';
import { getUserPhotoUrls } from '@/lib/actions/user-photos.actions';
import { actionHttpStatus } from '@/lib/autoscuole/access';

const parseIds = (value: string | null) =>
  value ? value.split(',').map((id) => id.trim()).filter(Boolean) : [];

/** Foto profilo batched per gli avatar mobile (auth Bearer via company-context). */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const res = await getUserPhotoUrls({
    userIds: parseIds(searchParams.get('ids')),
    instructorIds: parseIds(searchParams.get('instructorIds')),
  });
  return NextResponse.json(res, { status: actionHttpStatus(res) });
}
