<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/auth.php';
require_once __DIR__ . '/../helpers/security.php';
require_once __DIR__ . '/../helpers/rate_limiter.php';
require_once __DIR__ . '/../models/User.php';

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$action = (string)($_GET['action'] ?? 'login');

// 1. LẤY CLIENT ID GOOGLE (chỉ đọc, công khai cho trang đăng nhập)
if ($action === 'get_client_id') {
    AuthHelper::releaseSession();
    $clientId = AuthHelper::getClientId();
    $isConfigured = ($clientId !== '' && $clientId !== 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com');
    jsonResponse('success', [
        'client_id'     => $clientId,
        'is_configured' => $isConfigured
    ]);
}

// 2. LƯU CLIENT ID GOOGLE (Chỉ SUPER_ADMIN + POST + CSRF)
if ($action === 'save_client_id') {
    if ($method !== 'POST') {
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
    }
    AuthHelper::requireRoles(['SUPER_ADMIN']);
    CsrfGuard::verify();

    $input = getJsonInput();
    $newClientId = trim((string)($input['client_id'] ?? ''));
    if ($newClientId === '') {
        jsonResponse('error', null, 'Vui lòng nhập Google Client ID', 400);
    }
    if (!preg_match('/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/', $newClientId)) {
        jsonResponse('error', null, 'Google Client ID không đúng định dạng (*.apps.googleusercontent.com)', 400);
    }
    $saved = AuthHelper::saveClientId($newClientId);
    if ($saved) {
        jsonResponse('success', ['client_id' => $newClientId], 'Lưu Google Client ID thành công');
    } else {
        jsonResponse('error', null, 'Không thể ghi file cấu hình Client ID', 500);
    }
}

// 3. ĐĂNG XUẤT (Bắt buộc POST + CSRF để chống CSRF logout qua GET)
if ($action === 'logout') {
    if ($method !== 'POST') {
        jsonResponse('error', null, 'Vui lòng gửi yêu cầu POST để đăng xuất', 405);
    }
    CsrfGuard::verify();
    $currentUser = AuthHelper::getCurrentUser(false);
    AppLogger::info('User logged out', ['user_id' => $currentUser['id'] ?? null, 'username' => $currentUser['username'] ?? null]);
    AuthHelper::logout();
    jsonResponse('success', null, 'Đã đăng xuất thành công');
}

// 4. DANH SÁCH TÀI KHOẢN NGƯỜI DÙNG (Chỉ SUPER_ADMIN)
if ($action === 'get_users') {
    AuthHelper::requireRoles(['SUPER_ADMIN']);
    AuthHelper::releaseSession();

    try {
        $userModel = new User();
        $users = $userModel->getAll();
        jsonResponse('success', $users);
    } catch (Throwable $e) {
        safeErrorResponse($e, 'Lỗi lấy danh sách tài khoản');
    }
}

// 5. THÊM TÀI KHOẢN MỚI (Chỉ SUPER_ADMIN + POST + CSRF)
if ($action === 'add_user') {
    if ($method !== 'POST') {
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
    }
    $currentUser = AuthHelper::requireRoles(['SUPER_ADMIN']);
    CsrfGuard::verify();

    $input = getJsonInput();
    try {
        $userModel = new User();
        $newUser = $userModel->createAccount($input, $currentUser);
        jsonResponse('success', $newUser, 'Đã tạo tài khoản thành công');
    } catch (Throwable $e) {
        businessOrSafeErrorResponse($e, 'Không thể tạo tài khoản');
    }
}

// 6. XÓA TÀI KHOẢN (Chỉ SUPER_ADMIN + POST + CSRF)
if ($action === 'delete_user') {
    if ($method !== 'POST' && $method !== 'DELETE') {
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
    }
    $currentUser = AuthHelper::requireRoles(['SUPER_ADMIN']);
    CsrfGuard::verify();

    $input = getJsonInput();
    $userId = (int)($input['id'] ?? 0);
    if ($userId <= 0) {
        jsonResponse('error', null, 'Thiếu ID tài khoản cần xóa', 400);
    }

    try {
        $userModel = new User();
        $userModel->deleteUser($userId, $currentUser);
        jsonResponse('success', ['id' => $userId], 'Đã xóa tài khoản thành công');
    } catch (Throwable $e) {
        businessOrSafeErrorResponse($e, 'Không thể xóa tài khoản');
    }
}

// 7. ĐĂNG NHẬP BẰNG TÊN ĐĂNG NHẬP / EMAIL VÀ MẬT KHẨU (POST + CSRF + Rate Limit 2 tầng)
if ($action === 'login_password') {
    if ($method !== 'POST') {
        jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
    }
    CsrfGuard::verify();

    $clientIp = RateLimiter::clientIp();
    RateLimiter::enforce('login_ip', $clientIp, 20, 300, 'Quá nhiều lượt thử đăng nhập từ địa chỉ IP này.');

    $input = getJsonInput();
    $login = trim((string)($input['login'] ?? ($input['email'] ?? ($input['username'] ?? ''))));
    $password = (string)($input['password'] ?? '');

    if ($login === '' || trim($password) === '') {
        jsonResponse('error', null, 'Vui lòng nhập tên đăng nhập / email và mật khẩu', 400);
    }

    $accountKey = strtolower($login);
    RateLimiter::enforce('login_account', $accountKey, 5, 900, 'Tài khoản này đã thử sai quá nhiều lần. Vui lòng thử lại sau 15 phút.');

    try {
        $userModel = new User();
        $authResult = $userModel->authenticateWithHash($login, trim($password));

        if (!$authResult) {
            AppLogger::warning('Failed password login attempt', ['login' => $accountKey]);
            jsonResponse('error', null, 'Tên đăng nhập hoặc mật khẩu không chính xác', 401);
        }

        $user = $authResult['user'];
        if (($user['status'] ?? '') === 'BLOCKED') {
            jsonResponse('error', null, 'Tài khoản của bạn đã bị khóa', 403);
        }

        // Đăng nhập thành công -> xóa bộ đếm thất bại theo tài khoản
        RateLimiter::clear('login_account', $accountKey);

        AuthHelper::setCurrentUser($user, $authResult['password_hash'] ?? null);
        AppLogger::info('Password login succeeded', ['user_id' => $user['id'] ?? null, 'role' => $user['role'] ?? null]);
        $newCsrf = CsrfGuard::getToken();
        header('X-CSRF-Token: ' . $newCsrf);

        jsonResponse('success', [
            'user'       => $user,
            'csrf_token' => $newCsrf,
        ], 'Đăng nhập thành công');
    } catch (Throwable $e) {
        safeErrorResponse($e, 'Lỗi hệ thống khi đăng nhập');
    }
}

// 8. XỬ LÝ ĐĂNG NHẬP GOOGLE OAUTH (POST + CSRF + Rate Limit + Xác thực chuẩn Google)
if ($method !== 'POST') {
    jsonResponse('error', null, 'Phương thức không được hỗ trợ', 405);
}
CsrfGuard::verify();

$clientIp = RateLimiter::clientIp();
RateLimiter::enforce('login_google_ip', $clientIp, 20, 300, 'Quá nhiều yêu cầu xác thực Google từ IP này.');

$input = getJsonInput();
$credential = trim((string)($input['credential'] ?? ''));

if ($credential === '') {
    jsonResponse('error', null, 'Thiếu thông tin xác thực Google (credential)', 400);
}

$googleData = AuthHelper::verifyGoogleIdToken($credential);
if (!$googleData) {
    jsonResponse('error', null, 'Xác thực Google ID Token không hợp lệ hoặc đã hết hạn', 401);
}

try {
    $userModel = new User();
    $user = $userModel->findOrCreateFromGoogle($googleData);
    AuthHelper::setCurrentUser($user, null);
    AppLogger::info('Google OAuth login succeeded', ['user_id' => $user['id'] ?? null, 'role' => $user['role'] ?? null]);
    $newCsrf = CsrfGuard::getToken();
    header('X-CSRF-Token: ' . $newCsrf);

    jsonResponse('success', [
        'user'       => $user,
        'csrf_token' => $newCsrf,
    ], 'Đăng nhập Google thành công');
} catch (Throwable $e) {
    businessOrSafeErrorResponse($e, 'Không thể xác thực tài khoản Google', 403);
}
