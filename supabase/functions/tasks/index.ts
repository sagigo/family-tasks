// The family task list's only door: the web page and the AI assistants both
// use it. Assistants open plain links (GET) and get Hebrew text. The page
// sends the same actions as a form (POST) with format=json.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { byDue, isRealDate, israelNow, urgency, weekday } from '../../../docs/dates.js';
import { buildHelp, helpText } from './help.ts';

const API = `${Deno.env.get('SUPABASE_URL')}/functions/v1/tasks`;
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
const db = createClient(Deno.env.get('SUPABASE_URL')!, secretKeys.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const EVERYONE = 'כולם';
const KEEP_DAYS = 2; // done and deleted things stay this long
const COLORS: Record<string, string> = { purple: 'סגול', blue: 'כחול', teal: 'טורקיז', green: 'ירוק', pink: 'ורוד', brown: 'חום' };

type Person = { id: number; name: string; color: string };
type Row = { id: number; title: string; person_id: number | null; due_date: string | null; due_time: string | null; note: string | null; done_at: string | null; deleted_at: string | null };
type Task = { id: number; title: string; who: string; due: string | null; time: string | null; note: string | null; place: 'open' | 'done' | 'deleted' };
type Item = { id: number; title: string; done: boolean };
type Result = { ok: boolean; message: string; more?: string[]; help?: unknown };
type Ctx = { p: URLSearchParams; key: string; people: Person[]; link: (action: string, id?: number) => string; agent: string };

/** Something the caller can fix. The message is shown to them. */
class Refused extends Error {}

async function must<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

// ---------- Reading what was sent ----------

function text(p: URLSearchParams, name: string, what: string, max: number): string {
  const value = (p.get(name) ?? '').replace(/\s+/g, ' ').trim();
  if (!value) throw new Refused(`חסר ${what} (${name}).`);
  if (['TITLE', '…', '...'].includes(value)) throw new Refused(`במקום ${value} צריך לכתוב ${what}.`);
  if (value.length > max) throw new Refused(`${what} ארוך מדי. אפשר עד ${max} תווים.`);
  return value;
}

function readNote(p: URLSearchParams): string | null {
  const note = (p.get('note') ?? '').trim();
  if (note.length > 1000) throw new Refused('ההערה ארוכה מדי. אפשר עד 1000 תווים.');
  return note === '' || note.toLowerCase() === 'none' ? null : note;
}

function readDue(p: URLSearchParams): { due_date: string | null; due_time: string | null } {
  const raw = (p.get('due') ?? '').trim();
  if (raw === '' || raw.toLowerCase() === 'none') return { due_date: null, due_time: null };
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s+]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/);
  if (!m || !isRealDate(m[1]) || (m[2] && (+m[2] > 23 || +m[3] > 59))) {
    const { date } = israelNow();
    throw new Refused(`התאריך "${raw}" לא ברור. כותבים אותו כך: ${date}, ועם שעה כך: ${date}T18:00.`);
  }
  return { due_date: m[1], due_time: m[2] ? `${m[2].padStart(2, '0')}:${m[3]}` : null };
}

function findPerson(people: Person[], raw: string): Person | null {
  const name = raw.replace(/\s+/g, ' ').trim();
  if (name === '' || name === EVERYONE || name.toLowerCase() === 'everyone') return null;
  const person = people.find((x) => x.name === name);
  if (!person) throw new Refused(`אין במשפחה "${name}". השמות האפשריים: ${[EVERYONE, ...people.map((x) => x.name)].join(', ')}.`);
  return person;
}

function readId(p: URLSearchParams, what: string): number {
  const id = Number(p.get('id'));
  if (!Number.isSafeInteger(id) || id < 1) throw new Refused(`חסר מספר ${what} (id). המספרים מופיעים ברשימה.`);
  return id;
}

function readColor(p: URLSearchParams): string {
  const raw = (p.get('color') ?? '').trim();
  const found = Object.entries(COLORS).find(([en, he]) => en === raw.toLowerCase() || he === raw);
  if (!found) throw new Refused(`אין צבע "${raw}". הצבעים האפשריים: ${Object.keys(COLORS).join(', ')}.`);
  return found[0];
}

function readName(p: URLSearchParams, field: string): string {
  const name = text(p, field, 'שם', 40);
  if (name === EVERYONE) throw new Refused(`"${EVERYONE}" כבר קיים תמיד, ואי אפשר לתת את השם הזה לאדם.`);
  return name;
}

// ---------- Data ----------

const keptSince = () => new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();

const toTask = (r: Row, people: Person[]): Task => ({
  id: r.id, title: r.title, who: people.find((x) => x.id === r.person_id)?.name ?? EVERYONE,
  due: r.due_date, time: r.due_time?.slice(0, 5) ?? null, note: r.note,
  place: r.deleted_at ? 'deleted' : r.done_at ? 'done' : 'open',
});

async function loadTasks(people: Person[]): Promise<Task[]> {
  const since = keptSince();
  const rows = await must<Row[]>(db.from('tasks').select('*').or(`deleted_at.is.null,deleted_at.gt.${since}`).or(`done_at.is.null,done_at.gt.${since}`));
  return rows.map((r) => toTask(r, people)).sort(byDue);
}

async function loadItems(): Promise<Item[]> {
  const rows = await must<{ id: number; title: string; done_at: string | null }[]>(
    db.from('shopping_items').select('id, title, done_at').or(`done_at.is.null,done_at.gt.${keptSince()}`).order('id'));
  return rows.map((r) => ({ id: r.id, title: r.title, done: !!r.done_at }));
}

const loadPeople = () => must<Person[]>(db.from('people').select('id, name, color').order('id'));

let lastPurge = 0;
async function purge() {
  if (Date.now() - lastPurge < 3600000) return;
  lastPurge = Date.now();
  const since = keptSince();
  await Promise.all([
    must(db.from('tasks').delete().lt('done_at', since)),
    must(db.from('tasks').delete().lt('deleted_at', since)),
    must(db.from('shopping_items').delete().lt('done_at', since)),
  ]);
}

// ---------- Hebrew text ----------

function dueText(t: Pick<Task, 'due' | 'time'>): string {
  if (!t.due) return 'בלי תאריך';
  const tag = { late: ' (באיחור)', today: ' (היום)', later: '', none: '' }[urgency(t, israelNow())];
  return `${weekday(t.due)} ${t.due}${t.time ? ` ${t.time}` : ''}${tag}`;
}

const taskLine = (t: Task) =>
  [`${t.id}. ${t.title}`, `אצל: ${t.who}`, t.due && `עד: ${dueText(t)}`, t.note && `הערה: ${t.note.replace(/\s+/g, ' ')}`].filter(Boolean).join(' | ');

const taskLinks = (t: Task, link: Ctx['link']): string[] => ({
  open: [`   סימון כבוצעה: ${link('done_task', t.id)}`, `   מחיקה: ${link('delete_task', t.id)}`],
  done: [`   החזרה לרשימה: ${link('undo_task', t.id)}`],
  deleted: [`   שחזור: ${link('restore_task', t.id)}`],
}[t.place]);

const itemLinks = (i: Item, link: Ctx['link']): string[] =>
  i.done ? [`   החזרה לרשימה: ${link('undo_item', i.id)}`] : [`   סימון שנקנה: ${link('done_item', i.id)}`, `   מחיקה: ${link('delete_item', i.id)}`];

function section<T>(title: string, rows: T[], lines: (row: T) => string[]): string[] {
  return rows.length ? [`== ${title} ==`, ...rows.flatMap(lines), ''] : [];
}

/** What a reply to a changed task shows: that task only, and a way to the full list. */
const afterTask = (t: Task, c: Ctx) => ['המשימה עכשיו:', taskLine(t), ...taskLinks(t, c.link), '', `כל המשימות: ${c.link('tasks')}`];
const afterItem = (i: Item, c: Ctx) => [`${i.id}. ${i.title}`, ...itemLinks(i, c.link), '', `כל הקניות: ${c.link('shopping')}`];

// ---------- Actions ----------

async function moveTask(c: Ctx, to: Task['place'], said: string): Promise<Result> {
  const id = readId(c.p, 'המשימה');
  const now = new Date().toISOString();
  const rows = await must<Row[]>(
    db.from('tasks').update({ done_at: to === 'done' ? now : null, deleted_at: to === 'deleted' ? now : null }).eq('id', id).select('*'));
  if (!rows.length) throw new Refused(`אין משימה מספר ${id}. אולי היא נמחקה לפני יותר מיומיים.`);
  const task = toTask(rows[0], c.people);
  return { ok: true, message: `משימה ${id}, "${task.title}", ${said}.`, more: afterTask(task, c) };
}

async function markItem(c: Ctx, done: boolean): Promise<Result> {
  const id = readId(c.p, 'הפריט');
  const rows = await must<{ id: number; title: string }[]>(
    db.from('shopping_items').update({ done_at: done ? new Date().toISOString() : null }).eq('id', id).select('id, title'));
  if (!rows.length) throw new Refused(`אין פריט מספר ${id} ברשימת הקניות.`);
  return { ok: true, message: `הפריט "${rows[0].title}" ${done ? 'סומן שנקנה' : 'חזר לרשימה'}.`, more: afterItem({ ...rows[0], done }, c) };
}

/** Actions that only show something. */
const VIEWS: Record<string, (c: Ctx) => Promise<Result>> = {
  async tasks(c) {
    const only = c.p.has('who') ? findPerson(c.people, c.p.get('who')!)?.name ?? EVERYONE : null;
    const tasks = (await loadTasks(c.people)).filter((t) => !only || t.who === only);
    const now = israelNow();
    const lines = (t: Task) => [taskLine(t), ...taskLinks(t, c.link)];
    const open = tasks.filter((t) => t.place === 'open');
    return {
      ok: true,
      message: `המשימות${only ? ` של ${only}` : ''}. עכשיו ${weekday(now.date)} ${now.date} ${now.time}, שעון ישראל.`,
      more: [
        ...(open.length ? section('לביצוע', open, lines) : ['אין משימות פתוחות.', '']),
        ...section('בוצעו ביומיים האחרונים', tasks.filter((t) => t.place === 'done'), lines),
        ...section('נמחקו ביומיים האחרונים', tasks.filter((t) => t.place === 'deleted'), lines),
        `הוספה, שינוי וכל ההוראות: ${c.link('help')}`,
      ],
    };
  },

  async shopping(c) {
    const items = await loadItems();
    const lines = (i: Item) => [`${i.id}. ${i.title}`, ...itemLinks(i, c.link)];
    const open = items.filter((i) => !i.done);
    return {
      ok: true,
      message: 'רשימת הקניות.',
      more: [
        ...(open.length ? section('לקנות', open, lines) : ['הרשימה ריקה.', '']),
        ...section('כבר בעגלה', items.filter((i) => i.done), lines),
        `הוספת פריט וכל ההוראות: ${c.link('help')}`,
      ],
    };
  },

  people: (c) => Promise.resolve({
    ok: true,
    message: 'בני המשפחה.',
    more: [...(c.people.length ? c.people.map((x) => `${x.name} | צבע: ${COLORS[x.color] ?? x.color} (${x.color})`) : ['עדיין לא נוספו שמות.']), '', `הוספה, שינוי וכל ההוראות: ${c.link('help')}`],
  }),

  help(c) {
    const help = buildHelp(API, encodeURIComponent(c.key), c.people.map((x) => x.name), israelNow().date);
    return Promise.resolve({ ok: true, message: helpText(help), help });
  },

  // The page uses this one: the reply carries all the data anyway.
  state: () => Promise.resolve({ ok: true, message: '' }),
};

/** Actions that change something. */
const CHANGES: Record<string, (c: Ctx) => Promise<Result>> = {
  async add_task(c) {
    const title = text(c.p, 'title', 'שם המשימה', 200);
    const person = findPerson(c.people, c.p.get('who') ?? '');
    const due = readDue(c.p);
    // The same task again within two minutes is a link that was opened twice.
    const recent = await must<Row[]>(
      db.from('tasks').select('*').eq('title', title).is('done_at', null).is('deleted_at', null).gt('created_at', new Date(Date.now() - 120000).toISOString()));
    const twin = recent.map((r) => toTask(r, c.people)).find((t) => t.who === (person?.name ?? EVERYONE) && t.due === due.due_date && t.time === due.due_time);
    if (twin) return { ok: true, message: `המשימה "${title}" כבר נוספה לפני רגע (מספר ${twin.id}), ולכן לא נוספה שוב.`, more: afterTask(twin, c) };

    const row = await must<Row>(db.from('tasks').insert({ title, person_id: person?.id ?? null, ...due, note: readNote(c.p) }).select('*').single());
    const task = toTask(row, c.people);
    return { ok: true, message: `נוספה משימה ${task.id}, "${title}", אצל ${task.who}, ${task.due ? `עד ${dueText(task)}` : 'בלי תאריך'}.`, more: afterTask(task, c) };
  },

  async edit_task(c) {
    const id = readId(c.p, 'המשימה');
    const patch: Partial<Row> = {};
    if (c.p.has('title')) patch.title = text(c.p, 'title', 'שם המשימה', 200);
    if (c.p.has('who')) patch.person_id = findPerson(c.people, c.p.get('who')!)?.id ?? null;
    if (c.p.has('due')) Object.assign(patch, readDue(c.p));
    if (c.p.has('note')) patch.note = readNote(c.p);
    if (!Object.keys(patch).length) throw new Refused('לא נכתב מה לשנות. אפשר לשנות title, who, due או note.');

    const [old] = await must<Row[]>(db.from('tasks').select('*').eq('id', id));
    if (!old) throw new Refused(`אין משימה מספר ${id}.`);
    const row = await must<Row>(db.from('tasks').update(patch).eq('id', id).select('*').single());
    const [a, b] = [toTask(old, c.people), toTask(row, c.people)];
    const changed = [
      a.title !== b.title && `השם השתנה מ"${a.title}" ל"${b.title}"`,
      a.who !== b.who && `עברה מ${a.who} ל${b.who}`,
      (a.due !== b.due || a.time !== b.time) && `התאריך השתנה מ"${dueText(a)}" ל"${dueText(b)}"`,
      a.note !== b.note && (b.note ? 'ההערה עודכנה' : 'ההערה נמחקה'),
    ].filter(Boolean);
    return { ok: true, message: `משימה ${id}, "${b.title}": ${changed.join('; ') || 'שום דבר לא השתנה, כי הכול כבר היה כך'}.`, more: afterTask(b, c) };
  },

  done_task: (c) => moveTask(c, 'done', 'סומנה כבוצעה'),
  undo_task: (c) => moveTask(c, 'open', 'חזרה לרשימה'),
  delete_task: (c) => moveTask(c, 'deleted', 'נמחקה. אפשר לשחזר אותה במשך יומיים'),
  restore_task: (c) => moveTask(c, 'open', 'שוחזרה'),

  async add_item(c) {
    const title = text(c.p, 'title', 'שם הפריט', 200);
    const [same] = await must<{ id: number }[]>(db.from('shopping_items').select('id').eq('title', title).is('done_at', null).limit(1));
    if (same) return { ok: true, message: `"${title}" כבר ברשימת הקניות, ולכן לא נוסף שוב.`, more: afterItem({ id: same.id, title, done: false }, c) };
    const row = await must<{ id: number }>(db.from('shopping_items').insert({ title }).select('id').single());
    return { ok: true, message: `"${title}" נוסף לרשימת הקניות.`, more: afterItem({ id: row.id, title, done: false }, c) };
  },

  done_item: (c) => markItem(c, true),
  undo_item: (c) => markItem(c, false),

  async delete_item(c) {
    const id = readId(c.p, 'הפריט');
    const rows = await must<{ title: string }[]>(db.from('shopping_items').delete().eq('id', id).select('title'));
    if (!rows.length) throw new Refused(`אין פריט מספר ${id} ברשימת הקניות.`);
    return { ok: true, message: `הפריט "${rows[0].title}" נמחק מרשימת הקניות.`, more: [`כל הקניות: ${c.link('shopping')}`] };
  },

  async add_person(c) {
    const name = readName(c.p, 'name');
    if (c.people.some((x) => x.name === name)) throw new Refused(`"${name}" כבר ברשימת המשפחה.`);
    const free = Object.keys(COLORS).find((color) => !c.people.some((x) => x.color === color));
    const color = c.p.get('color') ? readColor(c.p) : free ?? Object.keys(COLORS)[c.people.length % Object.keys(COLORS).length];
    await must(db.from('people').insert({ name, color }));
    return { ok: true, message: `השם ${name} נוסף לרשימת המשפחה, בצבע ${COLORS[color]}.`, more: [`כל המשפחה: ${c.link('people')}`] };
  },

  async edit_person(c) {
    const person = findPerson(c.people, text(c.p, 'name', 'שם', 40));
    if (!person) throw new Refused(`את "${EVERYONE}" אי אפשר לשנות.`);
    const patch: Partial<Person> = {};
    if (c.p.has('new_name')) patch.name = readName(c.p, 'new_name');
    if (c.p.has('color')) patch.color = readColor(c.p);
    if (!Object.keys(patch).length) throw new Refused('לא נכתב מה לשנות. אפשר לשנות new_name או color.');
    if (c.people.some((x) => x.id !== person.id && x.name === patch.name)) throw new Refused(`"${patch.name}" כבר ברשימת המשפחה.`);
    await must(db.from('people').update(patch).eq('id', person.id));
    const changed = [patch.name && `השם החדש הוא ${patch.name}`, patch.color && `הצבע הוא ${COLORS[patch.color]}`].filter(Boolean).join(', ');
    return { ok: true, message: `${person.name}: ${changed}.`, more: [`כל המשפחה: ${c.link('people')}`] };
  },

  async delete_person(c) {
    const person = findPerson(c.people, text(c.p, 'name', 'שם', 40));
    if (!person) throw new Refused(`את "${EVERYONE}" אי אפשר להסיר.`);
    await must(db.from('people').delete().eq('id', person.id));
    return { ok: true, message: `השם ${person.name} הוסר מרשימת המשפחה, והמשימות עברו ל"${EVERYONE}".`, more: [`כל המשפחה: ${c.link('people')}`] };
  },

  async feedback(c) {
    const note = text(c.p, 'text', 'ההערה', 2000);
    await must(db.from('feedback').insert({ text: note, from_name: c.p.get('from')?.trim().slice(0, 60) || null, user_agent: c.agent.slice(0, 300) }));
    return { ok: true, message: 'ההערה נשמרה. תודה.' };
  },
};

// ---------- The door ----------

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'Referrer-Policy': 'no-referrer',
};
const asText = (body: string, status = 200) => new Response(body, { status, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });
const asJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' } });

/** Chat apps open links by themselves to show a preview. They must never carry out an action. */
function isPreview(req: Request): boolean {
  const purpose = ['purpose', 'x-purpose', 'sec-purpose'].map((h) => req.headers.get(h) ?? '').join(' ');
  return /prefetch|preview/i.test(purpose) ||
    /^WhatsApp\/|facebookexternalhit|Facebot|TelegramBot|Twitterbot|Slackbot|Slack-ImgProxy|Discordbot|LinkedInBot|SkypeUriPreview|Viber|Google-PageRenderer|GoogleImageProxy|Googlebot|bingbot|BingPreview|Applebot|redditbot|Mastodon|Iframely|Embedly/i
      .test(req.headers.get('user-agent') ?? '');
}

async function keyIsRight(key: string): Promise<boolean> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  const hex = [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
  const [row] = await must<{ value: string }[]>(db.from('settings').select('value').eq('name', 'family_key_hash'));
  return row?.value === hex;
}

async function answer(req: Request): Promise<Response> {
  const p = new URL(req.url).searchParams;
  if (req.method === 'POST') for (const [k, v] of new URLSearchParams(await req.text())) p.set(k, v);
  const json = p.get('format') === 'json';
  const action = (p.get('action') ?? 'help').trim().toLowerCase();
  const key = (p.get('key') ?? '').trim();

  if (action === 'ping') { // keeps the free project awake; shows nothing, so it needs no key
    await must(db.from('settings').select('name').limit(1));
    return asText('ok');
  }
  if (isPreview(req)) return asText('קישור לרשימת המשימות של המשפחה.');

  const [right, people] = await Promise.all([keyIsRight(key), loadPeople()]);
  if (!right) return json ? asJson({ ok: false, message: 'המפתח שגוי.' }, 403) : asText('לא בוצע: המפתח שגוי או חסר.', 403);

  // The changing number keeps an assistant's saved copy of an old reply from being used again.
  const n = crypto.randomUUID().slice(0, 6);
  const link = (name: string, id?: number) => `${API}?key=${encodeURIComponent(key)}&action=${name}${id ? `&id=${id}` : ''}&n=${n}`;
  const ctx: Ctx = { p, key, people, link, agent: req.headers.get('user-agent') ?? '' };
  const change = Object.hasOwn(CHANGES, action);

  let result: Result;
  try {
    if (!change && !Object.hasOwn(VIEWS, action)) throw new Refused(`אין פעולה בשם "${action}".`);
    result = await (change ? CHANGES : VIEWS)[action](ctx);
  } catch (e) {
    if (!(e instanceof Refused)) console.error(action, e);
    result = {
      ok: false,
      message: e instanceof Refused ? e.message : 'תקלה בשרת. אפשר לנסות שוב.',
      more: [`ההוראות המלאות: ${link('help')}`, 'אם ההוראות לא ברורות או שמשהו חסר, צריך לשמור הערה ישר במערכת: action=feedback&from=…&text=…'],
    };
  }

  if (json) {
    if (action === 'help') return asJson(result);
    const now = change && result.ok ? await loadPeople() : people;
    const [tasks, items] = await Promise.all([loadTasks(now), loadItems()]);
    return asJson({ ok: result.ok, message: result.message, state: { people: now, tasks, items } });
  }
  // Errors are answered with 200 too, because many assistants hide the text of an error page.
  const start = result.ok ? (change ? 'בוצע: ' : '') : 'לא בוצע: ';
  return asText([start + result.message, ...(result.more?.length ? ['', ...result.more] : [])].join('\n'));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: { ...HEADERS, 'Access-Control-Allow-Headers': '*' } });
  if (req.method !== 'GET' && req.method !== 'POST') return new Response(null, { status: req.method === 'HEAD' ? 200 : 405, headers: HEADERS });
  try {
    const response = await answer(req);
    // @ts-ignore EdgeRuntime exists only on Supabase
    globalThis.EdgeRuntime?.waitUntil(purge().catch((e) => console.error('purge', e)));
    return response;
  } catch (e) {
    console.error(e);
    return asJson({ ok: false, message: 'תקלה בשרת. אפשר לנסות שוב.' }, 500);
  }
});
