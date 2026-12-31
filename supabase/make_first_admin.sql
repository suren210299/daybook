-- Run once, after you have signed up in the app with your own email.
-- Replace the address, then run this in the Supabase SQL editor.
update public.profiles
   set role = 'admin', status = 'approved', reviewed_at = now()
 where lower(email) = lower('you@example.com')
returning email, role, status;   -- should show exactly one row
 