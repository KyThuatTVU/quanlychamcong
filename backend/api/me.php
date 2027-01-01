<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../helpers/security.php';

$action = (string)($_GET['action'] ?? '');

// Endpoint cấp CSRF Token cho trang đăng nhập & client SPA trước khi gửi POST/PUT/DELETE
if ($action === 'csrf') {
    $token = CsrfGuard::getToken();
    AuthHelper::releaseSession();
    header('X-CSRF-Token: ' . $token);
    jsonResponse('success', ['csrf_token' => $token], 'CSRF token ready');
}

$user = AuthHelper::getCurrentUser(true);
$csrfToken = CsrfGuard::getToken();
AuthHelper::releaseSession();
header('X-CSRF-Token: ' . $csrfToken);

if (!$user) {
    jsonResponse('unauthenticated', ['csrf_token' => $csrfToken], 'Chưa đăng nhập', 401);
}

$user['csrf_token'] = $csrfToken;
jsonResponse('success', $user, 'Đã xác thực');
