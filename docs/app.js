// The family task page. No build step: the browser runs this file as it is.
import { addDays, israelNow, longDate, urgency } from './dates.js';

const API = 'https://ummsyihmjtjdttdvlwfi.supabase.co/functions/v1/tasks';
const EVERYONE = 'כולם';
// Each colour: Hebrew name, soft background, strong tone.
const COLORS = {
  purple: ['סגול', '#ECE7FB', '#53379B'], blue: ['כחול', '#DDEFFA', '#0B5480'], teal: ['טורקיז', '#D9F3EC', '#0F5F50'],
  green: ['ירוק', '#E9F2D3', '#4A5F12'], pink: ['ורוד', '#FBE4F0', '#8E2A66'], brown: ['חום', '#F3E8DD', '#6B4A2B'],
};
const tint = (color) => {
  const [, soft, tone] = COLORS[color] ?? ['', '#E6EAEF', '#3B4757'];
  return { '--tint': soft, '--tone': tone };
};

// ---------- Small helpers ----------

/** Creates an element. Text is always added as text, never as HTML. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'vars') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (name === 'value') el.value = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...kids.flat(Infinity).filter((kid) => kid != null && kid !== false));
  return el;
}

const ICONS = {
  plus: ['M12 5v14M5 12h14', 2.5], close: ['M6 6l12 12M18 6L6 18', 2.2], down: ['M6 9l6 6 6-6', 2.2], back: ['M9 6l6 6-6 6', 2.2],
  check: ['M5 13l4 4L19 7', 3.2], copy: ['M9 9h11v11H9zM5 15H4V4h11v1', 2], trash: ['M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', 2],
  locked: ['M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4', 2.2],
  open: ['M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 7.6-1.8', 2.2],
};
function icon(name, size = 20, cls) {
  const [path, width] = ICONS[name];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const attrs = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', ...(cls && { class: cls }) };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
  svg.firstChild.setAttribute('d', path);
  return svg;
}

/** What this device remembers: the family key and the lock. */
const saved = {
  get(name) { try { return localStorage.getItem(`family-tasks.${name}`); } catch { return null; } },
  set(name, value) { try { value == null ? localStorage.removeItem(`family-tasks.${name}`) : localStorage.setItem(`family-tasks.${name}`, value); } catch { /* private window */ } },
};

let toastTimer;
function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = h('textarea', { value: text, readonly: true });
    document.body.append(area);
    area.select();
    const worked = document.execCommand('copy');
    area.remove();
    if (!worked) return toast('ההעתקה לא הצליחה בדפדפן הזה.');
  }
  toast(done);
}

// ---------- Data ----------

let key = saved.get('key');
let locked = saved.get('locked') === '1';
let data = null; // { people, tasks, items }
let trouble = ''; // why there is no data yet
let help = null;

class WrongKey extends Error {}

async function call(action, params = {}) {
  const body = new URLSearchParams({ key, action, format: 'json', ...params });
  const response = await fetch(API, { method: 'POST', body, signal: AbortSignal.timeout(20000) });
  if (response.status === 403) throw new WrongKey();
  if (!response.ok) throw new Error(`server ${response.status}`);
  return response.json();
}

function forgetKey(message) {
  key = null;
  data = null;
  help = null;
  saved.set('key', null);
  trouble = message;
  mount();
}

let queue = Promise.resolve();
let waiting = 0; // changes that the server has not confirmed yet
let version = 0; // goes up with every change, so an older reply is never shown over a newer one

async function load() {
  if (!key || waiting) return;
  const mine = ++version;
  try {
    const reply = await call('state');
    if (mine !== version || waiting) return;
    const first = !data;
    data = reply.state;
    trouble = '';
    first ? mount() : refresh(true);
  } catch (e) {
    if (e instanceof WrongKey) return forgetKey('המפתח לא נכון. אפשר לנסות שוב.');
    if (!data) {
      trouble = 'אין חיבור לרשימה.';
      mount();
    }
  }
}

/** Shows the change at once, then sends it. Returns whether it was saved. */
function change(action, params, showNow) {
  version++;
  waiting++;
  const before = structuredClone(data);
  if (showNow) {
    showNow(data);
    refresh();
  }
  const sent = queue.then(async () => {
    try {
      const reply = await call(action, params);
      waiting--;
      if (!waiting) data = reply.state;
      if (!reply.ok) toast(reply.message);
      refresh();
      return reply.ok;
    } catch (e) {
      waiting--;
      if (e instanceof WrongKey) {
        forgetKey('המפתח הוחלף. צריך להיכנס עם המפתח החדש.');
        return false;
      }
      if (!waiting) data = before;
      toast('השינוי לא נשמר. כדאי לבדוק את החיבור ולנסות שוב.');
      refresh();
      load();
      return false;
    }
  });
  queue = sent;
  return sent;
}

// ---------- Lock ----------

let openedByHold = false;

function setLocked(value) {
  locked = value;
  saved.set('locked', value ? '1' : null);
  mount();
}

/** One tap locks. Unlocking needs a press of about a second, so a child's tap doesn't open it. */
function lockButton() {
  let timer;
  const stop = () => {
    clearTimeout(timer);
    button.classList.remove('holding');
  };
  const button = h('button', {
    type: 'button', class: `lock${locked ? ' on' : ''}`, 'data-k': 'lock',
    'aria-label': locked ? 'הדף נעול. לפתיחה לוחצים לחיצה ארוכה' : 'נעילת הדף לצפייה בלבד',
    onpointerdown() {
      if (!locked) return;
      button.classList.add('holding');
      timer = setTimeout(() => {
        // Letting go of the button also counts as a tap. It must not lock the page again.
        openedByHold = true;
        addEventListener('pointerup', () => setTimeout(() => { openedByHold = false; }, 50), { once: true });
        setLocked(false);
      }, 900);
    },
    onpointerup: stop, onpointerleave: stop, onpointercancel: stop,
    oncontextmenu: (e) => e.preventDefault(),
    onclick(e) {
      if (openedByHold) return;
      if (!locked) setLocked(true);
      else if (e.detail === 0) setLocked(false); // keyboard or screen reader
    },
  }, icon(locked ? 'locked' : 'open', 18), h('span', null, locked ? 'נעול' : 'נעילה'));
  return button;
}

const lockedNotice = () => h('div', { class: 'notice' }, 'צפייה בלבד. לפתיחה לוחצים לחיצה ארוכה על המנעול.');

// ---------- Screens ----------
// Each screen returns its element, and a refresh that redraws only what comes from the data.

function header(title, tab, ...rest) {
  const sub = h('p');
  const link = (name, href) => h('a', { href, 'aria-current': tab === href ? 'page' : null }, name);
  const el = h('header', { class: 'top' },
    h('div', { class: 'title-row' }, h('div', null, h('h1', null, title), sub), lockButton()),
    h('nav', { class: 'tabs', 'aria-label': 'תצוגה' }, link('משימות', '#/tasks'), link('קניות', '#/shopping')),
    rest);
  return { el, sub };
}

const backLink = () => h('a', { class: 'back', href: '#/tasks' }, icon('back', 18), 'חזרה למשימות');

const closedBlocks = new Set();
const openBins = new Set();

function whenText(task, now) {
  const time = task.time ?? '';
  const kind = urgency(task, now);
  if (kind === 'today') return time;
  const day = task.due === now.date ? 'היום'
    : task.due === addDays(now.date, 1) ? longDate(task.due, now).replace(/^יום [^,]+/, 'מחר')
    : longDate(task.due, now);
  return [day, time].filter(Boolean).join(', ');
}

function taskRow(task, now) {
  const kind = urgency(task, now);
  const pill = { late: 'באיחור', today: 'היום' }[kind];
  const inside = [
    h('b', null, task.title),
    task.due && h('span', { class: 'when' }, pill && h('span', { class: 'pill' }, pill), h('span', null, whenText(task, now))),
    task.note && h('span', { class: 'note' }, task.note),
  ];
  return h('li', { class: `row ${kind}` },
    h('button', {
      type: 'button', class: 'tick', disabled: locked, 'data-k': `tick-${task.id}`, 'aria-label': `סימון כבוצע: ${task.title}`,
      onclick: () => change('done_task', { id: task.id }, (d) => { d.tasks.find((t) => t.id === task.id).place = 'done'; }),
    }, h('span')),
    locked ? h('div', { class: 'task' }, inside) : h('a', { class: 'task', href: `#/task/${task.id}` }, inside));
}

function toggler(set, name, props, ...kids) {
  const open = props.open;
  return h('h2', null, h('button', {
    type: 'button', 'aria-expanded': String(open), 'data-k': `toggle-${name}`,
    onclick() { set.has(name) ? set.delete(name) : set.add(name); refresh(); },
  }, kids, icon('down', 20, 'turn')));
}

function tasksScreen() {
  const top = header('משימות המשפחה', '#/tasks',
    locked ? lockedNotice() : h('a', { class: 'primary', href: '#/task/new' }, icon('plus', 18), 'משימה חדשה'));
  const blocks = h('main', { class: 'grid' });
  const bins = h('div', { class: 'grid' });

  function block(name, color, now) {
    const tasks = data.tasks.filter((t) => t.place === 'open' && t.who === name);
    const open = !closedBlocks.has(name);
    const count = tasks.length === 0 ? '' : tasks.length === 1 ? 'משימה אחת' : `${tasks.length} משימות`;
    return h('section', { class: 'card person', vars: tint(color) },
      toggler(closedBlocks, name, { open }, h('span', { class: 'dot' }), h('span', { class: 'name' }, name), h('span', { class: 'count' }, count)),
      open && (tasks.length ? h('ul', null, tasks.map((t) => taskRow(t, now))) : h('div', { class: 'empty' }, 'אין משימות פתוחות')));
  }

  function bin(place, label, action, back, foot, struck) {
    const tasks = data.tasks.filter((t) => t.place === place);
    const open = openBins.has(place);
    return h('section', { class: 'bin' },
      toggler(openBins, place, { open }, h('span', { class: 'name' }, `${label} (${tasks.length})`)),
      open && h('ul', null, tasks.map((t) => h('li', null,
        h('div', null, h('div', { class: struck }, t.title), h('div', { class: 'small' }, t.who)),
        !locked && h('button', {
          type: 'button', class: 'plain',
          onclick: () => change(action, { id: t.id }, (d) => { d.tasks.find((x) => x.id === t.id).place = 'open'; }),
        }, back)))),
      open && h('div', { class: 'foot small' }, foot));
  }

  return {
    el: h('div', { class: 'page' }, top.el, blocks, bins, h('footer', null,
      !locked && h('a', { href: '#/family' }, 'בני המשפחה'), h('a', { href: '#/assistants' }, 'הוראות לעוזרי AI'))),
    refresh() {
      const now = israelNow();
      top.sub.textContent = longDate(now.date, now);
      blocks.replaceChildren(
        block(EVERYONE, '', now),
        ...data.people.map((p) => block(p.name, p.color, now)),
        ...(data.people.length || locked ? [] : [h('section', { class: 'card start' },
          h('p', null, 'עדיין לא הוספתם את בני המשפחה. לכל אחד יהיה כאן אזור משלו.'),
          h('a', { class: 'primary', href: '#/family' }, 'הוספת בני המשפחה'))]));
      bins.replaceChildren(
        bin('done', 'בוצעו', 'undo_task', 'החזרה לרשימה', 'משימות שבוצעו נמחקות אחרי יומיים.', 'struck'),
        bin('deleted', 'נמחקו', 'restore_task', 'שחזור', 'אפשר לשחזר משימה במשך יומיים.'));
    },
  };
}

let shoppingDraft = '';

function shoppingScreen() {
  const top = header('רשימת קניות', '#/shopping');
  const input = h('input', { type: 'text', 'aria-label': 'מה לקנות?', placeholder: 'מה לקנות?', maxlength: 200, enterkeyhint: 'done', autocomplete: 'off', value: shoppingDraft, oninput: () => { shoppingDraft = input.value; } });
  const form = h('form', {
    class: 'add',
    async onsubmit(e) {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) return input.focus();
      input.value = shoppingDraft = '';
      const ok = await change('add_item', { title }, (d) => { d.items.push({ id: 0, title, done: false }); });
      if (!ok && !input.value) input.value = shoppingDraft = title;
    },
  }, input, h('button', { type: 'submit', class: 'primary' }, 'הוספה'));
  const main = h('main', { class: 'page-part bought-part' });

  function row(item) {
    // An item with no number yet is still on its way to the server.
    const act = (action, showNow) => () => item.id && change(action, { id: item.id }, showNow);
    return h('li', { class: 'row' },
      h('button', {
        type: 'button', class: `tick square${item.done ? ' done' : ''}`, disabled: locked, 'data-k': `item-${item.id}`,
        'aria-label': item.done ? `החזרה לרשימה: ${item.title}` : `סימון שנקנה: ${item.title}`,
        onclick: act(item.done ? 'undo_item' : 'done_item', (d) => { d.items.find((i) => i.id === item.id).done = !item.done; }),
      }, h('span', null, item.done && icon('check', 16))),
      h('span', { class: 'name' }, item.title),
      !locked && !item.done && h('button', {
        type: 'button', class: 'icon-button', 'aria-label': `מחיקת ${item.title}`,
        onclick: act('delete_item', (d) => { d.items = d.items.filter((i) => i.id !== item.id); }),
      }, icon('close', 18)));
  }

  return {
    el: h('div', { class: 'page' }, top.el, locked ? lockedNotice() : form, main),
    refresh() {
      const open = data.items.filter((i) => !i.done);
      const bought = data.items.filter((i) => i.done);
      top.sub.textContent = open.length === 0 ? 'הכול נקנה' : open.length === 1 ? 'נשאר פריט אחד' : `נשארו ${open.length} פריטים`;
      if (!data.items.length) top.sub.textContent = 'הרשימה ריקה';
      main.replaceChildren(
        h('ul', { class: 'card items' }, open.length ? open.map(row) : h('li', { class: 'empty' }, 'אין מה לקנות כרגע')),
        ...(bought.length ? [
          h('h2', null, 'כבר בעגלה'),
          h('ul', { class: 'card items bought' }, bought.map(row)),
          h('p', { class: 'small' }, `פריטים מסומנים נמחקים אחרי יומיים.${locked ? '' : ' לחיצה נוספת מחזירה פריט לרשימה.'}`),
        ] : []));
    },
  };
}

function taskScreen(id) {
  const task = id === 'new' ? null : data.tasks.find((t) => t.id === Number(id));
  if (id !== 'new' && !task) {
    go('#/tasks');
    return tasksScreen();
  }
  const now = israelNow();
  let who = task?.who ?? EVERYONE;
  const title = h('input', { id: 'title', type: 'text', maxlength: 200, autocomplete: 'off', enterkeyhint: 'done', value: task?.title });
  const date = h('input', { type: 'date', value: task?.due, onchange: showDay });
  const time = h('input', { type: 'time', value: task?.time, onchange() { if (time.value && !date.value) date.value = now.date; showDay(); } });
  const note = h('textarea', { id: 'note', rows: 3, maxlength: 1000, placeholder: 'למשל כתובת, טלפון או קישור', value: task?.note });
  const error = h('p', { class: 'error', role: 'alert' });
  const save = h('button', { type: 'submit', class: 'primary' }, 'שמירה');

  const people = [{ name: EVERYONE }, ...data.people].map((p) => h('button', {
    type: 'button', class: 'chip', vars: tint(p.color), 'aria-pressed': String(p.name === who),
    onclick() { who = p.name; people.forEach((b) => b.setAttribute('aria-pressed', String(b === this))); },
  }, p.name));

  const days = [['היום', now.date], ['מחר', addDays(now.date, 1)], ['בלי תאריך', '']].map(([name, value]) => {
    const button = h('button', { type: 'button', class: 'chip', onclick() { date.value = value; if (!value) time.value = ''; showDay(); } }, name);
    return { button, value };
  });
  function showDay() {
    if (!date.value) time.value = '';
    days.forEach((d) => d.button.setAttribute('aria-pressed', String(d.value === date.value)));
  }
  showDay();

  async function submit(e) {
    e.preventDefault();
    error.textContent = '';
    if (!title.value.trim()) {
      error.textContent = 'צריך לכתוב מה לעשות.';
      return title.focus();
    }
    save.disabled = true;
    const due = date.value ? date.value + (time.value ? `T${time.value}` : '') : 'none';
    const params = { title: title.value.trim(), who, due, note: note.value.trim() || 'none' };
    const ok = await (task ? change('edit_task', { id: task.id, ...params }) : change('add_task', params));
    save.disabled = false;
    if (ok) go('#/tasks');
  }

  return {
    el: h('div', { class: 'page narrow' },
      h('div', { class: 'title-row' }, h('h1', null, task ? 'עריכת משימה' : 'משימה חדשה'),
        h('a', { class: 'icon-button', href: '#/tasks', 'aria-label': 'סגירה בלי לשמור' }, icon('close', 24))),
      h('form', { class: 'form', onsubmit: submit },
        h('div', { class: 'field' }, h('label', { for: 'title' }, 'מה צריך לעשות?'), title),
        h('div', { class: 'field', role: 'group', 'aria-labelledby': 'who' }, h('div', { id: 'who', class: 'label' }, 'מי עושה את זה?'), h('div', { class: 'chips' }, people)),
        h('div', { class: 'field', role: 'group', 'aria-labelledby': 'due' },
          h('div', { id: 'due', class: 'label' }, 'עד מתי? ', h('span', { class: 'optional' }, '(לא חובה)')),
          h('div', { class: 'chips' }, days.map((d) => d.button)),
          h('div', { class: 'when-fields' }, h('label', null, 'תאריך', date), h('label', null, 'שעה', time))),
        h('div', { class: 'field' }, h('label', { for: 'note' }, 'הערה ', h('span', { class: 'optional' }, '(לא חובה)')), note),
        error, save),
      task && h('button', {
        type: 'button', class: 'danger',
        onclick() { change('delete_task', { id: task.id }, (d) => { d.tasks.find((t) => t.id === task.id).place = 'deleted'; }); go('#/tasks'); },
      }, icon('trash', 19), 'מחיקת המשימה')),
    refresh() {},
    ready() { if (!task) title.focus(); },
  };
}

let editing = null; // the number of the person being edited

function familyScreen() {
  const list = h('div', { class: 'card people-list' });
  const input = h('input', { type: 'text', 'aria-label': 'שם חדש', placeholder: 'שם חדש', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done' });
  editing = null;

  function member(p) {
    const edit = editing === p.id;
    const name = edit && h('input', {
      type: 'text', 'aria-label': 'שם', value: p.name, maxlength: 40, autocomplete: 'off', enterkeyhint: 'done',
      onkeydown: (e) => { if (e.key === 'Enter') finish(); },
    });
    async function finish() {
      const new_name = name.value.trim();
      if (new_name && new_name !== p.name && !await change('edit_person', { name: p.name, new_name })) return;
      editing = null;
      refresh();
    }
    return h('div', { vars: tint(p.color) },
      h('div', { class: 'member' }, h('span', { class: 'dot' }), h('span', { class: 'name' }, p.name),
        h('button', { type: 'button', class: 'plain', 'data-k': `edit-${p.id}`, 'aria-expanded': String(edit), 'aria-label': `${edit ? 'סיום עריכה' : 'עריכה'}: ${p.name}`, onclick: () => { if (edit) return finish(); editing = p.id; refresh(); } }, edit ? 'סיום' : 'עריכה')),
      edit && h('div', { class: 'member-edit' }, name,
        h('div', { class: 'colors', role: 'group', 'aria-label': 'צבע' }, Object.entries(COLORS).map(([color, [label]]) => h('button', {
          type: 'button', vars: tint(color), 'aria-label': label, 'aria-pressed': String(p.color === color), 'data-k': `color-${color}`,
          async onclick() {
            const typed = name.value.trim();
            await change('edit_person', { name: p.name, color, ...(typed && typed !== p.name && { new_name: typed }) });
          },
        }, h('span', { class: 'dot' })))),
        h('div', null,
          h('button', {
            type: 'button', class: 'danger',
            onclick() {
              if (!confirm(`להסיר את ${p.name} מהמשפחה? המשימות יעברו ל״${EVERYONE}״.`)) return;
              editing = null;
              change('delete_person', { name: p.name });
            },
          }, `הסרת ${p.name} מהמשפחה`),
          h('div', { class: 'small' }, `המשימות יעברו ל״${EVERYONE}״.`))));
  }

  return {
    el: h('div', { class: 'page narrow' }, backLink(),
      h('div', null, h('h1', null, 'בני המשפחה'), h('p', { class: 'muted' }, 'לכל אחד יש אזור משלו בדף המשימות.')),
      list,
      h('form', {
        class: 'add',
        async onsubmit(e) {
          e.preventDefault();
          const name = input.value.trim();
          if (!name) return input.focus();
          if (await change('add_person', { name })) input.value = '';
        },
      }, input, h('button', { type: 'submit', class: 'primary' }, 'הוספה')),
      h('section', { class: 'card part boxed' },
        h('h2', null, 'חיבור מכשיר נוסף'),
        h('p', null, 'מעתיקים את הקישור, שולחים אותו לבני המשפחה ופותחים אותו פעם אחת בכל מכשיר.'),
        h('button', { type: 'button', class: 'primary', onclick: () => copy(`${location.origin}${location.pathname}#key=${encodeURIComponent(key)}`, 'הקישור הועתק.') }, icon('copy', 19), 'העתקת הקישור'),
        h('p', { class: 'small' }, 'הקישור כולל את המפתח המשפחתי, ולכן שולחים אותו רק לבני המשפחה.'))),
    refresh(quiet) {
      if (quiet && editing !== null) return; // don't disturb typing
      list.replaceChildren(...(data.people.length ? data.people.map(member) : [h('div', { class: 'empty' }, 'עדיין אין כאן אף אחד. מוסיפים את השם הראשון למטה.')]));
    },
  };
}

function assistantsScreen() {
  const body = h('div', { class: 'page-part part' }, h('p', { class: 'muted' }, 'טוען…'));
  const dots = (items) => h('ul', { class: 'dots' }, items.map((i) => h('li', null, i)));
  const code = (text) => h('div', { class: 'code' }, text);
  const hide = (text) => text.replaceAll(encodeURIComponent(key), '••••••');

  function show() {
    body.replaceChildren(
      h('section', { class: 'card part boxed' },
        h('h2', null, 'חיבור עוזר חדש'),
        h('p', null, 'בוחרים את ההודעה שמתאימה לעוזר, מעתיקים ומדביקים אותה אצלו. הוא קורא לבד את כל ההוראות.'),
        help.messages.map((m) => h('div', { class: 'choice' },
          h('h3', null, m.title), h('p', null, m.about),
          h('div', { class: 'message', tabindex: 0, 'aria-label': `ההודעה ${m.title}` }, hide(m.text)),
          h('button', { type: 'button', class: 'primary', onclick: () => copy(m.text, `ההודעה ${m.title} הועתקה.`) }, icon('copy', 19), `העתקת ההודעה ${m.title}`))),
        h('p', { class: 'small' }, 'ההודעות כוללות את המפתח המשפחתי. מי שמחזיק בהן יכול לראות ולשנות הכול, ולכן שולחים אותן רק לעוזרים שלכם.')),
      h('section', { class: 'part' }, h('h2', null, 'כללים לעוזר'), dots(help.rules)),
      h('section', { class: 'part important' },
        h('h2', null, help.feedback.title), h('p', null, help.feedback.when), code(help.feedback.link), h('p', null, help.feedback.fields),
        dots(help.feedback.rules), h('p', null, `לדוגמה, ההערה ״${help.feedback.example.text}״:`), code(help.feedback.example.link)),
      h('section', { class: 'part' }, h('h2', null, 'איך כותבים קישור'), h('p', null, 'הקישור תמיד מתחיל כך, ואחריו באה הפעולה:'), code(hide(help.base)), dots(help.writing)),
      h('section', { class: 'part actions' }, h('h2', null, 'הפעולות'), help.groups.map((g) => h('div', { class: 'card' }, h('h3', null, g.name),
        h('ul', null, g.items.map((i) => h('li', null, h('b', null, i.what), i.links.map((l) => h('div', { class: 'link' }, l)), i.more && h('div', { class: 'small' }, i.more))))))),
      h('section', { class: 'part' }, h('h2', null, 'דוגמאות מלאות'), h('p', null, 'בדוגמאות כתוב KEY במקום המפתח האמיתי, כדי שלא יפעלו בטעות.'),
        help.examples.map((e) => [h('p', null, `״${e.ask}״`), code(e.link)])));
  }

  return {
    el: h('div', { class: 'page reading' }, h('div', null, backLink(), h('h1', null, 'הוראות לעוזרי AI')), body),
    refresh() {},
    async ready() {
      if (help) show();
      try {
        help = (await call('help')).help;
        show();
      } catch (e) {
        if (e instanceof WrongKey) forgetKey('המפתח הוחלף. צריך להיכנס עם המפתח החדש.');
        else if (!help) body.replaceChildren(h('p', null, 'אי אפשר לטעון את ההוראות כרגע. כדאי לבדוק את החיבור ולנסות שוב.'));
      }
    },
  };
}

function keyScreen() {
  const input = h('input', { id: 'key', type: 'text', dir: 'ltr', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  return {
    el: h('main', { class: 'page narrow center' },
      h('h1', null, 'משימות המשפחה'),
      h('form', { class: 'form', onsubmit(e) { e.preventDefault(); if (input.value.trim()) useKey(input.value.trim()); } },
        h('div', { class: 'field' }, h('label', { for: 'key' }, 'המפתח המשפחתי'), input, h('p', { class: 'small' }, 'מכניסים אותו פעם אחת, והמכשיר זוכר.')),
        trouble && h('p', { class: 'error', role: 'alert' }, trouble),
        h('button', { type: 'submit', class: 'primary' }, 'כניסה'))),
    refresh() {},
  };
}

const waitingScreen = () => ({
  el: h('main', { class: 'page narrow center' }, trouble
    ? [h('h1', null, trouble), h('p', null, 'כדאי לבדוק את האינטרנט ולנסות שוב.'), h('button', { type: 'button', class: 'primary', onclick() { trouble = ''; mount(); load(); } }, 'ניסיון נוסף')]
    : h('p', { class: 'muted' }, 'טוען…')),
  refresh() {},
});

// ---------- Moving between screens ----------

const app = document.getElementById('app');
let screen = null;

function go(hash) {
  if (location.hash === hash) mount();
  else location.hash = hash;
}

function pickScreen() {
  if (!key) return keyScreen();
  if (!data) return waitingScreen();
  const [, name, id] = location.hash.split('/');
  if (name === 'shopping') return shoppingScreen();
  if (name === 'assistants') return assistantsScreen();
  if (!locked && name === 'family') return familyScreen();
  if (!locked && name === 'task') return taskScreen(id);
  return tasksScreen();
}

function mount() {
  screen = pickScreen();
  app.replaceChildren(screen.el);
  screen.refresh();
  screen.ready?.();
}

function refresh(quiet = false) {
  if (!data || !screen) return;
  const focused = document.activeElement?.dataset?.k;
  screen.refresh(quiet);
  if (focused && document.activeElement === document.body) app.querySelector(`[data-k="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}

function useKey(value) {
  key = value;
  data = null;
  help = null;
  trouble = '';
  saved.set('key', key);
  mount();
  load();
}

/** A link that ends with #key=… connects this device. The key is then removed from the address. */
function readAddress() {
  if (!location.hash.startsWith('#key=')) return false;
  const value = decodeURIComponent(location.hash.slice(5)).trim();
  history.replaceState(null, '', `${location.pathname}#/tasks`);
  if (value) useKey(value);
  return !!value;
}

addEventListener('hashchange', () => {
  if (readAddress()) return;
  mount();
  scrollTo(0, 0);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
addEventListener('online', load);
setInterval(() => { if (!document.hidden) load(); }, 60000);

if (!readAddress()) {
  mount();
  load();
}
