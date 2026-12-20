import { redirect } from 'next/navigation';

export default async function IssuesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams({ type: 'issue' });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) qs.set(k, v);
  }
  redirect(`/transactions?${qs.toString()}`);
}
