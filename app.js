'use strict';

const STORAGE_KEY = 'simple-jp-calendar.events.v1';
const MONTH_PREVIEW_LIMIT = 5;
const dateLabel = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'full' });
const monthColors = [
  '#98dbc6', '#f6b6c3', '#f4ec9b', '#f18d9e', '#bdebdc', '#5bc8ac',
  '#80d6c6', '#e6d72a', '#f1e56b', '#f3a3b1', '#a4ded5', '#f8cbd3',
];
const days = document.querySelector('#days');
const monthPages = days.parentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const monthHeading = document.querySelector('#month-heading');
const calendarHeader = document.querySelector('.calendar-header');
const themeColor = document.querySelector('meta[name="theme-color"]');
const sheet = document.querySelector('#day-sheet');
const sheetDate = document.querySelector('#sheet-date');
const sheetBody = sheet.querySelector('.sheet-body');
const closeSheet = document.querySelector('#close-sheet');
const list = document.querySelector('#event-list');
const showEvents = document.querySelector('#show-events');
const form = document.querySelector('#event-form');
const formHeading = document.querySelector('#form-heading');
const titleInput = document.querySelector('#event-title');
const startInput = form.elements.namedItem('start');
const clearStart = document.querySelector('#clear-start');
const cancelEdit = document.querySelector('#cancel-edit');
const formError = document.querySelector('#form-error');
const trashIcon = document.querySelector('#trash-icon');

let today = new Date();
let month = firstOfMonth(today);
let selectedDay = '';
let editingId = '';
let events = {};
let turningPage = null;

function firstOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function dayKey(date) {
  const pad = (number) => String(number).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function storedEvents() {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    throw new Error('Invalid calendar storage');
  }
  return stored;
}

function refreshEvents() {
  try {
    events = storedEvents();
  } catch {
    // Keep the last readable data visible when storage is temporarily unavailable.
  }
}

function showError(message) {
  formError.textContent = message;
  formError.hidden = !message;
}

function updateEvents(change) {
  try {
    const data = storedEvents();
    const updated = change(data[selectedDay] || []);
    if (updated.length) data[selectedDay] = updated;
    else delete data[selectedDay];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    events = data;
    document.dispatchEvent(new Event('calendar-events-saved'));
    showError('');
    return true;
  } catch {
    showError('予定を保存できませんでした。ブラウザの保存設定をご確認ください。');
    return false;
  }
}

function eventsFor(key) {
  return [...(events[key] || [])].sort((a, b) =>
    (a.start || a.end || '00:00').localeCompare(b.start || b.end || '00:00'));
}

function item(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content) element.textContent = content;
  return element;
}

function timeText(event) {
  if (event.start && event.end) return event.start + '–' + event.end;
  if (event.start) return event.start + '〜';
  if (event.end) return '〜' + event.end;
  return '';
}

function eventChip(event) {
  const chip = item('span', 'event-chip');
  chip.dataset.color = event.color;
  const time = timeText(event);
  if (time) {
    const timeLine = item('span', 'chip-time');
    if (event.start && event.end) {
      timeLine.append(event.start + '–', item('wbr'), event.end);
    } else {
      timeLine.textContent = time;
    }
    chip.append(timeLine);
  }
  chip.append(item('span', 'chip-title', event.title));
  return chip;
}

function renderMonth() {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const offset = (month.getDay() + 6) % 7;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const weekCount = Math.ceil((offset + lastDay) / 7);
  const currentDay = dayKey(today);
  const focusedDay = document.activeElement?.dataset.day;
  monthHeading.textContent = year + '年' + (monthIndex + 1) + '月';
  calendarHeader.style.setProperty('--banner-color', monthColors[monthIndex]);
  themeColor.content = monthColors[monthIndex];
  days.style.setProperty('--weeks', weekCount);

  const grid = document.createDocumentFragment();
  for (let index = 0; index < weekCount * 7; index++) {
    const date = new Date(year, monthIndex, index - offset + 1);
    const key = dayKey(date);
    const appointments = eventsFor(key);
    const button = item('button', 'day');
    button.type = 'button';
    button.dataset.day = key;
    button.setAttribute('aria-haspopup', 'dialog');
    if (date.getDay() === 0) button.classList.add('sunday');
    if (date.getDay() === 6) button.classList.add('saturday');
    if (date.getMonth() !== monthIndex) button.classList.add('day--outside');
    if (key === currentDay) button.setAttribute('aria-current', 'date');

    const previews = appointments.slice(0, MONTH_PREVIEW_LIMIT);
    const remaining = appointments.length - previews.length;
    const label = [dateLabel.format(date)];
    const dayHeading = item('span', 'day-heading');
    dayHeading.append(item('span', 'date-number', String(date.getDate())));
    if (remaining) dayHeading.append(item('span', 'more', '+' + remaining));
    button.append(dayHeading);

    if (previews.length) {
      label.push('予定' + appointments.length + '件', ...previews.map((appointment) => appointment.title));
      const previewList = item('span', 'event-previews');
      previewList.dataset.count = previews.length;
      if (previews.length >= 4) button.classList.add('day--busy');
      previewList.append(...previews.map(eventChip));
      button.append(previewList);
    }

    button.setAttribute('aria-label', label.join('、'));
    button.addEventListener('click', () => openDay(date));
    grid.append(button);
  }
  days.replaceChildren(grid);
  if (focusedDay) days.querySelector('[data-day="' + focusedDay + '"]')?.focus();
}

function showMonth(nextMonth) {
  turningPage?.remove();
  turningPage = null;

  if (!reducedMotion.matches && nextMonth.getTime() !== month.getTime()) {
    const previousPage = days.cloneNode(true);
    previousPage.removeAttribute('id');
    previousPage.setAttribute('aria-hidden', 'true');
    previousPage.setAttribute('inert', '');
    previousPage.classList.add('turning-page');
    if (nextMonth < month) previousPage.classList.add('turning-page--back');
    previousPage.style.height = days.getBoundingClientRect().height + 'px';
    previousPage.addEventListener('animationend', (event) => {
      if (event.animationName !== 'turn-page') return;
      previousPage.remove();
      if (turningPage === previousPage) turningPage = null;
    });
    monthPages.append(previousPage);
    turningPage = previousPage;
  }

  month = nextMonth;
  renderMonth();
}

function moveMonth(offset) {
  showMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
}

function setListOpen(isOpen) {
  list.hidden = !isOpen;
  showEvents.setAttribute('aria-expanded', String(isOpen));
  showEvents.textContent = isOpen ? '一覧を閉じる' : editingId ? '予定一覧' : '予定を編集';
}

function showStartClear() {
  clearStart.hidden = !startInput.value;
}

function seedStartTime() {
  if (!startInput.value) startInput.value = '00:00';
  showStartClear();
}

function resetForm() {
  editingId = '';
  form.reset();
  setListOpen(false);
  showStartClear();
  formHeading.textContent = '予定を追加';
  cancelEdit.hidden = true;
  titleInput.removeAttribute('aria-invalid');
  showError('');
}

function editEvent(event) {
  editingId = event.id;
  for (const field of ['title', 'start', 'end', 'memo', 'color']) {
    form.elements.namedItem(field).value = event[field];
  }
  formHeading.textContent = '予定を編集';
  cancelEdit.hidden = false;
  setListOpen(false);
  showStartClear();
  titleInput.removeAttribute('aria-invalid');
  showError('');
  renderList();
  titleInput.focus();
}

function renderList() {
  const appointments = eventsFor(selectedDay);
  showEvents.hidden = appointments.length === 0;
  if (showEvents.hidden) setListOpen(false);
  list.replaceChildren();

  for (const event of appointments) {
    const row = item('li');
    const edit = item('button', 'event-edit');
    edit.type = 'button';
    edit.dataset.color = event.color;
    edit.setAttribute('aria-pressed', String(event.id === editingId));
    edit.append(item('strong', '', event.title));
    const time = timeText(event);
    if (time) edit.append(item('span', '', time));
    if (event.memo) edit.append(item('span', '', event.memo));
    edit.addEventListener('click', () => editEvent(event));

    const trash = item('button', 'trash');
    trash.type = 'button';
    trash.setAttribute('aria-label', '「' + event.title + '」を削除');
    trash.append(trashIcon.content.cloneNode(true));
    trash.addEventListener('click', () => {
      if (!updateEvents((entries) => entries.filter((entry) => entry.id !== event.id))) return;
      if (editingId === event.id) resetForm();
      renderMonth();
      renderList();
      const nextRow = list.children[rowIndex];
      const focusTarget = !list.hidden && nextRow
        ? nextRow.querySelector('.trash')
        : showEvents.hidden ? closeSheet : showEvents;
      focusTarget.focus({ preventScroll: true });
    });
    const rowIndex = list.children.length;
    row.append(edit, trash);
    list.append(row);
  }
}

function fitSheetToViewport() {
  const viewport = window.visualViewport;
  if (!viewport || !sheet.open) return;
  Object.assign(sheet.style, {
    top: viewport.offsetTop + 'px',
    left: viewport.offsetLeft + 'px',
    width: viewport.width + 'px',
    height: viewport.height + 'px',
  });
  const field = document.activeElement;
  if (form.contains(field)) {
    const fieldBounds = field.getBoundingClientRect();
    const bodyBounds = sheetBody.getBoundingClientRect();
    if (fieldBounds.bottom > bodyBounds.bottom) {
      sheetBody.scrollTop += fieldBounds.bottom - bodyBounds.bottom + 8;
    }
  }
}

function openDay(date) {
  selectedDay = dayKey(date);
  sheetDate.textContent = dateLabel.format(date);
  resetForm();
  renderList();
  sheet.showModal();
  sheetBody.scrollTop = 0;
  fitSheetToViewport();
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const values = Object.fromEntries(new FormData(form));
  values.title = values.title.trim();
  values.memo = values.memo.trim();
  if (!values.title) {
    titleInput.setAttribute('aria-invalid', 'true');
    showError('タイトルを入力してください。');
    titleInput.focus();
    return;
  }

  const event = {
    ...values,
    id: editingId || (globalThis.crypto?.randomUUID?.() ?? (Date.now() + '-' + Math.random())),
  };
  if (!updateEvents((entries) => editingId
    ? entries.map((entry) => entry.id === editingId ? event : entry)
    : [...entries, event])) return;

  resetForm();
  renderMonth();
  renderList();
  closeSheet.focus();
  sheetBody.scrollTop = 0;
});

titleInput.addEventListener('input', () => {
  if (titleInput.hasAttribute('aria-invalid')) {
    titleInput.removeAttribute('aria-invalid');
    showError('');
  }
});
showEvents.addEventListener('click', () => setListOpen(list.hidden));
startInput.closest('label').addEventListener('pointerup', seedStartTime);
startInput.addEventListener('click', seedStartTime);
startInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') seedStartTime();
});
startInput.addEventListener('input', showStartClear);
startInput.addEventListener('change', showStartClear);
clearStart.addEventListener('click', () => {
  startInput.value = '';
  closeSheet.focus({ preventScroll: true });
  showStartClear();
});
cancelEdit.addEventListener('click', () => {
  resetForm();
  renderList();
  titleInput.focus();
});
closeSheet.addEventListener('click', () => sheet.close());
sheet.addEventListener('click', (event) => {
  if (event.target === sheet) sheet.close();
});
sheet.addEventListener('close', () => {
  days.querySelector('[data-day="' + selectedDay + '"]')?.focus({ preventScroll: true });
  selectedDay = '';
  sheet.removeAttribute('style');
});
window.visualViewport?.addEventListener('resize', fitSheetToViewport);
window.visualViewport?.addEventListener('scroll', fitSheetToViewport);

const monthView = days.closest('.month');
let swipeStart = null;

monthView.addEventListener('touchstart', (event) => {
  swipeStart = event.touches.length === 1 ? event.touches[0] : null;
}, { passive: true });
monthView.addEventListener('touchcancel', () => {
  swipeStart = null;
}, { passive: true });
monthView.addEventListener('touchend', (event) => {
  const start = swipeStart;
  const end = event.changedTouches[0];
  swipeStart = null;
  if (!start || event.touches.length || end?.identifier !== start.identifier) return;

  const distanceX = end.clientX - start.clientX;
  const distanceY = end.clientY - start.clientY;
  if (Math.abs(distanceX) < 48 || Math.abs(distanceX) < Math.abs(distanceY) * 1.5) return;

  event.preventDefault();
  moveMonth(distanceX < 0 ? 1 : -1);
}, { passive: false });

document.querySelector('#previous').addEventListener('click', () => moveMonth(-1));
document.querySelector('#next').addEventListener('click', () => moveMonth(1));
document.querySelector('#today').addEventListener('click', () => {
  today = new Date();
  showMonth(firstOfMonth(today));
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && dayKey(new Date()) !== dayKey(today)) {
    today = new Date();
    renderMonth();
  }
});

refreshEvents();
renderMonth();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Safari can run the app directly over local HTTP without offline caching.
  });
}
