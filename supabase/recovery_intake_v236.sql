-- Public intake is write-only; the existing admin_read/admin_update
-- RLS policies continue restricting the inbox to central administrators.
grant insert (id,name,email,clinic_name,phone,message,consent)
on public.recovery_requests to anon,authenticated;
alter policy send on public.recovery_requests with check (
 consent is true and status='Novo' and note=''
 and length(btrim(name)) between 1 and 80
 and length(btrim(email)) between 3 and 254
 and position('@' in email)>1
 and length(clinic_name)<=100
 and (phone='' or phone ~ '^[0-9]{10,15}$')
 and length(message)<=1000
);
