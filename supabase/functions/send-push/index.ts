// Supabase Edge Function "send-push": sends a phone/computer alert when a message or friend request arrives.
// Secrets needed (Edge Functions > Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_WEBHOOK_SECRET.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const clip = (text: string, n = 120) => (text.length > n ? text.slice(0, n - 1) + '…' : text);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return json({ error: 'Not allowed' }, 401);

  let payload: any;
  try { payload = await req.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const row = payload?.record;
  const table = payload?.table;
  if (!row || !table) return json({ error: 'Missing data' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:admin@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

  const senderId: string = table === 'friendships' ? row.requester_id : row.sender_id;
  const { data: sender } = await db.from('profiles').select('display_name').eq('id', senderId).maybeSingle();
  const senderName = sender?.display_name || 'Someone';
  const what = row.body ? clip(String(row.body)) : (row.media_path ? '📷 Photo' : 'New message');

  let recipients: string[] = [];
  let message: { title: string; body: string; url: string; tag: string };
  if (table === 'messages') {
    recipients = [row.recipient_id];
    message = { title: senderName, body: what, url: `chats.html?chat=${senderId}`, tag: `chat-${senderId}` };
  } else if (table === 'group_messages') {
    const { data: members } = await db.from('group_members').select('user_id').eq('group_id', row.group_id);
    const { data: group } = await db.from('group_chats').select('name').eq('id', row.group_id).maybeSingle();
    recipients = (members || []).map((m: any) => m.user_id);
    message = { title: group?.name || 'Group chat', body: `${senderName.split(' ')[0]}: ${what}`, url: `chats.html?group=${row.group_id}`, tag: `group-${row.group_id}` };
  } else if (table === 'friendships') {
    if (row.status !== 'pending') return json({ sent: 0 });
    recipients = [row.addressee_id];
    message = { title: senderName, body: 'sent you a friend request', url: 'people.html?tab=requests', tag: `friend-${senderId}` };
  } else {
    return json({ error: 'Unknown table' }, 400);
  }
  recipients = recipients.filter((id) => id && id !== senderId);
  if (!recipients.length) return json({ sent: 0 });

  const { data: subs } = await db.from('push_subscriptions').select('endpoint,p256dh,auth').in('user_id', recipients);
  let sent = 0;
  await Promise.all((subs || []).map(async (s: any) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), { TTL: 86400 });
      sent++;
    } catch (error: any) {
      // The phone no longer wants alerts (app removed, permission revoked): forget it.
      if (error?.statusCode === 404 || error?.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
    }
  }));
  return json({ sent });
});
