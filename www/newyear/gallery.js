'use strict';

const api = '/newyear/api/photos';
const photoUrl = /^\/newyear\/uploads\/(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.(jpg|png|webp|heic)$/i;
const carousel = document.querySelector('.carousel');
const gallery = document.querySelector('.gallery');
const archive = document.querySelector('#archive');
let hasArchive = false;
const grid = document.querySelector('.grid');
const count = document.querySelector('#count');
const statusMessage = document.querySelector('#status');
const template = document.querySelector('#card');

function heicDownload(link, record) {
  link.href = record.url;
  link.download = '';
  link.setAttribute('aria-label', `Скачать HEIC: ${record.name}, ${record.place}`);
  link.replaceChildren(document.querySelector('#heic-fallback').content.cloneNode(true));
  return link;
}

function updateCount() {
  count.value = grid.childElementCount;
  archive.parentElement.hidden = grid.childElementCount === 0;
  archive.hidden = !hasArchive || grid.childElementCount === 0;
  statusMessage.hidden = grid.childElementCount > 0;
  statusMessage.textContent = 'Фотографий пока нет';
}

async function deleteCard(card) {
  const response = await fetch(`${api}/${encodeURIComponent(card.dataset.id)}`, { method: 'DELETE' });
  if (response.status !== 204 && response.status !== 404) {
    throw new Error('Не удалось удалить фото.');
  }
  card.remove();
  updateCount();
}

async function clearGallery() {
  const cards = [...grid.children];
  if (!window.confirm(`Удалить все фото из текущего списка (${cards.length})? Восстановить их на сервере не получится.`)) return;
  const buttons = gallery.querySelectorAll('button');
  buttons.forEach(button => button.disabled = true);
  try {
    // Удаляем только подтверждённые снимки. Новые загрузки гостей сохраняются.
    for (const card of cards) await deleteCard(card);
    await loadAdmin();
  } catch {
    statusMessage.textContent = 'Не все фотографии удалены. Обновите страницу и повторите попытку.';
    statusMessage.hidden = false;
  } finally {
    buttons.forEach(button => button.disabled = false);
  }
}

function makeCard(record) {
  const card = template.content.firstElementChild.cloneNode(true);
  card.dataset.id = record.id;
  const image = card.querySelector('img');
  const remove = card.querySelector('button');
  const error = card.querySelector('.error');

  const match = photoUrl.exec(record.url);
  if (!match) {
    throw new Error('Некорректный адрес фотографии');
  }
  const original = card.querySelector('a');
  original.href = record.url;
  image.alt = `Фото: ${record.name}, ${record.place}`;
  if (match[1].toLowerCase() === 'heic') {
    image.onerror = () => heicDownload(original, record);
  }
  image.src = record.url;
  card.querySelector('h2').textContent = record.name;
  card.querySelector('p').textContent = record.place;
  remove.hidden = false;
  remove.setAttribute('aria-label', `Удалить фото: ${record.name}, ${record.place}`);

  remove.addEventListener('click', async () => {
    if (!window.confirm(`Удалить фотографию?\n\n${record.name}\n${record.place}`)) return;

    remove.disabled = true;
    error.hidden = true;
    try {
      const neighbor = card.nextElementSibling || card.previousElementSibling;
      await deleteCard(card);
      (neighbor?.querySelector('button') || document.querySelector('h1')).focus();
      return;
    } catch {
      error.textContent = 'Не удалось удалить фото. Обновите страницу и попробуйте ещё раз.';
    }
    remove.disabled = false;
    error.hidden = false;
    remove.focus();
  });

  return card;
}

async function loadAdmin() {
  try {
    const response = await fetch(api, { cache: 'no-store' });
    if (!response.ok) throw new Error('Ошибка загрузки');
    hasArchive = response.headers.get('X-Photo-Archive') === archive.getAttribute('href');
    const records = await response.json();
    grid.replaceChildren(...records.map(makeCard));
    updateCount();
  } catch {
    statusMessage.textContent = 'Не удалось загрузить фотографии. Обновите страницу.';
  }
}

function startCarousel() {
  const show = new URLSearchParams(location.search).get('show') === '1';
  const full = document.querySelector('#fullscreen');
  const frame = carousel.querySelector('.frame');
  const empty = frame.firstElementChild;
  const byline = carousel.querySelector('.byline');
  const counter = carousel.querySelector('output');
  const controls = carousel.querySelector('.controls');
  const toggle = controls.querySelector('#toggle');
  let photos = [];
  let index = -1;
  let visible = '';
  let paused = false;
  let refreshing = false;
  let timer, pending;

  function schedule() {
    clearTimeout(timer);
    if (!paused && photos.length > 1) timer = setTimeout(() => select(index + 1), 6000);
  }

  function caption() {
    const position = photos.findIndex(item => item.url === visible);
    const photo = photos[position];
    byline.hidden = !photo;
    if (photo) {
      byline.querySelector('h2').textContent = photo.name;
      byline.querySelector('span').textContent = photo.place;
    }
    const value = photo ? `${position + 1} / ${photos.length}` : '';
    if (counter.value !== value) counter.value = value;
    controls.hidden = !photo || photos.length < 2;
  }

  function select(next, step = 1, attempts = photos.length) {
    clearTimeout(timer);
    pending = null;
    if (!attempts) {
      index = -1;
      visible = '';
      frame.style.removeProperty('--backdrop');
      frame.replaceChildren(empty);
      caption();
      return;
    }
    index = (next + photos.length) % photos.length;
    const photo = photos[index];
    if (photo.url === visible) {
      caption();
      schedule();
      return;
    }

    const image = new Image();
    pending = image;
    image.alt = `Фото: ${photo.name}, ${photo.place}`;
    function display(node) {
      if (pending !== image) return;
      pending = null;
      visible = photo.url;
      frame.style.setProperty('--backdrop', node === image ? `url("${photo.url}")` : 'none');
      frame.replaceChildren(node);
      caption();
      schedule();
    }
    image.onload = () => display(image);
    image.onerror = () => {
      if (pending !== image) return;
      if (!show && /\.heic$/i.test(photo.url)) {
        display(heicDownload(document.createElement('a'), photo));
      } else {
        select(index + step, step, attempts - 1);
      }
    };
    timer = setTimeout(image.onerror, 9000);
    image.src = photo.url;
  }

  function update(records) {
    const target = photos[index]?.url;
    const hadMultiple = photos.length > 1;
    photos = records;
    const current = photos.findIndex(photo => photo.url === target);
    if (current < 0) return select(Math.max(0, index));
    index = current;
    caption();
    if (!pending && hadMultiple !== (photos.length > 1)) schedule();
  }

  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const response = await fetch(api, { cache: 'no-store', signal: AbortSignal.timeout?.(9000) });
      if (!response.ok) return;
      const records = await response.json();
      if (Array.isArray(records)) {
        const valid = records.filter(photo => typeof photo?.url === 'string' && photoUrl.test(photo.url));
        if (valid.length || !records.length) update(valid);
      }
    } catch {
      // Продолжаем показ по последнему полученному списку.
    } finally {
      refreshing = false;
    }
  }

  let expanded = false;
  function fullScreenMode(active) {
    expanded = active;
    document.body.classList.toggle('show', show || active);
    full.setAttribute('aria-label', active ? 'Выйти из полного экрана' : 'На весь экран');
    full.title = `${full.getAttribute('aria-label')} (F)`;
    full.querySelector('path').setAttribute('d', active
      ? 'M3 9h6V3m12 6h-6V3M9 21v-6H3m12 6v-6h6'
      : 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6');
  }
  fullScreenMode(false);
  if (window === window.top) {
    let hideTimer;
    function wake() {
      full.classList.remove('idle');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => full.classList.add('idle'), 2200);
    }
    document.addEventListener('pointermove', wake);
    document.addEventListener('pointerdown', wake);
    document.addEventListener('fullscreenchange', () => fullScreenMode(Boolean(document.fullscreenElement)));
    full.onclick = () => {
      // Если встроенный браузер не разрешает Fullscreen API, заполняем окно.
      fullScreenMode(!expanded);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (expanded && document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(() => {});
    };
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !document.fullscreenElement) fullScreenMode(false);
      if (event.code === 'KeyF' && !event.ctrlKey && !event.metaKey && !event.altKey) full.click();
      if (event.key === 'ArrowLeft') select(index - 1, -1);
      if (event.key === 'ArrowRight') select(index + 1);
    });
    wake();
  } else {
    full.remove();
  }
  if (!show) {
    controls.querySelector('#prev').onclick = () => select(index - 1, -1);
    controls.querySelector('#next').onclick = () => select(index + 1);
    toggle.onclick = () => {
      paused = !paused;
      toggle.setAttribute('aria-label', paused ? 'Пуск' : 'Пауза');
      toggle.querySelector('path').setAttribute('d', paused ? 'M7 4v16l12-8Z' : 'M8 5v14M16 5v14');
      if (!pending) schedule();
    };
  }
  carousel.hidden = false;
  refresh();
  setInterval(refresh, 10000);
}

if (location.pathname === '/newyear/admin') {
  carousel.remove();
  gallery.hidden = false;
  document.querySelector('#clear').onclick = clearGallery;
  loadAdmin();
} else {
  gallery.remove();
  document.body.classList.add('viewer');
  startCarousel();
}
