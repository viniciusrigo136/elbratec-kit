// Webhook do WhatsApp Business Cloud API (INTEGRACOES.md §2).
// GET: handshake de verificação da Meta (hub.verify_token).
// POST: valida X-Hub-Signature-256 sobre o corpo BRUTO, grava em webhook_events (único por id externo)
//       ANTES de qualquer processamento e responde 200 rápido; o worker processa via fila `inbound`.
// Segredos (WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN) só existem nos secrets da função — nunca no código.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { verifyMetaSignature } from '../../../packages/messaging/src/webhook.ts';

const MAX_BODY = 1_000_000; // 1 MB: a Meta envia lotes pequenos

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function kindOf(payload: unknown): string {
  const value = (payload as { entry?: { changes?: { value?: Record<string, unknown> }[] }[] })
    ?.entry?.[0]?.changes?.[0]?.value;
  if (value?.messages) return 'message';
  if (value?.statuses) return 'status';
  return 'other';
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const expected = Deno.env.get('WHATSAPP_VERIFY_TOKEN');
    if (
      expected &&
      url.searchParams.get('hub.mode') === 'subscribe' &&
      url.searchParams.get('hub.verify_token') === expected
    )
      return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
    return new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const appSecret = Deno.env.get('WHATSAPP_APP_SECRET');
  if (!appSecret) return new Response('not configured', { status: 503 }); // integração não configurada: a Meta reenvia depois

  const raw = await req.text();
  if (raw.length > MAX_BODY) return new Response('payload too large', { status: 413 });
  const valid = await verifyMetaSignature(raw, req.headers.get('x-hub-signature-256'), appSecret);
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response('bad request', { status: 400 });
  }

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {
      auth: { persistSession: false },
    },
  );
  // Id externo = hash do corpo: reentregas idênticas da Meta não duplicam; cada mensagem ainda é deduplicada pelo wamid.
  const { error } = await admin.rpc('webhook_ingest', {
    p_provider: 'meta',
    p_external_id: `body:${await sha256Hex(raw)}`,
    p_kind: kindOf(payload),
    p_signature_valid: valid,
    p_payload: payload,
  });
  if (error) {
    console.error('webhook_ingest falhou', error.code); // sem conteúdo da mensagem nos logs
    return new Response('retry', { status: 500 });
  }
  // Assinatura inválida: fica registrado (auditoria) e não é processado.
  return new Response(valid ? 'ok' : 'invalid signature', { status: valid ? 200 : 401 });
});
