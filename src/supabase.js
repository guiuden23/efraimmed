import { createClient } from '@supabase/supabase-js';
export const sb = createClient('https://uywwcuacemcazuvgayix.supabase.co', 'sb_publishable__j2zw1ZS6cVeJ_AuuUe--Q_PU_yX2cH', { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
export async function result(p) {const {data,error}=await p;if(error)throw Error(error.message);return data}
export async function user(){const {data,error}=await sb.auth.getUser();return error?null:data.user}
export async function isAdmin(u){if(!u)return false;return !!(await result(sb.from('platform_admins').select('user_id').eq('user_id',u.id).maybeSingle()))}
window.Efraim={sb,result,user,isAdmin,recovery:false};
sb.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')window.Efraim.recovery=true;});
