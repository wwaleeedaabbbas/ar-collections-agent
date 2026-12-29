import { providers, runTask } from '@/lib/demo-ai';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const hits = new Map<string, number[]>();
// pixelaisolutions.com passes demo requests on from one address, with a daily code for each visitor. Count by that code,
// and also cap the address itself, because anyone can send the header.
function allow(headers: Headers) {
  const now = Date.now();
  const recent = (key: string) => (hits.get(key) ?? []).filter(t => now - t < 60_000);
  const ip = (headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim(), code = headers.get('x-pixel-visitor') ?? '';
  const limits: [string, number][] = /^[a-f0-9]{32}$/.test(code) ? [[`${ip} ${code}`, 12], [`via ${ip}`, 60]] : [[ip, 12]];
  if (limits.some(([key, max]) => recent(key).length >= max)) return false;
  if (hits.size > 2000) hits.clear();
  for (const [key] of limits) hits.set(key, [...recent(key), now]);
  return true;
}
const send = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function GET() {
  return send({ ok: true, providers: providers() });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  let sameOrigin = false;
  try { sameOrigin = !origin || new URL(origin).host === host; } catch { sameOrigin = false; }
  if (!sameOrigin) return send({ ok: false, reason: 'forbidden' }, 403);
  const p = providers();
  if (!p.bedrock && !p.openrouter && !p.gemini) return send({ ok: false, reason: 'no_key' }, 503);
  if (!allow(request.headers)) return send({ ok: false, reason: 'rate_limited' }, 429);
  const text = await request.text();
  if (text.length > 60_000) return send({ ok: false, reason: 'too_large' }, 413);
  let body: { task?: unknown; input?: unknown };
  try { body = JSON.parse(text); } catch { return send({ ok: false, reason: 'bad_request' }, 400); }
  const result = await runTask(String(body?.task ?? ''), (body?.input ?? {}) as Record<string, unknown>);
  return send(result, result.ok ? 200 : result.reason === 'unavailable' ? 502 : 400);
}
