'use strict';

// ─── КОНСТАНТЫ ────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'planner_tasks';
const HOUR_PX     = 64;    // высота одного часа в px, должна совпадать с --hour-height в CSS

const CATEGORIES = /** @type {const} */ (['work', 'family', 'self', 'study', 'home', 'other']);
const STATUSES   = /** @type {const} */ (['done', 'not-done']);
const VIEWS      = /** @type {const} */ (['day', 'week', 'month']);

const CATEGORY_LABELS = {
  work: 'Работа', family: 'Семья', self: 'Я',
  study: 'Обучение', home: 'Дом', other: 'Другое',
};

// Длина окружности кольца диаграммы (r=70, совпадает с SVG-атрибутом)
const CIRCUMFERENCE = 2 * Math.PI * 70;

// ─── СОСТОЯНИЕ ────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} Task
 * @property {string}           id
 * @property {string}           title
 * @property {string}           date       — YYYY-MM-DD
 * @property {'timed'|'simple'} type
 * @property {string|null}      startTime  — HH:MM или null
 * @property {string|null}      endTime    — HH:MM или null
 * @property {'work'|'family'|'self'|'study'|'home'|'other'} category
 * @property {'done'|'not-done'} status
 * @property {string}           createdAt  — ISO-строка
 */

const state = {
  /** @type {Task[]} */
  tasks:          [],
  selectedDate:   getTodayDate(),   // вызывается до объявления, но hoisting работает
  view:           'day',
  filterCategory: '',
  filterStatus:   '',
  calendarDate:   getTodayDate(),   // текущий период в представлениях «неделя» / «месяц»
};

// ─── УТИЛИТЫ: ДАТЫ И ID ───────────────────────────────────────────────────────

/** @returns {string} YYYY-MM-DD */
function getTodayDate() {
  return formatDate(new Date());
}

/** @param {Date} date @returns {string} YYYY-MM-DD */
function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** @returns {string} */
function generateId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Прибавляет n дней к дате-строке YYYY-MM-DD.
 * @param {string} dateStr @param {number} n @returns {string}
 */
function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return formatDate(d);
}

/**
 * Прибавляет n месяцев к дате-строке YYYY-MM-DD.
 * @param {string} dateStr @param {number} n @returns {string}
 */
function addMonths(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() + n);
  return formatDate(d);
}

/**
 * Возвращает понедельник недели, содержащей указанную дату.
 * @param {string} dateStr @returns {string}
 */
function getWeekStart(dateStr) {
  const d   = new Date(dateStr + 'T00:00:00');
  const dow = d.getDay();                      // 0=Вс, 1=Пн, …, 6=Сб
  d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow));
  return formatDate(d);
}

// ─── УТИЛИТЫ: ВАЛИДАЦИЯ ───────────────────────────────────────────────────────

/** @param {unknown} v @returns {boolean} */
function isValidCategory(v) { return CATEGORIES.includes(/** @type {any} */ (v)); }

/** @param {unknown} v @returns {boolean} */
function isValidStatus(v) { return STATUSES.includes(/** @type {any} */ (v)); }

/**
 * @param {string|null|undefined} start
 * @param {string|null|undefined} end
 * @returns {'timed'|'simple'}
 */
function resolveTaskType(start, end) { return (start && end) ? 'timed' : 'simple'; }

/** @param {unknown} obj @returns {obj is Task} */
function isValidTask(obj) {
  if (!obj || typeof obj !== 'object') return false;
  const t = /** @type {Record<string,unknown>} */ (obj);
  return (
    typeof t.id        === 'string' && t.id.length > 0 &&
    typeof t.title     === 'string' && t.title.length > 0 &&
    typeof t.date      === 'string' &&
    (t.type === 'timed' || t.type === 'simple') &&
    (t.startTime === null || typeof t.startTime === 'string') &&
    (t.endTime   === null || typeof t.endTime   === 'string') &&
    isValidCategory(t.category) &&
    isValidStatus(t.status) &&
    typeof t.createdAt === 'string'
  );
}

// ─── УТИЛИТЫ: БЕЗОПАСНОСТЬ ────────────────────────────────────────────────────

/** Экранирует спецсимволы HTML перед вставкой в innerHTML. */
function escHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── LOCALSTORAGE ─────────────────────────────────────────────────────────────

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidTask);
  } catch {
    return [];
  }
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
  } catch (err) {
    console.warn('[planner] localStorage недоступен:', err);
  }
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

/**
 * @param {{ title:string, date:string, startTime?:string|null,
 *           endTime?:string|null, category:string }} params
 * @returns {Task}
 */
function createTask({ title, date, startTime = null, endTime = null, category }) {
  const st = startTime || null;
  const et = endTime   || null;
  return {
    id:        generateId(),
    title:     title.trim(),
    date,
    type:      resolveTaskType(st, et),
    startTime: st,
    endTime:   et,
    category:  isValidCategory(category) ? category : 'other',
    status:    'not-done',
    createdAt: new Date().toISOString(),
  };
}

/** @returns {Task} */
function addTask(params) {
  const task = createTask(params);
  state.tasks.push(task);
  saveTasks();
  return task;
}

/** @param {string} id @returns {Task|null} */
function toggleTaskStatus(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return null;
  task.status = task.status === 'done' ? 'not-done' : 'done';
  saveTasks();
  return task;
}

/** @param {string} id @returns {boolean} */
function deleteTask(id) {
  const idx = state.tasks.findIndex(t => t.id === id);
  if (idx === -1) return false;
  state.tasks.splice(idx, 1);
  saveTasks();
  return true;
}

// ─── ВЫБОРКИ ──────────────────────────────────────────────────────────────────

/** @param {string} date @returns {Task[]} */
function getTasksForDate(date) {
  return state.tasks.filter(t => {
    if (t.date !== date) return false;
    if (state.filterCategory && t.category !== state.filterCategory) return false;
    if (state.filterStatus   && t.status   !== state.filterStatus)   return false;
    return true;
  });
}

/** Задачи выбранного дня, sorted: сначала временны́е по start, потом простые. */
function getSelectedDateTasks() {
  return getTasksForDate(state.selectedDate).sort((a, b) => {
    if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
    if (a.startTime) return -1;
    if (b.startTime) return 1;
    return 0;
  });
}

/**
 * Невыполненные задачи указанной даты.
 * Фильтры состояния НЕ применяются — эти блоки всегда показывают все not-done.
 * @param {string} date
 * @returns {Task[]}
 */
function getNotDoneTasksForDate(date) {
  return state.tasks.filter(t => t.date === date && t.status === 'not-done');
}

/**
 * Исправляет некорректные статусы в массиве задач.
 * Задача с отсутствующим или неизвестным статусом получает 'not-done'.
 * Вызывается однократно при загрузке, до первого рендера.
 */
function sanitizeTaskStatuses() {
  let dirty = false;
  state.tasks.forEach(t => {
    if (!isValidStatus(t.status)) {
      t.status = 'not-done';
      dirty = true;
    }
  });
  if (dirty) saveTasks();
}

// ─── РЕНДЕР: HTML-ШАБЛОНЫ ────────────────────────────────────────────────────

/**
 * Возвращает HTML-строку карточки задачи для списка (без времени).
 * @param {Task} task
 */
function makeCardHTML(task) {
  const isDone     = task.status === 'done';
  const statusCls  = isDone ? 'task-card--done' : 'task-card--undone';
  const checkLabel = isDone ? 'Отметить невыполненной' : 'Отметить выполненной';
  const catLabel   = CATEGORY_LABELS[task.category] || task.category;
  const timePart   = (task.startTime && task.endTime)
    ? `<span class="task-card__time">${escHtml(task.startTime)} – ${escHtml(task.endTime)}</span>`
    : '';

  return `<article class="task-card ${statusCls}"
            data-id="${escHtml(task.id)}" data-category="${escHtml(task.category)}">
    <button class="task-card__check" data-action="toggle"
            aria-label="${escHtml(checkLabel)}" type="button"></button>
    <div class="task-card__body">
      <span class="task-card__title">${escHtml(task.title)}</span>
      <div class="task-card__meta">
        <span class="category-badge category-badge--${escHtml(task.category)}">${escHtml(catLabel)}</span>
        ${timePart}
      </div>
    </div>
    <button class="task-card__del btn btn--ghost" data-action="delete"
            aria-label="Удалить задачу" type="button">✕</button>
  </article>`;
}

/**
 * Возвращает HTML-строку карточки задачи, позиционированной на временно́й шкале.
 * @param {Task} task
 */
function makeTimedCardHTML(task) {
  if (!task.startTime || !task.endTime) return '';

  const [sh, sm] = task.startTime.split(':').map(Number);
  const [eh, em] = task.endTime.split(':').map(Number);
  const topPx    = (sh * 60 + sm) * (HOUR_PX / 60);
  const heightPx = Math.max(28, ((eh * 60 + em) - (sh * 60 + sm)) * (HOUR_PX / 60));
  const isDone   = task.status === 'done';
  const statusCls = isDone ? 'task-card--done' : 'task-card--undone';

  const catLabel  = CATEGORY_LABELS[task.category] || task.category;
  const showMeta  = heightPx >= 44;   // категория и время помещаются только в достаточно высокой карточке

  return `<article class="task-card task-card--timed ${statusCls}"
            role="listitem"
            data-id="${escHtml(task.id)}" data-category="${escHtml(task.category)}"
            style="top:${topPx}px;height:${heightPx}px">
    <button class="task-card__check" data-action="toggle"
            aria-label="${isDone ? 'Отметить невыполненной' : 'Отметить выполненной'}"
            type="button"></button>
    <div class="task-card__body">
      <span class="task-card__title">${escHtml(task.title)}</span>
      ${showMeta ? `<div class="task-card__meta">
        <span class="category-badge category-badge--${escHtml(task.category)}">${escHtml(catLabel)}</span>
        <span class="task-card__time">${escHtml(task.startTime)} – ${escHtml(task.endTime)}</span>
      </div>` : `<span class="task-card__time task-card__time--inline">${escHtml(task.startTime)} – ${escHtml(task.endTime)}</span>`}
    </div>
    <button class="task-card__del btn btn--ghost" data-action="delete"
            aria-label="Удалить задачу" type="button">✕</button>
  </article>`;
}

/** HTML-строка индикатора текущего времени. */
function makeNowLineHTML() {
  if (state.selectedDate !== getTodayDate()) return '';
  const now    = new Date();
  const topPx  = (now.getHours() * 60 + now.getMinutes()) * (HOUR_PX / 60);
  return `<div class="timeline__now" style="top:${topPx}px" aria-hidden="true"></div>`;
}

// ─── РЕНДЕР: ВРЕМЕННА́Я ШКАЛА ─────────────────────────────────────────────────

function renderTimeline() {
  const scale = document.getElementById('timelineScale');
  const slots = document.getElementById('timelineSlots');
  if (!scale || !slots) return;

  // Шкала часов строится один раз
  if (!scale.children.length) {
    let html = '';
    for (let h = 0; h < 24; h++) {
      html += `<li class="timeline__hour" data-hour="${h}">
                 <span class="timeline__hour-label">${String(h).padStart(2, '0')}:00</span>
               </li>`;
    }
    scale.innerHTML = html;
  }

  // Заголовок шкалы — дата выбранного дня
  const titleEl = document.getElementById('timelineTitle');
  if (titleEl) {
    const d = new Date(state.selectedDate + 'T00:00:00');
    const days   = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
    const months = ['января','февраля','марта','апреля','мая','июня',
                    'июля','августа','сентября','октября','ноября','декабря'];
    titleEl.textContent = `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`;
  }

  // Временны́е задачи + линия "сейчас" + заглушка если пусто
  const timedTasks = getSelectedDateTasks().filter(t => t.type === 'timed');
  const emptyHTML  = timedTasks.length === 0
    ? '<p class="timeline__empty empty-hint">Нет временных задач на этот день</p>'
    : '';

  slots.innerHTML = timedTasks.map(makeTimedCardHTML).join('') + makeNowLineHTML() + emptyHTML;
}

// ─── РЕНДЕР: СПИСОК ЗАДАЧ БЕЗ ВРЕМЕНИ ────────────────────────────────────────

function renderUntimedList() {
  const list      = document.getElementById('untimedList');
  const emptyHint = document.getElementById('untimedEmpty');
  if (!list) return;

  const tasks = getSelectedDateTasks().filter(t => t.type === 'simple');
  list.innerHTML  = tasks.map(makeCardHTML).join('');

  if (emptyHint) emptyHint.hidden = tasks.length > 0;
}

// ─── РЕНДЕР: НЕВЫПОЛНЕННЫЕ ЗАДАЧИ ────────────────────────────────────────────

/**
 * Отрисовывает блок «Не выполнено сегодня» — not-done задачи выбранной даты.
 * Тот же набор, что и rescheduleList; оба блока — разные представления одних данных.
 */
function renderFailedTodayList() {
  const list  = document.getElementById('failedTodayList');
  const empty = document.getElementById('failedTodayEmpty');
  if (!list) return;

  const tasks = getTasksForDate(state.selectedDate).filter(t => t.status === 'not-done');
  list.innerHTML = tasks.map(makeCardHTML).join('');
  if (empty) empty.hidden = tasks.length > 0;

  updateBlockCount('failedToday', tasks.length);
}

/**
 * Отрисовывает блок «Выполнено сегодня» — done-задачи выбранной даты.
 */
function renderRescheduleList() {
  const list  = document.getElementById('rescheduleList');
  const empty = document.getElementById('rescheduleEmpty');
  if (!list) return;

  const tasks = getTasksForDate(state.selectedDate).filter(t => t.status === 'done');
  list.innerHTML = tasks.map(makeCardHTML).join('');
  if (empty) empty.hidden = tasks.length > 0;

  updateBlockCount('reschedule', tasks.length);
}

/**
 * Обновляет счётчик задач в заголовке карточки-блока.
 * Ищет или создаёт <span class="card__count"> внутри заголовка секции.
 * @param {string} sectionId  — id секции (.card)
 * @param {number} count
 */
function updateBlockCount(sectionId, count) {
  const section = document.getElementById(sectionId);
  if (!section) return;
  const titleEl = section.querySelector('.card__title');
  if (!titleEl) return;

  let badge = titleEl.querySelector('.card__count');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'card__count';
    titleEl.appendChild(badge);
  }
  badge.textContent = String(count);
  badge.classList.toggle('card__count--zero', count === 0);
}

// ─── АНАЛИТИКА: РАСЧЁТ ────────────────────────────────────────────────────────

/**
 * Вычисляет аналитику по задачам указанной даты.
 * UI-фильтры НЕ применяются — аналитика всегда по полным данным дня.
 * В расчёт времени идут только timed + done задачи.
 * @param {string} date
 * @returns {{ total: number, done: number, undone: number,
 *             minutesByCategory: Record<string,number>, totalMinutes: number }}
 */
function calcAnalytics(date) {
  const allTasks = state.tasks.filter(t => t.date === date);
  const total    = allTasks.length;
  const done     = allTasks.filter(t => t.status === 'done').length;

  /** @type {Record<string, number>} */
  const minutesByCategory = {};
  CATEGORIES.forEach(cat => { minutesByCategory[cat] = 0; });

  let totalMinutes = 0;
  allTasks.forEach(t => {
    if (t.type !== 'timed' || t.status !== 'done') return;
    if (!t.startTime || !t.endTime) return;
    const [sh, sm] = t.startTime.split(':').map(Number);
    const [eh, em] = t.endTime.split(':').map(Number);
    const mins = (eh * 60 + em) - (sh * 60 + sm);
    if (mins > 0) {
      minutesByCategory[t.category] += mins;
      totalMinutes += mins;
    }
  });

  return { total, done, undone: total - done, minutesByCategory, totalMinutes };
}

/**
 * Форматирует минуты в читаемую строку: "1ч 30м", "45м", "2ч".
 * @param {number} mins
 * @returns {string}
 */
function formatMinutes(mins) {
  if (mins === 0) return '0м';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}м`;
  if (m === 0) return `${h}ч`;
  return `${h}ч ${m}м`;
}

// ─── АНАЛИТИКА: СЧЁТЧИКИ ──────────────────────────────────────────────────────

function renderCounters() {
  const { total, done, undone } = calcAnalytics(state.selectedDate);
  const totalEl  = document.getElementById('counterTotal');
  const doneEl   = document.getElementById('counterDone');
  const undoneEl = document.getElementById('counterUndone');
  if (totalEl)  totalEl.textContent  = String(total);
  if (doneEl)   doneEl.textContent   = String(done);
  if (undoneEl) undoneEl.textContent = String(undone);
}

// ─── АНАЛИТИКА: ЧАСЫ ПО КАТЕГОРИЯМ ───────────────────────────────────────────

function renderHoursList() {
  const { minutesByCategory } = calcAnalytics(state.selectedDate);
  const idMap = {
    work: 'hoursWork', family: 'hoursFamily', self: 'hoursSelf',
    study: 'hoursStudy', home: 'hoursHome', other: 'hoursOther',
  };
  CATEGORIES.forEach(cat => {
    const el = document.getElementById(idMap[cat]);
    if (el) el.textContent = formatMinutes(minutesByCategory[cat]);
  });
}

// ─── АНАЛИТИКА: SVG-КОЛЬЦЕВАЯ ДИАГРАММА ──────────────────────────────────────

function renderDonutChart() {
  const svg       = document.getElementById('donutChart');
  const centerVal = document.getElementById('donutCenterValue');
  const centerTxt = document.getElementById('donutCenterText');
  const legend    = document.getElementById('donutLegend');
  if (!svg || !centerVal || !centerTxt || !legend) return;

  // Удаляем старые сегменты, оставляем фоновое кольцо (.donut-chart__track)
  svg.querySelectorAll('.donut-chart__segment').forEach(el => el.remove());

  const { minutesByCategory, totalMinutes } = calcAnalytics(state.selectedDate);

  // Пустое состояние — нет завершённых временны́х задач
  if (totalMinutes === 0) {
    centerVal.textContent = '—';
    centerTxt.textContent = 'нет данных';
    legend.innerHTML = CATEGORIES.map(cat =>
      `<li class="donut-legend__item donut-legend__item--empty">
        <span class="donut-legend__dot" style="background:var(--cat-${cat})"></span>
        <span class="donut-legend__name">${escHtml(CATEGORY_LABELS[cat])}</span>
        <span class="donut-legend__pct">—</span>
      </li>`
    ).join('');
    return;
  }

  // Рисуем сегменты.
  // SVG имеет CSS-трансформацию rotate(-90deg) — начало отсчёта сверху.
  // Каждый сегмент — дуга, позиционируемая SVG-атрибутом transform="rotate(deg, 100, 100)".
  const NS = 'http://www.w3.org/2000/svg';
  let accDeg = 0;

  CATEGORIES.forEach(cat => {
    const mins = minutesByCategory[cat];
    if (mins === 0) return;

    const fraction  = mins / totalMinutes;
    const segLen    = fraction * CIRCUMFERENCE;
    const circle    = document.createElementNS(NS, 'circle');

    circle.setAttribute('class', 'donut-chart__segment');
    circle.setAttribute('data-category', cat);
    circle.setAttribute('cx', '100');
    circle.setAttribute('cy', '100');
    circle.setAttribute('r', '70');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke-width', '34');
    circle.setAttribute('stroke-linecap', 'butt');
    circle.setAttribute('stroke-dasharray',
      `${segLen.toFixed(3)} ${(CIRCUMFERENCE - segLen).toFixed(3)}`);
    circle.setAttribute('stroke-dashoffset', '0');
    circle.setAttribute('transform', `rotate(${accDeg.toFixed(3)}, 100, 100)`);
    circle.style.stroke = `var(--cat-${cat})`;

    svg.appendChild(circle);
    accDeg += fraction * 360;
  });

  // Подпись в центре кольца
  centerVal.textContent = formatMinutes(totalMinutes);
  centerTxt.textContent = 'занято';

  // Легенда
  legend.innerHTML = CATEGORIES.map(cat => {
    const mins  = minutesByCategory[cat];
    const pct   = Math.round(mins / totalMinutes * 100);
    const empty = mins === 0 ? ' donut-legend__item--empty' : '';
    return `<li class="donut-legend__item${empty}">
      <span class="donut-legend__dot" style="background:var(--cat-${cat})"></span>
      <span class="donut-legend__name">${escHtml(CATEGORY_LABELS[cat])}</span>
      <span class="donut-legend__pct">${pct > 0 ? pct + '%' : '—'}</span>
    </li>`;
  }).join('');
}

// ─── АНАЛИТИКА: ОБЩИЙ РЕНДЕР ──────────────────────────────────────────────────

function renderAnalytics() {
  renderCounters();
  renderHoursList();
  renderDonutChart();
}

// ─── РЕНДЕР: ПОЛНЫЙ ПЕРЕРИСОВ ─────────────────────────────────────────────────

function renderAll() {
  renderUntimedList();
  renderTimeline();
  renderFailedTodayList();
  renderRescheduleList();
  renderAnalytics();
}

/**
 * Прокручивает временну́ю шкалу к текущему часу (−1ч для контекста).
 * Для дат, отличных от сегодня, прокручивает к 08:00.
 * Вызывается один раз при загрузке.
 */
function scrollToCurrentTime() {
  const slots = document.getElementById('timelineSlots');
  const scale = document.getElementById('timelineScale');
  if (!slots) return;

  const targetHour = state.selectedDate === getTodayDate()
    ? Math.max(0, new Date().getHours() - 1)
    : 8;

  const top = targetHour * HOUR_PX;
  slots.scrollTop = top;
  if (scale) scale.scrollTop = top;
}

// ─── ОБРАБОТЧИКИ КЛИКОВ НА КАРТОЧКАХ (делегирование) ─────────────────────────

/** @param {Event} e */
function handleTaskListClick(e) {
  const btn = /** @type {HTMLElement} */ (e.target);

  if (btn.matches('[data-action="toggle"]')) {
    const card = btn.closest('[data-id]');
    if (!card) return;
    const id = /** @type {HTMLElement} */ (card).dataset.id;
    if (id) { toggleTaskStatus(id); renderAll(); }
    return;
  }

  if (btn.matches('[data-action="delete"]')) {
    const card = btn.closest('[data-id]');
    if (!card) return;
    const id = /** @type {HTMLElement} */ (card).dataset.id;
    if (id) { deleteTask(id); renderAll(); }
  }
}

// ─── МОДАЛЬНОЕ ОКНО ───────────────────────────────────────────────────────────

/** @param {string} [prefillTitle] */
function openModal(prefillTitle = '') {
  const overlay = document.getElementById('modalOverlay');
  if (!overlay) return;

  // Устанавливаем дату = выбранная дата
  const dateInput = /** @type {HTMLInputElement|null} */ (document.getElementById('taskDate'));
  if (dateInput) dateInput.value = state.selectedDate;

  // Предзаполняем название, если передано
  const titleInput = /** @type {HTMLInputElement|null} */ (document.getElementById('taskTitle'));
  if (titleInput && prefillTitle) titleInput.value = prefillTitle;

  clearFormErrors();
  overlay.hidden = false;
  titleInput?.focus();
}

function closeModal() {
  const overlay = document.getElementById('modalOverlay');
  if (!overlay) return;
  overlay.hidden = true;
  resetForm();
}

function resetForm() {
  const form = /** @type {HTMLFormElement|null} */ (document.getElementById('taskForm'));
  form?.reset();
  clearFormErrors();
}

// ─── ФОРМА: ВАЛИДАЦИЯ ─────────────────────────────────────────────────────────

/**
 * @returns {{ valid: boolean, errors: Record<string,string> }}
 */
function validateTaskForm() {
  const get = /** @param {string} id */ (id) =>
    /** @type {HTMLInputElement|HTMLSelectElement|null} */ (document.getElementById(id));

  const title     = get('taskTitle')?.value.trim()    ?? '';
  const date      = get('taskDate')?.value            ?? '';
  const category  = get('taskCategory')?.value        ?? '';
  const startTime = get('taskTimeStart')?.value       ?? '';
  const endTime   = get('taskTimeEnd')?.value         ?? '';

  /** @type {Record<string,string>} */
  const errors = {};

  if (!title)                          errors.title    = 'Введите название задачи';
  if (!date)                           errors.date     = 'Выберите дату';
  if (!category || !isValidCategory(category))
                                       errors.category = 'Выберите категорию';
  if (startTime && !endTime)           errors.time     = 'Укажите время окончания';
  if (!startTime && endTime)           errors.time     = 'Укажите время начала';
  if (startTime && endTime && endTime <= startTime)
                                       errors.time     = 'Время окончания должно быть позже начала';

  return { valid: Object.keys(errors).length === 0, errors };
}

/** @param {Record<string,string>} errors */
function showFormErrors(errors) {
  const map = {
    title:    'taskTitleError',
    date:     'taskDateError',
    category: 'taskCategoryError',
    time:     'taskTimeError',
  };
  for (const [field, elId] of Object.entries(map)) {
    const el = document.getElementById(elId);
    if (!el) continue;
    if (errors[field]) { el.textContent = errors[field]; el.hidden = false; }
    else               { el.hidden = true; }
  }
}

function clearFormErrors() {
  ['taskTitleError','taskDateError','taskCategoryError','taskTimeError'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  });
}

// ─── ФОРМА: ОТПРАВКА ─────────────────────────────────────────────────────────

/** @param {Event} e */
function handleFormSubmit(e) {
  e.preventDefault();

  const { valid, errors } = validateTaskForm();
  if (!valid) { showFormErrors(errors); return; }

  const get = /** @param {string} id */ (id) =>
    /** @type {HTMLInputElement|HTMLSelectElement|null} */ (document.getElementById(id));

  addTask({
    title:     get('taskTitle')?.value.trim()    ?? '',
    date:      get('taskDate')?.value            ?? state.selectedDate,
    startTime: get('taskTimeStart')?.value       || null,
    endTime:   get('taskTimeEnd')?.value         || null,
    category:  get('taskCategory')?.value        ?? 'other',
  });

  closeModal();
  renderAll();
}

// ─── БЫСТРЫЙ ВВОД: ПАРСИНГ ───────────────────────────────────────────────────

/** Маппинг русских названий категорий → значение для модели. */
const CATEGORY_ALIASES = {
  'работа':   'work',
  'семья':    'family',
  'я':        'self',
  'обучение': 'study',
  'дом':      'home',
  'другое':   'other',
};

/**
 * Проверяет, что строка "H:MM" или "HH:MM" — корректное время суток.
 * @param {string} t
 */
function isValidTime(t) {
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return false;
  const h = Number(m[1]), min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

/**
 * Дополняет часы нулём: "9:05" → "09:05".
 * @param {string} t
 */
function normalizeTime(t) {
  const [h, m] = t.split(':');
  return `${String(Number(h)).padStart(2, '0')}:${m}`;
}

/**
 * Разбирает строку быстрого ввода в параметры задачи.
 *
 * Поддерживаемые форматы:
 *   "HH:MM-HH:MM название / категория"  → timed
 *   "название / категория"              → simple
 *
 * @param {string} raw
 * @returns {{ title:string, category:string, startTime:string|null, endTime:string|null }|null}
 *   null — если строка не соответствует ни одному формату или содержит ошибки.
 */
function parseQuickInput(raw) {
  const input = raw.trim();
  if (!input) return null;

  // Категория всегда после последнего «/»
  const slashIdx = input.lastIndexOf('/');
  if (slashIdx === -1) return null;

  const catAlias = input.slice(slashIdx + 1).trim().toLowerCase();
  const category = CATEGORY_ALIASES[catAlias];
  if (!category) return null;

  const body = input.slice(0, slashIdx).trim();
  if (!body) return null;

  // Проверяем формат временно́й задачи: "HH:MM-HH:MM название"
  const timedRe = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\s+(.+)$/;
  const timedMatch = body.match(timedRe);

  if (timedMatch) {
    const [, rawStart, rawEnd, titleRaw] = timedMatch;

    if (!isValidTime(rawStart)) return null;
    if (!isValidTime(rawEnd))   return null;

    const startTime = normalizeTime(rawStart);
    const endTime   = normalizeTime(rawEnd);

    if (endTime <= startTime) return null;

    const title = titleRaw.trim();
    if (!title) return null;

    return { title, category, startTime, endTime };
  }

  // Иначе — обычная задача: всё, что до «/», это название
  const title = body.trim();
  if (!title) return null;

  return { title, category, startTime: null, endTime: null };
}

/**
 * Мигает красной рамкой на поле ввода — визуальная ошибка парсинга.
 * @param {HTMLInputElement} el
 */
function flashInputError(el) {
  el.classList.add('quick-input__field--error');
  el.addEventListener('animationend', () => {
    el.classList.remove('quick-input__field--error');
  }, { once: true });
}

// ─── ШАПКА: ДАТА ─────────────────────────────────────────────────────────────

/** Обновляет дату в шапке по state.selectedDate. */
function renderDateHeader() {
  const el = document.getElementById('currentDate');
  if (!el) return;
  const d      = new Date(state.selectedDate + 'T00:00:00');
  const days   = ['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
  const months = ['января','февраля','марта','апреля','мая','июня',
                  'июля','августа','сентября','октября','ноября','декабря'];
  el.textContent = `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

// ─── ПРЕДСТАВЛЕНИЕ: НЕДЕЛЯ ────────────────────────────────────────────────────

function renderWeekView() {
  const calView = document.getElementById('calendarView');
  if (!calView) return;

  const weekStart  = getWeekStart(state.calendarDate);
  const today      = getTodayDate();
  const dayAbbr    = ['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'];
  const monthShort = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
  const monthGen   = ['января','февраля','марта','апреля','мая','июня',
                      'июля','августа','сентября','октября','ноября','декабря'];

  const d0 = new Date(weekStart + 'T00:00:00');
  const d6 = new Date(addDays(weekStart, 6) + 'T00:00:00');
  const periodLabel = d0.getMonth() === d6.getMonth()
    ? `${d0.getDate()} – ${d6.getDate()} ${monthGen[d6.getMonth()]} ${d6.getFullYear()}`
    : `${d0.getDate()} ${monthShort[d0.getMonth()]} – ${d6.getDate()} ${monthGen[d6.getMonth()]} ${d6.getFullYear()}`;

  let daysHtml = '';
  for (let i = 0; i < 7; i++) {
    const dateStr    = addDays(weekStart, i);
    const date       = new Date(dateStr + 'T00:00:00');
    const isToday    = dateStr === today;
    const isSelected = dateStr === state.selectedDate;
    const dayTasks   = state.tasks.filter(t => t.date === dateStr);
    const doneCount  = dayTasks.filter(t => t.status === 'done').length;

    let cls = 'week-day';
    if (isToday)    cls += ' week-day--today';
    if (isSelected) cls += ' week-day--selected';

    const countBadge = dayTasks.length > 0
      ? `<span class="week-day__count">${doneCount}/${dayTasks.length}</span>`
      : '';

    const maxShow  = 4;
    const visible  = dayTasks.slice(0, maxShow);
    const overflow = dayTasks.length - maxShow;
    const tasksHtml = visible.map(t => {
      const title = t.title.length > 24 ? t.title.slice(0, 24) + '…' : t.title;
      const done  = t.status === 'done' ? ' week-day__task--done' : '';
      return `<div class="week-day__task week-task--${escHtml(t.category)}${done}">${escHtml(title)}</div>`;
    }).join('');
    const moreHtml = overflow > 0 ? `<div class="week-day__more">+ ещё ${overflow}</div>` : '';

    daysHtml += `<button class="${cls}" type="button" data-date="${escHtml(dateStr)}">
      <div class="week-day__header">
        <span class="week-day__abbr">${dayAbbr[i]}</span>
        <span class="week-day__date">${date.getDate()} ${monthShort[date.getMonth()]}</span>
        ${countBadge}
      </div>
      <div class="week-day__tasks">${tasksHtml}${moreHtml}</div>
    </button>`;
  }

  calView.innerHTML = `
    <div class="calendar-nav">
      <button class="btn btn--secondary" type="button" data-cal-dir="-1">‹ НАЗАД</button>
      <span class="calendar-nav__period">${escHtml(periodLabel)}</span>
      <button class="btn btn--secondary" type="button" data-cal-dir="1">ВПЕРЁД ›</button>
    </div>
    <div class="week-grid">${daysHtml}</div>`;
}

// ─── ПРЕДСТАВЛЕНИЕ: МЕСЯЦ ─────────────────────────────────────────────────────

function renderMonthView() {
  const calView = document.getElementById('calendarView');
  if (!calView) return;

  const today  = getTodayDate();
  const d      = new Date(state.calendarDate + 'T00:00:00');
  const year   = d.getFullYear();
  const month  = d.getMonth();

  const monthFull = ['Январь','Февраль','Март','Апрель','Май','Июнь',
                     'Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
  const dayAbbr   = ['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'];

  // Первый день сетки — понедельник недели, содержащей 1-е число месяца
  const firstOfMonth = new Date(year, month, 1);
  const startOffset  = firstOfMonth.getDay() === 0 ? -6 : 1 - firstOfMonth.getDay();
  const gridStart    = new Date(year, month, 1 + startOffset);

  // 42 клетки (6 недель) — достаточно для любого месяца
  const cells = [];
  const cur   = new Date(gridStart);
  for (let i = 0; i < 42; i++) {
    cells.push({ dateStr: formatDate(cur), num: cur.getDate(), inMonth: cur.getMonth() === month });
    cur.setDate(cur.getDate() + 1);
  }
  // Если последние 7 клеток — всё следующий месяц, обрезаем до 35
  const show = cells.slice(35).every(c => !c.inMonth) ? cells.slice(0, 35) : cells;

  const headersHtml = dayAbbr.map(a => `<div class="month-grid__header">${a}</div>`).join('');

  const cellsHtml = show.map(cell => {
    const isToday    = cell.dateStr === today;
    const isSelected = cell.dateStr === state.selectedDate;
    const tasks      = state.tasks.filter(t => t.date === cell.dateStr);

    let cls = 'month-cell';
    if (!cell.inMonth)  cls += ' month-cell--other-month';
    if (isToday)        cls += ' month-cell--today';
    if (isSelected)     cls += ' month-cell--selected';

    const dots = tasks.slice(0, 4).map(t =>
      `<span class="month-cell__dot month-dot--${escHtml(t.category)}${t.status === 'done' ? ' month-dot--done' : ''}"></span>`
    ).join('');
    const dotsHtml   = tasks.length > 0 ? `<div class="month-cell__indicators">${dots}</div>` : '';
    const countHtml  = tasks.length > 4 ? `<span class="month-cell__count">+${tasks.length - 4}</span>` : '';

    return `<button class="${cls}" type="button" data-date="${escHtml(cell.dateStr)}">
      <span class="month-cell__num">${cell.num}</span>
      ${dotsHtml}${countHtml}
    </button>`;
  }).join('');

  calView.innerHTML = `
    <div class="calendar-nav">
      <button class="btn btn--secondary" type="button" data-cal-dir="-1">‹ НАЗАД</button>
      <span class="calendar-nav__period">${escHtml(monthFull[month] + ' ' + year)}</span>
      <button class="btn btn--secondary" type="button" data-cal-dir="1">ВПЕРЁД ›</button>
    </div>
    <div class="month-grid">${headersHtml}${cellsHtml}</div>`;
}

// ─── ПЕРЕКЛЮЧЕНИЕ ПРЕДСТАВЛЕНИЯ ───────────────────────────────────────────────

function renderCalendarView() {
  if (state.view === 'week')       renderWeekView();
  else if (state.view === 'month') renderMonthView();
}

/**
 * Переключает представление день / неделя / месяц.
 * @param {string} view
 */
function setView(view) {
  if (!VIEWS.includes(/** @type {any} */ (view))) return;

  const wasDay  = state.view === 'day';
  state.view    = /** @type {any} */ (view);
  const isDay   = view === 'day';

  // При переходе в календарный режим синхронизируем calendarDate с выбранной датой
  if (wasDay && !isDay) state.calendarDate = state.selectedDate;

  // Переключаем активную кнопку
  document.querySelectorAll('.view-switcher__btn').forEach(btn => {
    const active = /** @type {HTMLElement} */ (btn).dataset.view === view;
    btn.classList.toggle('view-switcher__btn--active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  // Показываем нужные панели
  ['sidebarLeft', 'timeline', 'sidebarRight'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.hidden = !isDay;
  });
  const calView = document.getElementById('calendarView');
  if (calView) calView.hidden = isDay;

  renderDateHeader();
  if (isDay) renderAll();
  else       renderCalendarView();
}

// ─── ИНИЦИАЛИЗАЦИЯ ────────────────────────────────────────────────────────────

function init() {
  state.tasks        = loadTasks();
  state.selectedDate = getTodayDate();
  state.calendarDate = getTodayDate();
  sanitizeTaskStatuses();   // исправляет невалидные статусы, если они попали в localStorage

  // Дата в шапке
  renderDateHeader();

  // Переключатель режимов
  document.getElementById('viewSwitcher')?.addEventListener('click', e => {
    const btn = /** @type {HTMLElement} */ (e.target);
    if (!btn.matches('.view-switcher__btn')) return;
    const view = btn.dataset.view;
    if (view) setView(view);
  });

  // Клики в представлениях «Неделя» и «Месяц»
  document.getElementById('calendarView')?.addEventListener('click', e => {
    const target = /** @type {HTMLElement} */ (e.target);

    const dayBtn = target.closest('[data-date]');
    if (dayBtn) {
      const date = /** @type {HTMLElement} */ (dayBtn).dataset.date;
      if (date) {
        state.selectedDate  = date;
        state.calendarDate  = date;
        setView('day');
      }
      return;
    }

    const navBtn = target.closest('[data-cal-dir]');
    if (navBtn) {
      const dir = Number(/** @type {HTMLElement} */ (navBtn).dataset.calDir);
      if (state.view === 'week')  state.calendarDate = addDays(state.calendarDate, dir * 7);
      if (state.view === 'month') state.calendarDate = addMonths(state.calendarDate, dir);
      renderCalendarView();
    }
  });

  // Фильтры → перерисовка
  document.getElementById('filterCategory')?.addEventListener('change', e => {
    state.filterCategory = /** @type {HTMLSelectElement} */ (e.target).value;
    renderAll();
  });
  document.getElementById('filterStatus')?.addEventListener('change', e => {
    state.filterStatus = /** @type {HTMLSelectElement} */ (e.target).value;
    renderAll();
  });

  // Быстрый ввод: Enter и кнопка «+» — парсят строку и создают задачу.
  // Пустая строка → открывает полную форму.
  const quickInput = /** @type {HTMLInputElement|null} */ (document.getElementById('quickInput'));

  function handleQuickSubmit() {
    if (!quickInput) return;
    const raw = quickInput.value.trim();

    if (!raw) { openModal(); return; }   // нет текста → открыть форму

    const parsed = parseQuickInput(raw);
    if (!parsed) { flashInputError(quickInput); return; }

    addTask({ ...parsed, date: state.selectedDate });
    quickInput.value = '';
    renderAll();
  }

  document.getElementById('btnQuickAdd')?.addEventListener('click', handleQuickSubmit);
  quickInput?.addEventListener('keydown', e => {
    if (e.key === 'Enter') handleQuickSubmit();
  });

  // Модальное окно: закрытие
  document.getElementById('btnModalClose')?.addEventListener('click', closeModal);
  document.getElementById('btnCancelTask')?.addEventListener('click', closeModal);
  document.getElementById('modalOverlay')?.addEventListener('click', e => {
    // Закрыть при клике на фон, но не на само окно
    if (e.target === document.getElementById('modalOverlay')) closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  // Отправка формы
  document.getElementById('taskForm')?.addEventListener('submit', handleFormSubmit);

  // Делегирование: клики на карточках (переключение статуса) — все списки
  document.getElementById('untimedList')?.addEventListener('click',      handleTaskListClick);
  document.getElementById('timelineSlots')?.addEventListener('click',    handleTaskListClick);
  document.getElementById('failedTodayList')?.addEventListener('click',  handleTaskListClick);
  document.getElementById('rescheduleList')?.addEventListener('click',   handleTaskListClick);

  // Синхронизация скролла шкалы и слотов
  const scale = document.getElementById('timelineScale');
  const slots = document.getElementById('timelineSlots');
  slots?.addEventListener('scroll', () => {
    if (scale) scale.scrollTop = slots.scrollTop;
  });

  // Первоначальный рендер + прокрутка к текущему времени
  renderAll();
  // Прокрутку откладываем на следующий тик, чтобы DOM успел отрисоваться
  requestAnimationFrame(scrollToCurrentTime);

  // Обновление линии "сейчас" каждую минуту
  setInterval(() => {
    const nowLine = document.querySelector('.timeline__now');
    if (!nowLine || state.selectedDate !== getTodayDate()) return;
    const now   = new Date();
    const topPx = (now.getHours() * 60 + now.getMinutes()) * (HOUR_PX / 60);
    /** @type {HTMLElement} */ (nowLine).style.top = `${topPx}px`;
  }, 60_000);
}

// ─── СТАРТ ────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);
