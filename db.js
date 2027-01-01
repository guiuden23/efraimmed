'use strict';
const { setting } = require('./common');

const url = () => (setting('SUPABASE_URL', '') || '').replace(/\/$/, '');
const key = () => setting('SUPABASE_SERVICE_ROLE_KEY', '') || setting('SUPABASE_SECRET_KEY', '') || setting('SUPABASE_PUBLISHABLE_KEY', '') || setting('SUPABASE_ANON_KEY', '');
const enabled = () => !!(url() && setting('SUPABASE_SERVICE_ROLE_KEY', ''));

function headers(extra) {
  const k = key();
  return { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json', ...extra };
}

async function request(path, { method = 'GET', query = '', body, prefer } = {}) {
  const base = url();
  if (!base) throw Object.assign(new Error('SUPABASE_URL não configurada.'), { status: 500 });
  const r = await fetch(base + '/rest/v1/' + path + (query ? '?' + query : ''), {
    method,
    headers: headers(prefer ? { Prefer: prefer } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(8000)
  });
  const text = await r.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!r.ok) {
    const msg = data && data.message ? data.message : ('Supabase respondeu ' + r.status);
    const err = new Error(msg); err.status = r.status >= 500 ? 502 : 400; err.detail = data; throw err;
  }
  return data;
}

const q = (params) => new URLSearchParams(params).toString();
const pick = (row) => Array.isArray(row) ? row[0] || null : row;

async function list(table, { select = '*', order, limit, filters = [] } = {}) {
  const params = new URLSearchParams({ select });
  if (order) params.set('order', order);
  if (limit) params.set('limit', String(limit));
  for (const [k, v] of filters) params.append(k, v);
  return await request(table, { query: params.toString() }) || [];
}
async function getBy(table, filters, select = '*') {
  const params = new URLSearchParams({ select, limit: '1' });
  for (const [k, v] of Object.entries(filters)) params.set(k, 'eq.' + v);
  const rows = await request(table, { query: params.toString() });
  return pick(rows);
}
async function insert(table, row) {
  const rows = await request(table, { method: 'POST', body: row, prefer: 'return=representation' });
  return pick(rows);
}
async function patch(table, filters, values) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) params.set(k, 'eq.' + v);
  const rows = await request(table, { method: 'PATCH', query: params.toString(), body: values, prefer: 'return=representation' });
  return pick(rows);
}
async function upsert(table, row, onConflict) {
  const params = new URLSearchParams();
  if (onConflict) params.set('on_conflict', onConflict);
  const rows = await request(table, { method: 'POST', query: params.toString(), body: row, prefer: 'resolution=merge-duplicates,return=representation' });
  return pick(rows);
}

module.exports = { enabled, request, list, getBy, insert, patch, upsert, q };
