/* Copies the Tonight list out of tonight.js into SQL for the nightly alert (12/25/26).
   The database quotes the film and question in the 7 PM alert, so it needs the same list the app shows.
   Run after ANY edit to NIGHTS or DATED in tonight.js:
     node tools/sync_tonight_alert.mjs > /path/outside/the/repo/tonight.sql
   then run that SQL on the Supabase project (it replaces both tables in one transaction). */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../tonight.js', import.meta.url), 'utf8');
const grab = (name, open, close) => {
  const a = src.indexOf(`const ${name} = ${open}`);
  if (a < 0) throw new Error(`${name} not found in tonight.js`);
  const start = a + `const ${name} = `.length;
  const end = src.indexOf(`\n${close};`, start);
  if (end < 0) throw new Error(`end of ${name} not found`);
  return new Function(`return (${src.slice(start, end + 1 + close.length)});`)();
};
const NIGHTS = grab('NIGHTS', '[', ']');
const DATED = grab('DATED', '{', '}');
const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const out = ['begin;', 'delete from public.tonight_nights;', 'delete from public.tonight_dated;'];
NIGHTS.forEach((n, i) => {
  out.push(`insert into public.tonight_nights(idx, film_id, film_title, film_year, place_name, place_where, question) values (${i}, ${q(n.f[0])}, ${q(n.f[1])}, ${q(n.f[2])}, ${q(n.p[1])}, ${q(n.p[2])}, ${q(n.q)});`);
});
for (const [md, d] of Object.entries(DATED)) {
  const f = d.f || [];
  out.push(`insert into public.tonight_dated(md, film_id, film_title, film_year, question) values (${q(md)}, ${q(f[0])}, ${q(f[1])}, ${q(f[2])}, ${q(d.q)});`);
}
out.push('commit;');
console.log(out.join('\n'));
