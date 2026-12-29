# Локальная копия сайта с REG.RU

Снимок `floatline.tech/newyear/` от 29 декабря 2026 года. В папке `hosting/` выполните:

```sh
docker compose up -d --build
```

- [Форма](http://127.0.0.1:8080/newyear/)
- [Галерея](http://127.0.0.1:8080/newyear/gallery)
- [Админка и ZIP](http://127.0.0.1:8080/newyear/admin) — логин и пароль из `data/.env`
- [Список фотографий](http://127.0.0.1:8080/newyear/api/photos)

`www/newyear/` содержит файлы сайта вместе с `.htaccess`. Docker собирает их в образ PHP 8.4 с Apache. Папка `data/` подключена отдельно: `photos.json` — подписи, `uploads/` — оригиналы. Локальные загрузки и удаления меняют только эту копию. Остановка: `docker compose down`.

Чтобы перенести готовый сайт на другой Mac, копируйте **всю папку `hosting/`**, включая скрытые файлы и `data/`. Данные и пароль исключены из Git и из образа. При запуске на Linux у `www-data` (UID 33) должен быть доступ на запись в `data/`.

Для показа именно этой копии в Slidev запустите из корня проекта:

```sh
PHOTOS_API=http://127.0.0.1:8080/newyear/api/photos PHOTOS_DIR=hosting/data/local-show npm run photos
```
