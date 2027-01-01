<?php
declare(strict_types=1);

/**
 * HAPPYKIDS HRM — WHITELIST FRONT CONTROLLER (Chuyên đề 3)
 * - Chỉ phục vụ các trang nằm trong danh sách cho phép (whitelist).
 * - Che hoàn toàn đường dẫn vật lý /frontend/pages/*.html khỏi trình duyệt.
 * - Tự động chuẩn hóa đường dẫn tài nguyên (CSS/JS/Assets) & cấp window.__APP_BASE__.
 * - Trả HTTP 404 cho mọi đường dẫn không hợp lệ hoặc path traversal.
 */

require_once __DIR__ . '/backend/helpers/security.php';

SecurityHeaders::apply(false);

const HAPPYKIDS_PAGE_ROUTES = [
    ''            => 'frontend/pages/index.html',
    'dashboard'   => 'frontend/pages/index.html',
    'index'       => 'frontend/pages/index.html',
    'login'       => 'frontend/pages/login.html',
    'cham-cong'   => 'frontend/pages/cham-cong.html',
    'nhan-su'     => 'frontend/pages/nhan-su.html',
    'tinh-luong'  => 'frontend/pages/tinh-luong.html',
    'phieu-luong' => 'frontend/pages/phieu-luong.html',
    'cau-hinh'    => 'frontend/pages/cau-hinh.html',
];

/**
 * Chuẩn hóa đường dẫn request tương đối với thư mục gốc dự án.
 */
function resolveRouteKey(string $requestUri, string $scriptName): string {
    $path = parse_url($requestUri, PHP_URL_PATH);
    $path = is_string($path) ? $path : '/';

    $baseDir = str_replace('\\', '/', dirname($scriptName));
    $baseDir = rtrim($baseDir, '/');

    if ($baseDir !== '' && $baseDir !== '/' && stripos($path, $baseDir) === 0) {
        $path = substr($path, strlen($baseDir));
    }

    $normalized = trim($path, '/');

    // Chặn mọi ký tự bất thường hoặc path traversal
    if ($normalized !== '' && !preg_match('/^[a-z0-9_-]+$/i', $normalized)) {
        return '__INVALID__';
    }

    return strtolower($normalized);
}

// Cho phép test hàm resolveRouteKey qua CLI mà không thực thi HTTP output
if (PHP_SAPI === 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') !== __FILE__) {
    return;
}

$requestUri = (string)($_SERVER['REQUEST_URI'] ?? '/');
$scriptName = (string)($_SERVER['SCRIPT_NAME'] ?? '/router.php');
$routeKey   = resolveRouteKey($requestUri, $scriptName);

$baseDir = str_replace('\\', '/', dirname($scriptName));
$baseDir = rtrim($baseDir, '/');
if ($baseDir === '/') {
    $baseDir = '';
}
$baseHref = $baseDir . '/';

if (!array_key_exists($routeKey, HAPPYKIDS_PAGE_ROUTES)) {
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    $homeUrl = htmlspecialchars($baseHref, ENT_QUOTES, 'UTF-8');
    echo '<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>404 — Không tìm thấy trang</title></head>'
       . '<body style="font-family:system-ui,sans-serif;padding:48px;text-align:center;color:#112A24;background:#FBF9F5;">'
       . '<h1>404 — Không tìm thấy trang</h1>'
       . '<p>Đường dẫn bạn truy cập không hợp lệ hoặc không được phép.</p>'
       . '<p><a href="' . $homeUrl . '" style="color:#0D6E5C;font-weight:600;">Quay về trang chủ</a></p>'
       . '</body></html>';
    exit;
}

$targetRel = HAPPYKIDS_PAGE_ROUTES[$routeKey];
$rootReal  = realpath(__DIR__);
$fileReal  = realpath(__DIR__ . '/' . $targetRel);

if ($rootReal === false || $fileReal === false || strpos($fileReal, $rootReal . DIRECTORY_SEPARATOR) !== 0 || !is_file($fileReal)) {
    http_response_code(404);
    exit('Page not found');
}

$html = file_get_contents($fileReal);
if ($html === false) {
    http_response_code(500);
    exit('Unable to load page');
}

// 1. Chuyển các đường dẫn tương đối ../css/, ../js/, ../assets/ về frontend/... tính từ gốc dự án
$html = str_replace(
    ['"../css/', "'../css/", '"../js/', "'../js/", '"../assets/', "'../assets/"],
    ['"frontend/css/', "'frontend/css/", '"frontend/js/', "'frontend/js/", '"frontend/assets/', "'frontend/assets/"],
    $html
);

// 2. Chèn <base href="/HappyKids_HRM/"> (hoặc "/") và biến window.__APP_BASE__ để mọi URL sạch hoạt động đồng nhất
$baseTag = '<base href="' . htmlspecialchars($baseHref, ENT_QUOTES, 'UTF-8') . '">'
         . "\n  " . '<script>window.__APP_BASE__ = ' . json_encode($baseDir, JSON_UNESCAPED_SLASHES) . ';</script>';

if (stripos($html, '<base ') === false) {
    $html = preg_replace('/<head([^>]*)>/i', "<head$1>\n  " . $baseTag, $html, 1) ?? $html;
}

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
echo $html;
