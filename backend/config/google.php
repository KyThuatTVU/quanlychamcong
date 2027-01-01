<?php
declare(strict_types=1);

/**
 * CẤU HÌNH GOOGLE OAUTH 2.0 CLIENT ID & DANH SÁCH QUẢN TRỊ VIÊN MẶC ĐỊNH
 * Ưu tiên đọc từ biến môi trường (.env / .env.hosting), dự phòng tệp cấu hình nội bộ.
 */

require_once __DIR__ . '/../helpers/env.php';

Env::load();

$envClientId = trim((string)(Env::get('GOOGLE_CLIENT_ID', '') ?? ''));
if ($envClientId !== '' && $envClientId !== 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com') {
    define('GOOGLE_CLIENT_ID', $envClientId);
} else {
    define('GOOGLE_CLIENT_ID', 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com');
}

$envEmailsRaw = trim((string)(Env::get('GOOGLE_ALLOWED_EMAILS', 'happykidscanglong@gmail.com') ?? ''));
$parsedEmails = array_values(array_filter(array_map(
    static fn(string $e): string => strtolower(trim($e)),
    explode(',', $envEmailsRaw)
)));

if (empty($parsedEmails)) {
    $parsedEmails = ['happykidscanglong@gmail.com'];
}

$DEFAULT_ADMIN_EMAILS = $parsedEmails;
