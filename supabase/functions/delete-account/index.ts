// delete-account: a signed-in member deletes their own HorrorMeet account.
//
// Deployed 12/19/26. Redeploy with:
//   supabase functions deploy delete-account --project-ref lwwtlsxvbzmddwdcbsnj
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by Supabase into every
// Edge Function, so no extra secret is needed. Keep verify_jwt on (the default).
//
// How it stays safe to retry if anything fails:
//   1. Verify the caller's JWT and the typed confirmation. Nothing has changed yet.
//   2. Detach the four tables whose foreign keys to profiles have NO ON DELETE
//      action (events.created_by, map_spots.submitter, rooms.owner,
//      reports.reporter). Left alone they would make step 3 fail. Setting them to
//      null is idempotent and removes nothing.
//   2b. Comments, thread replies, and sightings/threads that other members answered
//      are moved to the shared deleted_member account first, so conversations survive.
//   3. auth.admin.deleteUser(). Postgres runs every ON DELETE CASCADE in that one
//      statement, so all personal rows go together or none do:
//        auth.users -> profiles -> profiles_private, sightings (-> comments),
//        comments, threads (-> thread_replies), thread_replies, films
//        (-> film_ratings, poll_options -> poll_votes), film_ratings, listings,
//        chat_messages, morgue_articles, casting_calls, rsvps, dm_messages
//        auth.users -> saved_spots, dm_optin, dm_threads (-> dm_messages),
//        dm_blocks, poll_votes
//      The only triggers that fire are the sync_search DELETE triggers, which just
//      remove search_index rows. The triggers on auth.users are AFTER INSERT only.
//   4. Clean up what has no foreign key: uploaded files in the four storage
//      buckets (paths start with the user id), the member_emails copy, and any
//      waitlist row with the same email. Failures here are logged with the user
//      id for a manual finish and do not undo the deletion.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const ALLOWED_ORIGINS = ['https://horrormeet.com', 'https://www.horrormeet.com'];
const BUCKETS = ['avatars', 'sighting-photos', 'posters', 'listing-photos'];

const PLACEHOLDER_USERNAME = 'deleted_member';
const PLACEHOLDER_EMAIL = 'deleted-member@horrormeet.com';

// The shared "deleted_member" account that keeps conversations readable after a
// member leaves (Landon, 12/19/26: keep replies under a deleted member name).
// Created on first use, banned so nobody can ever sign in as it.
// deno-lint-ignore no-explicit-any
async function placeholderId(admin: any): Promise<string> {
  const { data: found, error: findErr } = await admin
    .from('profiles').select('id').eq('username', PLACEHOLDER_USERNAME).maybeSingle();
  if (findErr) throw new Error('placeholder lookup: ' + findErr.message);
  if (found?.id) return found.id;
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: PLACEHOLDER_EMAIL,
    email_confirm: true,
    ban_duration: '876000h',
    user_metadata: { placeholder: true },
  });
  if (createErr || !created?.user) throw new Error('placeholder create: ' + (createErr?.message ?? 'no user'));
  const pid = created.user.id;
  const { error: upErr } = await admin.from('profiles')
    .upsert({ id: pid, username: PLACEHOLDER_USERNAME, avatar_url: null, dm_open: false }, { onConflict: 'id' });
  if (upErr) throw new Error('placeholder profile: ' + upErr.message);
  return pid;
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function reply(req: Request, status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return reply(req, 405, { error: 'Use POST.' });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return reply(req, 500, { error: 'Server is not configured.' });

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. who is asking
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return reply(req, 401, { error: 'Sign in first.' });
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userErr || !user) return reply(req, 401, { error: 'Your session expired. Sign in again.' });
  const uid = user.id;
  const email = (user.email ?? '').trim();

  let body: { confirm?: unknown } = {};
  try { body = await req.json(); } catch (_) { /* empty body */ }
  if (body.confirm !== 'DELETE') return reply(req, 400, { error: 'Type DELETE to confirm.' });

  const { data: prof, error: profErr } = await admin
    .from('profiles').select('is_admin').eq('id', uid).maybeSingle();
  if (profErr) return reply(req, 500, { error: 'Could not read your profile. Nothing was deleted.' });
  if (prof?.is_admin) {
    return reply(req, 403, { error: 'Moderator accounts cannot be deleted here. Email hello@horrormeet.com.' });
  }

  // list uploaded files before the account goes (paths are "<uid>/<file>")
  const files: Record<string, string[]> = {};
  for (const bucket of BUCKETS) {
    files[bucket] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin.storage.from(bucket).list(uid, { limit: 1000, offset });
      if (error || !data || !data.length) break;
      for (const f of data) if (f.id) files[bucket].push(`${uid}/${f.name}`);
      if (data.length < 1000) break;
    }
  }

  // 2. detach rows that would otherwise block the delete (no personal data is removed here)
  const detach: Array<[string, string]> = [
    ['events', 'created_by'],
    ['map_spots', 'submitter'],
    ['rooms', 'owner'],
    ['reports', 'reporter'],
  ];
  for (const [table, col] of detach) {
    const { error } = await admin.from(table).update({ [col]: null }).eq(col, uid);
    if (error) {
      console.error('delete-account detach failed', table, uid, error.message);
      return reply(req, 500, { error: 'Something went wrong. Nothing was deleted. Try again, or email hello@horrormeet.com.' });
    }
  }

  // 2b. keep conversations: the member's comments and replies, and any sighting or
  // thread someone else answered, move to the shared deleted_member account.
  // Posts nobody answered are left to the cascade in step 3 and are deleted.
  // Photos on kept sightings are removed (the files are deleted in step 4).
  try {
    const pid = await placeholderId(admin);
    if (pid === uid) return reply(req, 403, { error: 'This account cannot be deleted.' });

    const { data: mySightings, error: e1 } = await admin.from('sightings').select('id').eq('author', uid);
    if (e1) throw new Error('sightings: ' + e1.message);
    const sIds = (mySightings ?? []).map((r: { id: number }) => r.id);
    let keepS: number[] = [];
    if (sIds.length) {
      const { data: c, error } = await admin.from('comments').select('sighting_id').in('sighting_id', sIds).neq('author', uid);
      if (error) throw new Error('comments: ' + error.message);
      keepS = [...new Set((c ?? []).map((r: { sighting_id: number }) => r.sighting_id))];
    }

    const { data: myThreads, error: e2 } = await admin.from('threads').select('id').eq('author', uid);
    if (e2) throw new Error('threads: ' + e2.message);
    const tIds = (myThreads ?? []).map((r: { id: number }) => r.id);
    let keepT: number[] = [];
    if (tIds.length) {
      const { data: r2, error } = await admin.from('thread_replies').select('thread_id').in('thread_id', tIds).neq('author', uid);
      if (error) throw new Error('thread_replies: ' + error.message);
      keepT = [...new Set((r2 ?? []).map((r: { thread_id: number }) => r.thread_id))];
    }

    if (keepS.length) {
      const { error } = await admin.from('sightings').update({ author: pid, photo_url: null }).in('id', keepS);
      if (error) throw new Error('move sightings: ' + error.message);
    }
    if (keepT.length) {
      const { error } = await admin.from('threads').update({ author: pid }).in('id', keepT);
      if (error) throw new Error('move threads: ' + error.message);
    }
    {
      const { error } = await admin.from('comments').update({ author: pid }).eq('author', uid);
      if (error) throw new Error('move comments: ' + error.message);
    }
    {
      const { error } = await admin.from('thread_replies').update({ author: pid }).eq('author', uid);
      if (error) throw new Error('move replies: ' + error.message);
    }
  } catch (e) {
    console.error('delete-account keep-conversations failed', uid, (e as Error).message);
    return reply(req, 500, { error: 'Something went wrong. Your account was not deleted. Try again, or email hello@horrormeet.com.' });
  }

  // 3. delete the account; the database cascades remove every personal row in one statement
  const { error: delErr } = await admin.auth.admin.deleteUser(uid);
  if (delErr) {
    console.error('delete-account deleteUser failed', uid, delErr.message);
    return reply(req, 500, { error: 'Something went wrong. Your account was not deleted. Try again, or email hello@horrormeet.com.' });
  }

  // 4. clean up what has no foreign key
  const cleanupErrors: string[] = [];
  for (const bucket of BUCKETS) {
    const paths = files[bucket];
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) cleanupErrors.push(`storage ${bucket}: ${error.message}`);
    }
  }
  {
    const { error } = await admin.from('member_emails').delete().eq('id', uid);
    if (error) cleanupErrors.push(`member_emails: ${error.message}`);
  }
  if (email) {
    // case-insensitive exact match: escape LIKE wildcards so "a_b@x.com" cannot match "axb@x.com"
    const pattern = email.replace(/[\\%_]/g, (c) => '\\' + c);
    const { error } = await admin.from('waitlist').delete().ilike('email', pattern);
    if (error) cleanupErrors.push(`waitlist: ${error.message}`);
  }
  if (cleanupErrors.length) console.error('delete-account cleanup incomplete', uid, cleanupErrors);

  return reply(req, 200, { deleted: true, cleanup_complete: cleanupErrors.length === 0 });
});
