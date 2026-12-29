<?php
declare(strict_types=1);

// ~/www/домен/newyear/index.php — сайт; ~/newyear — оригиналы и настройки.
const DATA = __DIR__ . '/../../../newyear';
const INDEX = DATA . '/photos.json';
const MAX_FILE = 20 * 1024 * 1024;
const TYPES = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'heic' => 'image/heic'];
const JSON_FLAGS = JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;

ini_set('display_errors', '0');
umask(0077);
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow, noimageindex');
header('Cache-Control: no-store');

function respond(int $code, array $data): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_FLAGS);
    exit;
}

function fail(int $code, string $message): never {
    respond($code, ['error' => $message]);
}

function admin(array $config): void {
    if (!hash_equals($config['ADMIN_USER'], $_SERVER['PHP_AUTH_USER'] ?? '') ||
        !hash_equals($config['ADMIN_PASSWORD'], $_SERVER['PHP_AUTH_PW'] ?? '')) {
        header('WWW-Authenticate: Basic realm="New Year", charset="UTF-8"');
        fail(401, 'Введите логин и пароль администратора.');
    }
}

function field(string $key, string $label, int $max): string {
    $raw = $_POST[$key] ?? null;
    $text = is_string($raw) ? preg_replace('/^\s+|\s+$/u', '', $raw) : '';
    if ($text === null || $text === '' || mb_strlen($text) > $max) {
        fail(400, "Заполните поле «$label» (до $max символов).");
    }
    return $text;
}

function original(): array {
    $file = $_FILES['photo'] ?? null;
    if (!is_array($file) || is_array($file['error'])) fail(400, 'Выберите одну фотографию.');
    if (in_array($file['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ||
        ($file['size'] ?? 0) > MAX_FILE) {
        fail(413, 'Выберите фотографию размером до 20 МиБ.');
    }
    if (count($_FILES) !== 1 || ($file['error'] ?? null) !== UPLOAD_ERR_OK ||
        !$file['size'] || !is_uploaded_file($file['tmp_name'])) {
        fail(400, 'Выберите одну фотографию.');
    }
    $path = $file['tmp_name'];
    $info = @getimagesize($path);
    $ext = array_search($info['mime'] ?? '', TYPES, true);
    if (!$ext) {
        // getimagesize не поддерживает HEIC. Проверяем тип контейнера и его марки.
        $head = file_get_contents($path, false, null, 0, 128);
        $size = strlen($head) >= 16 ? unpack('N', $head)[1] : 0;
        $brands = str_split(substr($head, 8, max(0, $size - 8)), 4);
        if (substr($head, 4, 4) !== 'ftyp' || $size > $file['size'] ||
            !array_intersect($brands, ['heic', 'heix', 'hevc', 'hevx'])) {
            fail(415, 'Выберите фотографию в формате JPEG, PNG, WebP или HEIC.');
        }
        $ext = 'heic';
    }
    return [$path, $ext, $file['size']];
}

function records(): array {
    if (!file_exists(INDEX)) return [];
    $list = json_decode(file_get_contents(INDEX), true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($list) || !array_is_list($list)) throw new RuntimeException('Invalid photos.json');
    return $list;
}

function save(array $list): void {
    $json = json_encode(array_values($list), JSON_FLAGS | JSON_PRETTY_PRINT);
    $temp = INDEX . '.tmp';
    if (file_put_contents($temp, $json) !== strlen($json) || !rename($temp, INDEX)) {
        @unlink($temp);
        throw new RuntimeException('Cannot save photos.json');
    }
}

function photoPath(array $record): string {
    return DATA . '/uploads/' . basename($record['url']);
}

function download(array $list): never {
    $path = tempnam(DATA, 'archive-');
    if (!$path) fail(507, 'Не хватает места для архива.');
    register_shutdown_function(static fn() => @unlink($path));
    $zip = new ZipArchive();
    if ($zip->open($path, ZipArchive::OVERWRITE) !== true) fail(500, 'Не удалось создать архив.');
    $zip->addFromString('photos.json', json_encode($list, JSON_FLAGS | JSON_PRETTY_PRINT));
    foreach ($list as $record) {
        $file = photoPath($record);
        $name = 'uploads/' . basename($file);
        if (!$zip->addFile($file, $name)) fail(500, 'Не удалось добавить фотографию в архив.');
        $zip->setCompressionName($name, ZipArchive::CM_STORE);
    }
    if (!$zip->close()) fail(507, 'Не удалось сохранить архив.');
    header('Content-Type: application/zip');
    header('Content-Disposition: attachment; filename="newyear-photos.zip"');
    header('Content-Length: ' . filesize($path));
    readfile($path);
    exit;
}

try {
    $config = parse_ini_file(DATA . '/.env', false, INI_SCANNER_RAW);
    if (empty($config['ADMIN_USER']) || empty($config['ADMIN_PASSWORD'])) {
        throw new RuntimeException('Missing admin settings');
    }
    $method = $_SERVER['REQUEST_METHOD'];
    $url = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
    $route = substr($url, strlen('/newyear/'));
    if ($route === 'admin' || $route === 'archive' || $method === 'DELETE') admin($config);

    if ($method === 'GET' || $method === 'HEAD') {
        if (in_array($route, ['', 'gallery', 'admin'], true)) {
            header('Content-Type: text/html; charset=utf-8');
            readfile(__DIR__ . ($route === '' ? '/index.html' : '/gallery.html'));
            exit;
        }
        $list = records();
        if ($route === 'api/photos') {
            header('Access-Control-Allow-Origin: *');
            header('X-Photo-Archive: /newyear/archive');
            respond(200, $list);
        }
        if ($route === 'archive') download($list);
        if (str_starts_with($route, 'uploads/')) {
            foreach ($list as $entry) {
                if ($entry['url'] !== $url) continue;
                $path = photoPath($entry);
                if (!is_file($path)) break;
                header('Content-Type: ' . TYPES[pathinfo($path, PATHINFO_EXTENSION)]);
                header('Content-Length: ' . filesize($path));
                readfile($path);
                exit;
            }
        }
        fail(404, 'Не найдено.');
    }

    $adding = $method === 'POST' && $route === 'api/photos';
    if ($adding) {
        $name = field('name', 'Имя', 80);
        $place = field('place', 'Место', 150);
        [$tmp, $ext, $size] = original();
    } elseif ($method !== 'DELETE' || !preg_match('~^api/photos/([a-f0-9-]+)$~', $route, $match)) {
        fail(405, 'Метод не поддерживается.');
    }

    // PHP обрабатывает запросы в разных процессах. Блокируем отдельный файл,
    // поскольку сам индекс заменяем через rename. При выходе блокировка снимается.
    $lock = fopen(DATA . '/photos.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) throw new RuntimeException('Cannot lock photos');
    $list = records();
    if ($adding) {
        $limit = (int)($config['MAX_STORAGE_MB'] ?? 2048) * 1024 * 1024;
        foreach ($list as $entry) $limit -= filesize(photoPath($entry));
        if ($size > $limit) fail(507, 'Закончилось место. Сообщите ведущему.');
        $id = bin2hex(random_bytes(16));
        $entry = [
            'id' => $id, 'name' => $name, 'place' => $place,
            'url' => "/newyear/uploads/$id.$ext", 'createdAt' => gmdate('Y-m-d\TH:i:s\Z'),
        ];
        $file = photoPath($entry);
        if (!move_uploaded_file($tmp, $file)) fail(507, 'Не удалось сохранить фотографию.');
        $list[] = $entry;
        try {
            save($list);
        } catch (Throwable $error) {
            unlink($file);
            throw $error;
        }
        respond(201, $entry);
    }
    foreach ($list as $i => $entry) {
        if ($entry['id'] !== $match[1]) continue;
        unset($list[$i]);
        save($list);
        unlink(photoPath($entry));
        http_response_code(204);
        exit;
    }
    fail(404, 'Фото не найдено.');
} catch (Throwable $error) {
    error_log((string)$error);
    fail(500, 'Ошибка сервера. Попробуйте ещё раз или сообщите ведущему.');
}
