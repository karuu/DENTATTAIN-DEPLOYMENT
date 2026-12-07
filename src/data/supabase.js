import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://ikmzetgkohfeywnelici.supabase.co';
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const CLINIC_DOC_ID = 'ngiti-dental-molino';
const TABLE_NAME = 'clinic_states';

export async function pullRemoteDB() {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('payload, rev, updated_at')
    .eq('id', CLINIC_DOC_ID)
    .maybeSingle();

  if (error) throw error;
  return data ? data.payload : null;
}

export async function pushRemoteDB(db) {
  if (!supabase || !db) return { ok: false, reason: 'unconfigured' };
  const payload = JSON.parse(JSON.stringify(db));
  const rev = Number(db.rev || 0);

  const { error } = await supabase
    .from(TABLE_NAME)
    .upsert(
      {
        id: CLINIC_DOC_ID,
        rev,
        payload,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'id' }
    );

  if (error) throw error;
  return { ok: true };
}
