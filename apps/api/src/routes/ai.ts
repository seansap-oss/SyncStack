import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DbClient } from '../db/client.js';
import { projectSchemaName, quoteIdent } from '../utils/identifiers.js';

export type AiProvider = 'anthropic' | 'openai' | 'gemini';

interface AiSettingsRow {
  brand_name: string;
  tagline: string;
  support_email: string;
  ai_provider: AiProvider;
  ai_model: string;
  ai_api_key: string;
}

const assistSchema = z.object({
  prompt: z.string().min(3).max(4000),
  projectId: z.string().uuid().optional(),
  executeSql: z.boolean().optional().default(false),
  provider: z.enum(['anthropic', 'openai', 'gemini']).optional(),
  model: z.string().optional(),
  apiKey: z.string().optional(),
});

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
});

async function callLlmProvider(opts: {
  provider: AiProvider;
  model: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const { provider, model, apiKey, systemPrompt, userPrompt } = opts;

  if (provider === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: model || 'claude-3-5-sonnet-latest',
        max_tokens: 1500,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic error (${res.status}): ${await res.text()}`);
    const json = (await res.json()) as { content?: Array<{ text?: string }> };
    return json.content?.[0]?.text ?? '';
  }

  if (provider === 'openai') {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model || 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI error (${res.status}): ${await res.text()}`);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return json.choices?.[0]?.message?.content ?? '';
  }

  // Google Gemini
  const geminiModel = model || 'gemini-2.0-flash';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      geminiModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini error (${res.status}): ${await res.text()}`);
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

function extractSqlBlock(text: string): string {
  const match = text.match(/```sql\s*([\s\S]*?)```/i);
  return (match ? match[1] : text).trim();
}

export function registerAiRoutes(
  app: FastifyInstance,
  db: DbClient,
  requireAdminSecret: (req: any, rep: any) => Promise<unknown>
) {
  app.post('/v1/ai/assist', { preHandler: requireAdminSecret }, async (request, reply) => {
    const parsed = assistSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Validation failed', details: parsed.error.flatten() });
    }

    const sRes = await db.query<AiSettingsRow>(
      `SELECT brand_name, tagline, support_email, ai_provider, ai_model, ai_api_key FROM _msb_site_settings WHERE id = 1`
    );
    const settings = sRes.rows[0];
    const provider = parsed.data.provider ?? settings?.ai_provider ?? 'gemini';
    const model = parsed.data.model ?? settings?.ai_model ?? 'gemini-2.0-flash';
    const apiKey = parsed.data.apiKey ?? settings?.ai_api_key ?? '';

    if (!apiKey) {
      return reply.code(400).send({
        error:
          'No AI API key configured. Add your Anthropic, OpenAI, or Gemini API key in Studio Settings first.',
      });
    }

    const systemPrompt =
      'You are a PostgreSQL & Backend Architect for My Super Base. Return clean, valid PostgreSQL DDL/SQL inside a ```sql ... ``` code block followed by a brief explanation. Use UUID primary keys (DEFAULT gen_random_uuid()) and TIMESTAMPTZ columns.';

    const replyText = await callLlmProvider({
      provider,
      model,
      apiKey,
      systemPrompt,
      userPrompt: parsed.data.prompt,
    });

    const sql = extractSqlBlock(replyText);
    let executed = false;
    let executionResult: unknown = null;

    if (parsed.data.executeSql && parsed.data.projectId && sql) {
      const schemaIdent = quoteIdent(projectSchemaName(parsed.data.projectId), 'schema');
      await db.exec(`SET search_path TO ${schemaIdent}, public`);
      try {
        await db.exec(sql);
        executed = true;
        executionResult = { ok: true };
      } finally {
        await db.exec(`SET search_path TO public`).catch(() => {});
      }
    }

    return reply.send({
      provider,
      model,
      reply: replyText,
      sql,
      executed,
      executionResult,
    });
  });

  // Public Storefront AI Message Reply
  app.post('/v1/ai/chat', async (request, reply) => {
    const parsed = chatSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Message is required' });
    }

    const sRes = await db.query<AiSettingsRow>(
      `SELECT brand_name, tagline, support_email, ai_provider, ai_model, ai_api_key FROM _msb_site_settings WHERE id = 1`
    );
    const settings = sRes.rows[0];
    const prodRes = await db.query<{
      name: string;
      category: string;
      price: number;
      price_aud: number;
      description: string;
    }>(`SELECT name, category, price, price_aud, description FROM _msb_products WHERE is_active = TRUE`);

    const catalogText = prodRes.rows
      .map((p) => `- ${p.name} (${p.category}): A$${p.price_aud} / ₹${p.price} — ${p.description}`)
      .join('\n');

    if (!settings?.ai_api_key) {
      return reply.send({
        mode: 'catalog-fallback',
        reply: `Welcome to ${settings?.brand_name ?? 'NexaCloud IT'}! We offer:\n${catalogText}\nFor custom quotes, contact ${settings?.support_email ?? 'support@nexacloud.local'}.`,
      });
    }

    const replyText = await callLlmProvider({
      provider: settings.ai_provider,
      model: settings.ai_model,
      apiKey: settings.ai_api_key,
      systemPrompt: `You are a helpful sales & technical assistant for ${settings.brand_name} (${settings.tagline}). Answer concisely using this live catalog:\n${catalogText}\nSupport email: ${settings.support_email}.`,
      userPrompt: parsed.data.message,
    });

    return reply.send({ mode: settings.ai_provider, reply: replyText });
  });

  // AI Email Auto-Reply (drafts & optionally sends via Resend)
  app.post('/v1/ai/reply-email', { preHandler: requireAdminSecret }, async (request, reply) => {
    const { toEmail, subject = 'Re: Your Inquiry', incomingMessage = '', send = false } =
      (request.body ?? {}) as {
        toEmail?: string;
        subject?: string;
        incomingMessage?: string;
        send?: boolean;
      };
    if (!incomingMessage.trim()) {
      return reply.code(400).send({ error: 'incomingMessage is required' });
    }

    const sRes = await db.query<AiSettingsRow>(
      `SELECT brand_name, tagline, support_email, ai_provider, ai_model, ai_api_key FROM _msb_site_settings WHERE id = 1`
    );
    const settings = sRes.rows[0];
    let draft = `Hello,\n\nThank you for contacting ${settings?.brand_name ?? 'NexaCloud IT'}. We have received your message and our team will assist you shortly.\n\nBest regards,\n${settings?.brand_name ?? 'NexaCloud IT'} Support`;

    if (settings?.ai_api_key) {
      draft = await callLlmProvider({
        provider: settings.ai_provider,
        model: settings.ai_model,
        apiKey: settings.ai_api_key,
        systemPrompt: `Write a polite, concise customer support email reply on behalf of ${settings.brand_name} (${settings.support_email}).`,
        userPrompt: `Subject: ${subject}\nCustomer message: ${incomingMessage}`,
      });
    }

    let emailSent = false;
    if (send && toEmail && process.env.RESEND_API_KEY) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'onboarding@resend.dev',
          to: toEmail,
          subject,
          text: draft,
        }),
      });
      emailSent = r.ok;
    }

    return reply.send({ draft, emailSent });
  });
}
