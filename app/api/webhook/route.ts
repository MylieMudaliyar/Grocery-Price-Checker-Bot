import { NextRequest, NextResponse } from 'next/server';
import { after } from 'next/server';
import { handleBotMessage } from '@/lib/bot';

export const maxDuration = 120;

// ── GET — Meta webhook verification ──────────────────────────────────────────
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const mode      = p.get('hub.mode');
  const token     = p.get('hub.verify_token');
  const challenge = p.get('hub.challenge');

  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    console.log('WhatsApp webhook verified ✓');
    return new Response(challenge ?? '', { status: 200 });
  }
  return new Response('Forbidden', { status: 403 });
}

// ── POST — incoming messages ──────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = parseMessage(body);
  if (!parsed) return NextResponse.json({ status: 'ok' }); // status update, not a message

  console.log(`Incoming message from ${parsed.from}: "${parsed.text || parsed.replyId}"`);

  // after() keeps the serverless function alive after the 200 response
  // so the search (up to 60s) can complete without Meta timing out
  after(async () => {
    try {
      await handleBotMessage(parsed.from, parsed.text, parsed.replyId || undefined);
    } catch (err) {
      console.error('Bot error:', err instanceof Error ? err.message : err);
    }
  });

  return NextResponse.json({ status: 'ok' });
}

// ── Parser ────────────────────────────────────────────────────────────────────

function parseMessage(body: Record<string, unknown>) {
  const entry   = (body.entry  as unknown[])?.[0] as Record<string, unknown> | undefined;
  const change  = (entry?.changes as unknown[])?.[0] as Record<string, unknown> | undefined;
  const value   = change?.value as Record<string, unknown> | undefined;
  const messages = value?.messages as unknown[] | undefined;

  if (!messages?.length) return null;

  const message = messages[0] as Record<string, unknown>;
  const from    = message.from as string;
  const type    = message.type as string;

  let text    = '';
  let replyId = '';

  if (type === 'text') {
    text = ((message.text as Record<string, unknown>)?.body as string) ?? '';
  } else if (type === 'interactive') {
    const interactive = message.interactive as Record<string, unknown>;
    const iType = interactive.type as string;

    if (iType === 'button_reply') {
      const r = interactive.button_reply as Record<string, string>;
      replyId = r.id;
      text    = r.title;
    } else if (iType === 'list_reply') {
      const r = interactive.list_reply as Record<string, string>;
      replyId = r.id;
      text    = r.title;
    }
  }

  if (!text && !replyId) return null;
  return { from, text, replyId };
}
