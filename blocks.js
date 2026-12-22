/* Blocking, everywhere members post (12/22/26).
   One list per member. It lives in dm_blocks, so a block made on a sighting, the board or in
   the Basement also stops letters, and a block made in Letters also hides their posts.
   Every page passes in its own Supabase client. */

let cache = null;
let cacheFor = null;

async function me(sb) {
  const { data } = await sb.auth.getSession();
  return data?.session?.user?.id || null;
}

/* ids this member has blocked (empty when signed out) */
export async function blockedIds(sb) {
  const uid = await me(sb);
  if (!uid) { cache = null; cacheFor = null; return new Set(); }
  if (cache && cacheFor === uid) return cache;
  const { data } = await sb.from('dm_blocks').select('blocked');
  cache = new Set((data || []).map((r) => r.blocked));
  cacheFor = uid;
  return cache;
}

/* asks first; true when the member is now blocked */
export async function blockMember(sb, id, username) {
  if (!id) return false;
  const name = '@' + (username || 'this member');
  if (!confirm('Block ' + name + '? You will stop seeing their posts, comments and chat, and they cannot write to you. They are not told.')) return false;
  const { error } = await sb.rpc('block_member', { p_user: id });
  if (error) { alert(error.message); return false; }
  if (cache) cache.add(id);
  return true;
}

export async function unblockMember(sb, id) {
  const { error } = await sb.rpc('unblock_member', { p_user: id });
  if (error) { alert(error.message); return false; }
  if (cache) cache.delete(id);
  return true;
}

export async function blockedList(sb) {
  const { data } = await sb.rpc('my_blocks');
  return data || [];
}

/* the small "Report · Block" pair that sits on a comment, reply or chat line */
export function modLinks(kind, id, author, username) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<span class="hm-mod"><button type="button" class="m-report" data-kind="${esc(kind)}" data-id="${esc(id)}">Report</button>` +
    `<button type="button" class="m-block" data-author="${esc(author)}" data-uname="${esc(username)}">Block</button></span>`;
}

(function addStyle() {
  if (typeof document === 'undefined' || document.getElementById('hmModCss')) return;
  const st = document.createElement('style');
  st.id = 'hmModCss';
  st.textContent =
    '.hm-mod{float:right;display:inline-flex;gap:12px;margin-left:10px}' +
    '.hm-mod button{background:none;border:0;padding:0;margin:0;color:var(--faint,#777);font:600 11.5px/1.6 var(--ui,inherit);letter-spacing:0;text-transform:none;cursor:pointer}' +
    '.hm-mod button:hover{color:var(--red,#ff1f2d)}';
  document.head.appendChild(st);
})();
