# FocusList setup

1. **Supabase → SQL Editor:** paste `schema.sql` (fill in the two placeholders in the last block).
2. **Supabase → Authentication → Email:** enable the email OTP template so it includes `{{ .Token }}` (the 6-digit code).
3. **VAPID keys:** run `npx web-push generate-vapid-keys`.
   - Public key → `VAPID_PUBLIC_KEY` in `app.js`
   - Both keys → function secrets:
     `supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@email.com`
4. **Deploy the function:** `supabase functions deploy send-reminders --no-verify-jwt`
5. **app.js:** set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Project Settings → API). Never put the service-role key in the client.
6. **GitHub Pages:** push this folder to a repo, Settings → Pages → deploy from `main`.
7. **iPhone:** open the site in Safari → Share → Add to Home Screen → open from the Home Screen → sign in with the emailed code → tap "Enable reminders".
8. **Test:** add a task due in 3 minutes with "At due time", close the app, wait.

When you update the app, bump `CACHE` in `sw.js`.
