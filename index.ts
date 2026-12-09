import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async () => {
  const { data: due } = await sb.from("tasks").select("*")
    .eq("reminded", false).eq("status", "pending").lte("remind_at", new Date().toISOString());
  let sent = 0;
  for (const t of due ?? []) {
    await sb.from("tasks").update({ reminded: true }).eq("id", t.id); // mark first: no repeat sends
    const { data: subs } = await sb.from("push_subscriptions").select("*").eq("user_id", t.user_id);
    const time = t.due_at ? new Date(t.due_at).toUTCString().slice(17, 22) + " UTC" : "";
    const payload = JSON.stringify({ title: t.title, body: t.due_at ? `Due ${time}` : "Task reminder", tag: t.id });
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
        sent++;
      } catch (e) {
        console.log("push failed", e.statusCode, e.body);
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().eq("id", s.id);
      }
    }
  }
  return new Response(JSON.stringify({ checked: due?.length ?? 0, sent }));
});
