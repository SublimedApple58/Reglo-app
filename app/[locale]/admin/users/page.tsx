import { redirect } from 'next/navigation';

/** Utenti vive nel guscio dell'area autoscuole: i vecchi link arrivano lì, filtri compresi. */
export default async function AdminUsersRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) query.set(key, v);
  }
  const qs = query.toString();
  redirect(`/${locale}/user/autoscuole/utenti${qs ? `?${qs}` : ''}`);
}
