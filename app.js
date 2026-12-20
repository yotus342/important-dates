import { calendarFile, dateKey, nextDate } from './calendar.js';

// Keep the initial page inert even before the service worker controls it.
if (window.self !== window.top) {
  throw new Error('Откройте приложение в отдельной вкладке.');
}
document.body.hidden = false;

const byId = (id) => document.getElementById(id);
const add = byId('add');
const list = byId('events');
const status = byId('status');
const editor = byId('editor');
const form = byId('event-form');
const calendar = byId('calendar');
const fields = form.elements;
const formError = byId('form-error');
const download = byId('download');
const photoTypes = new Set(fields.photo.accept.split(','));
const base = new URL('./', import.meta.url);
const database = new Promise((resolve, reject) => {
  const request = indexedDB.open(`important-dates:${base.pathname}`, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('events', { keyPath: 'id' });
  request.onerror = () => reject(request.error);
  request.onsuccess = () => resolve(request.result);
});

async function useStore(mode, action) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('events', mode);
    const request = action(transaction.objectStore('events'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

const photoUrls = new Set();
const monthFormat = new Intl.DateTimeFormat('ru', { month: 'short' });
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'long' });
let editing;
let events = [];
let calendarUrl;

function showEditor(event) {
  editing = event;
  form.reset();
  formError.hidden = true;
  byId('editor-title').textContent = event ? 'Изменить событие' : 'Новое событие';
  byId('remove-photo').hidden = !event?.photo;
  fields.date.value = event?.date ?? dateKey(new Date());
  if (event) {
    fields.title.value = event.title;
    fields.person.value = event.person;
    fields.yearly.checked = event.yearly;
    fields.day1.checked = event.day1;
    fields.day2.checked = event.day2;
  }
  editor.showModal();
}

function showCalendar(event) {
  const date = dateFormat.format(new Date(`${nextDate(event)}T12:00`));
  const alerts = ['в день события'];
  if (event.day1) alerts.push('за 1 день');
  if (event.day2) alerts.push('за 2 дня');
  byId('calendar-details').textContent =
    `${event.title} — ${event.person}. ${date}, 10:00. ${event.yearly ? 'Повторять ежегодно. ' : ''}Оповещения ${alerts.join(', ')}.`;
  calendarUrl = URL.createObjectURL(new Blob([calendarFile(event)], { type: 'text/calendar' }));
  download.href = calendarUrl;
  calendar.showModal();
}

function render() {
  for (const url of photoUrls) URL.revokeObjectURL(url);
  photoUrls.clear();
  const today = dateKey(new Date());
  const entries = events.map((event) => ({ event, date: nextDate(event, today) }));
  entries.sort((a, b) => Number(a.date < today) - Number(b.date < today) ||
    (a.date < today ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  const rows = entries.map(({ event, date }) => {
    const row = byId('event-row').content.firstElementChild.cloneNode(true);
    row.dataset.id = event.id;
    row.querySelector('time').dateTime = date;
    row.querySelector('time strong').textContent = Number(date.slice(-2));
    row.querySelector('time span').textContent = monthFormat.format(new Date(`${date}T12:00`));
    row.querySelector('h3').textContent = event.title;
    row.querySelector('.person').textContent = event.person;
    row.querySelector('.frequency').textContent = event.yearly
      ? 'Ежегодно'
      : dateFormat.format(new Date(`${date}T12:00`));
    if (event.photo instanceof Blob && photoTypes.has(event.photo.type)) {
      const photo = row.querySelector('.photo');
      const url = URL.createObjectURL(event.photo);
      photoUrls.add(url);
      photo.src = url;
      photo.hidden = false;
      photo.addEventListener('error', () => { photo.hidden = true; }, { once: true });
    }
    return row;
  });
  list.replaceChildren(...rows);
  status.textContent = rows.length ? '' : 'Добавьте первую дату, чтобы она появилась здесь.';
}

async function load() {
  events = await useStore('readonly', (store) => store.getAll());
  render();
}

add.addEventListener('click', () => showEditor());
byId('cancel').addEventListener('click', () => editor.close());
byId('close-calendar').addEventListener('click', () => calendar.close());
calendar.addEventListener('close', () => {
  URL.revokeObjectURL(calendarUrl);
  download.removeAttribute('href');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = fields.title.value.trim();
  const person = fields.person.value.trim();
  const file = fields.photo.files[0];
  if (!title || !person || file?.size > 15 * 1024 * 1024) {
    formError.textContent = !title || !person ? 'Введите название и имя.' : 'Выберите фото размером до 15 МБ.';
    formError.hidden = false;
    return;
  }
  if (file && !photoTypes.has(file.type)) {
    formError.textContent = 'Выберите фотографию в поддерживаемом формате, например JPEG или PNG.';
    formError.hidden = false;
    return;
  }
  // Store only the image bytes and media type, without the original file name.
  const photo = file ? file.slice(0, file.size, file.type) : editing?.photo;
  const item = {
    id: editing?.id ?? globalThis.crypto.randomUUID(),
    title,
    person,
    date: fields.date.value,
    yearly: fields.yearly.checked,
    day1: fields.day1.checked,
    day2: fields.day2.checked,
    photo: fields.removePhoto.checked && !file ? null : photo ?? null,
  };
  event.submitter.disabled = true;
  try {
    // A denied persistence request still allows ordinary local storage.
    if (!editing && events.length === 0) {
      navigator.storage?.persist?.().catch(() => {});
    }
    await useStore('readwrite', (store) => store.put(item));
    editor.close();
    await load();
  } catch {
    const message = 'Не удалось сохранить или обновить список. Проверьте свободное место и попробуйте ещё раз.';
    if (editor.open) {
      formError.textContent = message;
      formError.hidden = false;
    } else {
      status.textContent = message;
    }
  } finally {
    event.submitter.disabled = false;
  }
});

list.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const item = events.find(({ id }) => id === button.closest('li').dataset.id);
  switch (button.dataset.action) {
    case 'edit':
      showEditor(item);
      break;
    case 'calendar':
      showCalendar(item);
      break;
    case 'delete':
      if (!confirm('Удалить событие из приложения? Если вы добавили его в Календарь, удалите его и там.')) return;
      try {
        await useStore('readwrite', (store) => store.delete(item.id));
        await load();
      } catch {
        status.textContent = 'Не удалось удалить событие или обновить список.';
      }
      break;
  }
});

load().then(() => { add.disabled = false; }).catch(() => {
  status.textContent = 'Хранилище недоступно. Откройте приложение в обычном окне Safari или другого браузера.';
});

const offlineState = byId('offline-state');
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    offlineState.textContent = 'Приложение готово к работе без интернета.';
  }).catch(() => {
    offlineState.textContent = 'Офлайн-режим недоступен. Проверьте, что ссылка открыта по HTTPS.';
  });
} else {
  offlineState.textContent = 'Для офлайн-режима откройте приложение по HTTPS.';
}
