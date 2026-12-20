/**
 * Whether the monthly direct debit is switched on (the association's payment account is connected).
 * The sponsor form only offers the debit when it is, so nobody picks it and lands on a "we'll be in touch" page.
 * Without API_URL (demo mode) the debit is shown, as it will look once set up.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const api = process.env.API_URL;
  if (!api) return Response.json({ available: true });
  try {
    const res = await fetch(`${api}/padrinhos/debito`, { cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { available?: unknown };
    return Response.json({ available: res.ok && body.available === true });
  } catch {
    return Response.json({ available: false });
  }
}
