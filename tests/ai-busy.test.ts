// When AWS is busy (429) the call is retried, then a backup provider answers. Visitors who come through the website are counted one by one.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { runTask } from '../src/lib/demo-ai';
import { POST } from '../src/app/api/demo-ai/route';

const KEYS = ['AI_MOCK', 'AWS_BEARER_TOKEN_BEDROCK', 'BEDROCK_AWS_SESSION_TOKEN', 'BEDROCK_REGION', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL'];
const answer = (summary: string) => JSON.stringify({ summary, questions: ['a', 'b', 'c'], subject: 'Hello', email: 'Thanks for writing.' });
const input = { company: 'Harbor', country: 'UAE', size: 5, need: 'Faster replies' };
function fake(t: TestContext, { busy, backup }: { busy: number; backup: boolean }) {
  const keep = { ...process.env }, realFetch = globalThis.fetch, realWarn = console.warn, seen = { bedrock: 0, backup: 0, maxTokens: 0 };
  t.after(() => {
    for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k];
    Object.assign(process.env, keep); globalThis.fetch = realFetch; console.warn = realWarn;
  });
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, { BEDROCK_AWS_ACCESS_KEY_ID: 'test-only', BEDROCK_AWS_SECRET_ACCESS_KEY: 'test-only', BEDROCK_MODEL_ID: 'global.anthropic.claude-sonnet-4-6', ...(backup ? { OPENROUTER_API_KEY: 'test-only' } : {}) });
  console.warn = () => {};
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url instanceof Request ? url.url : url).includes('openrouter.ai')) { seen.backup++; return Response.json({ choices: [{ message: { content: answer('backup') } }] }); }
    seen.bedrock++; seen.maxTokens = JSON.parse(String(init?.body)).max_tokens;
    return seen.bedrock <= busy ? Response.json({ message: 'Too many tokens' }, { status: 429 })
      : Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', content: [{ type: 'text', text: answer('claude') }], usage: { input_tokens: 1, output_tokens: 1 } });
  }) as typeof fetch;
  return seen;
}

test('a short busy spell is retried and Claude still answers', async t => {
  const seen = fake(t, { busy: 1, backup: true }); const out = await runTask('lead', input);
  assert.equal(out.ok && out.provider, 'Claude'); assert.equal(seen.bedrock, 2); assert.equal(seen.backup, 0); assert.equal(seen.maxTokens, 2000);
});
test('when AWS stays busy the backup answers', async t => {
  const seen = fake(t, { busy: 99, backup: true }); const out = await runTask('lead', input);
  assert.equal(out.ok && out.provider, 'OpenRouter'); assert.equal(seen.bedrock, 2); assert.equal(seen.backup, 1);
});
test('with no backup it tries three times, then says why', async t => {
  const seen = fake(t, { busy: 99, backup: false }); const out = await runTask('lead', input);
  assert.ok(!out.ok && 'why' in out && out.why?.[0] === 'claude:429_throttled'); assert.equal(seen.bedrock, 3);
});
test('website visitors have their own limit, and one address is still capped', async t => {
  fake(t, { busy: 0, backup: false });
  const call = async (code: string, ip = '203.0.113.9') => (await POST(new Request('https://demo.example/api/demo-ai', { method: 'POST', headers: { 'x-forwarded-for': ip, 'x-pixel-visitor': code }, body: '{"task":"none"}' }))).status;
  const code = (n: number) => n.toString(16).padStart(32, '0');
  for (let i = 0; i < 12; i++) assert.equal(await call(code(1)), 400);
  assert.equal(await call(code(1)), 429); assert.equal(await call(code(2)), 400);
  let passed = 13; for (let n = 3; n < 100; n++) if (await call(code(n)) === 400) passed++;
  assert.equal(passed, 60);
  for (let i = 0; i < 12; i++) assert.equal(await call('not-a-code', '203.0.113.10'), 400);
  assert.equal(await call('another', '203.0.113.10'), 429);
});
