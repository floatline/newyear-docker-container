'use strict';

const form = document.querySelector('#upload');
const guestName = form.elements.name;
const place = form.elements.place;
const photo = form.elements.photo;
const photoIcon = document.querySelector('#photo-icon');
const preview = document.querySelector('#preview');
const photoAction = document.querySelector('#photo-action');
const photoInfo = document.querySelector('#photo-info');
const formats = photoInfo.textContent;
const submit = form.querySelector('button');
const submitLabel = document.querySelector('#submit-label');
const uploadError = document.querySelector('#upload-error');
const success = document.querySelector('#success');
const galleryLink = document.querySelector('#gallery-link');

function showError(input, message) {
  const error = document.getElementById(`${input.id}-error`);
  error.textContent = message;
  error.hidden = !message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
}

function photoError(file) {
  if (!file) return 'Выберите фотографию.';
  if (!file.size) return 'Файл пуст. Выберите другую фотографию.';
  if (file.size > 20 * 1024 * 1024) return 'Выберите фотографию размером до 20 МиБ.';
  return '';
}

function updatePreview(file) {
  if (preview.hasAttribute('src')) {
    URL.revokeObjectURL(preview.src);
    preview.removeAttribute('src');
  }
  preview.hidden = true;
  photoIcon.removeAttribute('hidden');
  photoAction.textContent = file ? 'Заменить фото' : 'Выбрать фото';
  photoInfo.textContent = file ? file.name : formats;
  if (!file || photoError(file)) return;

  // HEIC можно отправить, даже когда браузер не умеет его показать.
  preview.onload = () => {
    preview.hidden = false;
    photoIcon.setAttribute('hidden', '');
  };
  preview.src = URL.createObjectURL(file);
}

form.addEventListener('input', (event) => {
  showError(event.target, '');
  uploadError.hidden = true;
});

photo.addEventListener('change', () => {
  const file = photo.files[0];
  updatePreview(file);
  showError(photo, photoError(file));
});

function setSending(sending) {
  for (const control of form.elements) control.disabled = sending;
  submitLabel.textContent = sending ? 'Отправляем…' : 'Отправить фото';
}

const fallbackErrors = {
  400: 'Проверьте имя, место и выбранную фотографию.',
  413: 'Выберите фотографию размером до 20 МиБ.',
  415: 'Выберите фотографию в формате JPEG, PNG, WebP или HEIC.',
  507: 'На сервере закончилось место. Сообщите об этом ведущему.',
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;

  uploadError.hidden = true;
  guestName.value = guestName.value.trim();
  place.value = place.value.trim();
  showError(guestName, guestName.value ? '' : 'Введите имя.');
  showError(place, place.value ? '' : 'Укажите место.');
  showError(photo, photoError(photo.files[0]));
  const invalid = form.querySelector('[aria-invalid="true"]');
  if (invalid) {
    invalid.focus();
    return;
  }

  const body = new FormData(form);
  setSending(true);
  try {
    const response = await fetch(form.action, { method: 'POST', body });
    if (response.status !== 201) {
      const data = await response.json().catch(() => null);
      uploadError.textContent = data?.error || fallbackErrors[response.status]
        || 'Не удалось отправить фото. Попробуйте ещё раз чуть позже.';
    } else {
      form.reset();
      updatePreview(null);
      form.hidden = true;
      galleryLink.href = '/newyear/gallery';
      success.hidden = false;
      success.querySelector('h1').focus();
      return;
    }
  } catch {
    uploadError.textContent = 'Не удалось связаться с сервером. Проверьте соединение и попробуйте ещё раз.';
  } finally {
    setSending(false);
  }
  uploadError.hidden = false;
  uploadError.focus();
});

success.querySelector('button').addEventListener('click', () => {
  galleryLink.removeAttribute('href');
  success.hidden = true;
  form.hidden = false;
  guestName.focus();
});
