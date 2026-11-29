import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { parseMetaWebhook, verifyMetaSignature } from './webhook';
import { MetaCloudProvider, MetaSendError, metaProviderFromEnv } from './meta';

// Payload no formato documentado pela Meta (dados fictícios)
const payload = {
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'WABA',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { display_phone_number: '5500000000000', phone_number_id: 'PNID-TESTE' },
            contacts: [{ profile: { name: 'Marina' }, wa_id: '5547999992210' }],
            messages: [
              {
                from: '5547999992210',
                id: 'wamid.A',
                timestamp: '1795996800',
                type: 'text',
                text: { body: 'Carregador offline' },
              },
              {
                from: '5547999992210',
                id: 'wamid.B',
                timestamp: '1795996801',
                type: 'image',
                image: { id: 'MEDIA1', caption: 'etiqueta' },
              },
              {
                from: '5547999992210',
                id: 'wamid.C',
                timestamp: '1795996802',
                type: 'sticker',
                sticker: { id: 'S' },
              },
            ],
            statuses: [
              {
                id: 'wamid.OUT1',
                status: 'failed',
                errors: [{ title: 'Re-engagement', message: 'Fora da janela de 24 horas' }],
              },
            ],
          },
        },
      ],
    },
  ],
};

describe('webhook da Meta', () => {
  it('aceita assinatura correta e rejeita adulterada', async () => {
    const body = JSON.stringify(payload);
    const sig = 'sha256=' + createHmac('sha256', 'segredo-de-teste').update(body).digest('hex');
    expect(await verifyMetaSignature(body, sig, 'segredo-de-teste')).toBe(true);
    expect(await verifyMetaSignature(body + ' ', sig, 'segredo-de-teste')).toBe(false);
    expect(await verifyMetaSignature(body, null, 'segredo-de-teste')).toBe(false);
    expect(await verifyMetaSignature(body, sig, '')).toBe(false);
  });

  it('normaliza mensagens e status', () => {
    const ev = parseMetaWebhook(payload);
    expect(ev).toHaveLength(4);
    expect(ev[0]).toMatchObject({
      kind: 'message',
      externalId: 'wamid.A',
      from: '+5547999992210',
      profileName: 'Marina',
      type: 'text',
      text: 'Carregador offline',
      phoneNumberId: 'PNID-TESTE',
    });
    expect(ev[1]).toMatchObject({ type: 'image', mediaId: 'MEDIA1', text: 'etiqueta' });
    expect(ev[2]).toMatchObject({ type: 'unsupported' });
    expect(ev[3]).toMatchObject({
      kind: 'status',
      messageId: 'wamid.OUT1',
      status: 'failed',
      error: 'Fora da janela de 24 horas',
    });
  });

  it('payload estranho não quebra', () => {
    expect(parseMetaWebhook(null)).toEqual([]);
    expect(parseMetaWebhook({ entry: [{}] })).toEqual([]);
  });
});

describe('envio pela Meta', () => {
  it('sem credenciais não cria o adaptador', () => {
    expect(metaProviderFromEnv({})).toBeNull();
  });
  it('envia texto e devolve o id', async () => {
    let sent: unknown;
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.NOVO' }] }));
    }) as unknown as typeof fetch;
    const p = new MetaCloudProvider(
      { accessToken: 't', phoneNumberId: 'P', graphVersion: 'v99.0' },
      fakeFetch,
    );
    expect(await p.sendText('+5547999992210', 'oi')).toEqual({ providerMessageId: 'wamid.NOVO' });
    expect(sent).toMatchObject({ to: '5547999992210', type: 'text', text: { body: 'oi' } });
  });
  it('distingue erro repetível de definitivo', async () => {
    const f = (status: number) =>
      (async () =>
        new Response(JSON.stringify({ error: { message: 'x' } }), {
          status,
        })) as unknown as typeof fetch;
    await expect(
      new MetaCloudProvider(
        { accessToken: 't', phoneNumberId: 'P', graphVersion: 'v' },
        f(429),
      ).sendText('+1', 'a'),
    ).rejects.toMatchObject({ retryable: true });
    await expect(
      new MetaCloudProvider(
        { accessToken: 't', phoneNumberId: 'P', graphVersion: 'v' },
        f(400),
      ).sendText('+1', 'a'),
    ).rejects.toBeInstanceOf(MetaSendError);
  });
});

describe('download de mídia da Meta', async () => {
  const { downloadMetaMedia } = await import('./meta');
  const cfg = { accessToken: 'tok', graphVersion: 'v99.0' };
  it('busca a URL temporária e baixa com o token', async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      if (url.includes('graph.facebook.com'))
        return new Response(
          JSON.stringify({
            url: 'https://lookaside.fbsbx.whatsapp.net/x',
            mime_type: 'image/jpeg; q=1',
            file_size: 3,
          }),
        );
      return new Response(new Uint8Array([1, 2, 3]));
    }) as unknown as typeof fetch;
    const r = await downloadMetaMedia(cfg, '1234567', fake);
    expect(r.mimeType).toBe('image/jpeg');
    expect(r.bytes.byteLength).toBe(3);
    expect(calls).toHaveLength(2);
  });
  it('recusa URL fora dos domínios da Meta (não vaza o token)', async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({ url: 'https://evil.example.com/x', mime_type: 'image/jpeg' }),
      )) as unknown as typeof fetch;
    await expect(downloadMetaMedia(cfg, '1234567', fake)).rejects.toThrow(/inesperada/);
  });
});
