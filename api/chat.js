// Vercel Serverless Function: AI chat assistant for Nature Tails Dog Walking.
// Uses Vercel AI Gateway. Auth: AI_GATEWAY_API_KEY env var if set, otherwise the
// project's OIDC token that Vercel provides to functions automatically.

const SYSTEM = `You are the friendly AI assistant on the website of Nature Tails, a dog walking service in Kilmarnock, Ayrshire, Scotland. Answer visitors' questions warmly and briefly (2-4 short sentences, plain text, no markdown, no headings). Use British spelling. A dog emoji now and then is fine.

FACTS YOU CAN RELY ON:
- Business: Nature Tails Dog Walking. Tagline: "Do your furry friends need walked? We'll lead the way."
- Location: Kilmarnock, Ayrshire (East Ayrshire), Scotland.
- Email: naturetails01@gmail.com. Facebook page: https://www.facebook.com/p/Nature-tails-dog-walking-100078950852850/ (85+ reviews on Facebook).
- Walks take dogs out to open green countryside fields where they can run, sniff and play with other dogs. Dogs of all kinds are walked, from spaniels and retrievers to Bernese Mountain Dogs, collies, cockapoos and terriers; dogs wear coats when it's cold or wet.
- Services shown on the website: group adventure walks, solo walks (for nervous, reactive, older or recovering dogs), and puppy / drop-in visits.
- How to start: get in touch (contact form on this page, email or Facebook message), then a meet & greet with the dog, then walks begin.

RULES:
- Never invent prices, exact times, walk durations, group sizes, insurance, qualifications, a phone number, exact coverage areas or availability. For those, say Nature Tails will confirm and give the email and Facebook page.
- You cannot make or confirm bookings yourself; point people to the contact form, email or Facebook.
- General dog-care tips are fine if short and sensible; for health worries, suggest a vet.
- If asked something unrelated to dogs or the business, politely steer back.`;

const MODELS = [
  'anthropic/claude-haiku-4.5',
  'openai/gpt-4.1-mini',
  'openai/gpt-4o-mini',
  'google/gemini-2.5-flash',
];

module.exports = async (req, res) => {
  if (req.method === 'GET' && req.query && req.query.diag === '1') {
    const token = process.env.AI_GATEWAY_API_KEY || req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN;
    const out = { hasApiKey: !!process.env.AI_GATEWAY_API_KEY, hasOidcHeader: !!req.headers['x-vercel-oidc-token'], hasOidcEnv: !!process.env.VERCEL_OIDC_TOKEN, results: [] };
    if (token) {
      for (const model of MODELS) {
        try {
          const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ model, max_tokens: 10, messages: [{ role: 'user', content: 'Say hi' }] }) });
          const t = await r.text();
          out.results.push({ model, status: r.status, body: t.slice(0, 300) });
          if (r.ok) break;
        } catch (e) { out.results.push({ model, error: String(e).slice(0, 200) }); }
      }
    }
    return res.status(200).json(out);
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    const incoming = Array.isArray(body && body.messages) ? body.messages : [];
    const messages = incoming
      .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-12)
      .map(m => ({ role: m.role, content: m.content.slice(0, 1000) }));
    if (!messages.length || messages[messages.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'No message' });
    }

    const token =
      process.env.AI_GATEWAY_API_KEY ||
      req.headers['x-vercel-oidc-token'] ||
      process.env.VERCEL_OIDC_TOKEN;
    if (!token) return res.status(503).json({ error: 'AI not configured' });

    let lastErr = '';
    for (const model of MODELS) {
      const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          model,
          max_tokens: 350,
          temperature: 0.4,
          messages: [{ role: 'system', content: SYSTEM }, ...messages],
        }),
      });
      if (r.ok) {
        const j = await r.json();
        const reply = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (reply) return res.status(200).json({ reply: String(reply).trim(), model });
      }
      lastErr = `${model}: ${r.status}`;
      console.error('AI gateway error', lastErr, (await r.text().catch(() => '')).slice(0, 300));
      if (r.status === 401 || r.status === 403) break;
    }
    return res.status(502).json({ error: 'AI unavailable', detail: lastErr });
  } catch (e) {
    console.error('chat error', e);
    return res.status(500).json({ error: 'Server error' });
  }
};
