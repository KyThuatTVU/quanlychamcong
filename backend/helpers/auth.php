<?php
declare(strict_types=1);

/**
 * AUTHENTICATION, HARDENED SESSION, RBAC & BRANCH ISOLATION HELPER
 * Áp dụng Chuyên đề 1, 4 & 6:
 * - Hardened Session (private path, strict mode, HttpOnly, SameSite=Lax, auto Secure on HTTPS).
 * - Session Fixation protection (session_regenerate_id(true) khi đăng nhập).
 * - Password Fingerprint verification (tự động thu hồi phiên khi mật khẩu thay đổi).
 * - Early Session Lock Release (session_write_close() cho API GET).
 * - Xác thực Google ID Token chuẩn mực (bật SSL verification, kiểm tra aud/iss/exp/email_verified, bỏ fallback giải mã không chữ ký).
 * - Kiểm soát RBAC & cô lập chi nhánh (Branch Isolation) trên toàn bộ API.
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/logger.php';
require_once __DIR__ . '/security.php';
require_once __DIR__ . '/../config/google.php';
require_once __DIR__ . '/../config/database.php';

class AuthHelper {
    private static ?array $verifiedUserCache = null;
    private static bool $verifiedCacheSet = false;
    private static bool $lastDbCheckFailed = false;

    public static function startSession(): void {
        if (session_status() !== PHP_SESSION_NONE) {
            return;
        }

        // Lưu session vào thư mục riêng trong backend/storage/sessions (được .htaccess chặn truy cập)
        $sessionDir = Env::storagePath('sessions');
        if (is_dir($sessionDir) && is_writable($sessionDir)) {
            @ini_set('session.save_path', $sessionDir);
        }

        $ttl = max(1800, Env::int('SESSION_TTL_SECONDS', 28800)); // Mặc định 8 giờ
        @ini_set('session.use_strict_mode', '1');
        @ini_set('session.use_only_cookies', '1');
        @ini_set('session.use_trans_sid', '0');
        @ini_set('session.gc_maxlifetime', (string)$ttl);

        $securePref = strtolower((string)(Env::get('SESSION_SECURE', 'auto') ?? 'auto'));
        $isSecure = ($securePref === 'true' || $securePref === '1')
            ? true
            : (($securePref === 'false' || $securePref === '0') ? false : Env::isHttpsRequest());

        session_name('HAPPYKIDS_SID');
        session_set_cookie_params([
            'lifetime' => 0,
            'path'     => '/',
            'secure'   => $isSecure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        session_start();
    }

    /**
     * Giải phóng khóa phiên sớm cho các API chỉ đọc (GET) giúp tránh nghẽn đồng thời.
     */
    public static function releaseSession(): void {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
    }

    public static function getClientId(): string {
        $configFile = __DIR__ . '/../config/google_client_id.txt';
        if (is_file($configFile)) {
            $id = trim((string)@file_get_contents($configFile));
            if ($id !== '' && $id !== 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com') {
                return $id;
            }
        }
        return defined('GOOGLE_CLIENT_ID') ? GOOGLE_CLIENT_ID : '';
    }

    public static function saveClientId(string $clientId): bool {
        $clientId = trim($clientId);
        // Chỉ chấp nhận định dạng Google OAuth Client ID hợp lệ
        if (!preg_match('/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/', $clientId)) {
            return false;
        }
        $configFile = __DIR__ . '/../config/google_client_id.txt';
        return @file_put_contents($configFile, $clientId, LOCK_EX) !== false;
    }

    /**
     * Xác thực Google ID Token trực tiếp qua Google tokeninfo endpoint.
     * BẮT BUỘC xác minh TLS/SSL, aud (Client ID), iss, exp và email_verified.
     * TUYỆT ĐỐI KHÔNG giải mã JWT base64 không kiểm chứng chữ ký!
     */
    public static function verifyGoogleIdToken(string $idToken): ?array {
        $idToken = trim($idToken);
        if ($idToken === '' || substr_count($idToken, '.') !== 2) {
            return null;
        }

        $expectedClientId = self::getClientId();
        if ($expectedClientId === '' || $expectedClientId === 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com') {
            AppLogger::warning('Google login attempted before Client ID is configured');
            return null;
        }

        $url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($idToken);
        $response = false;
        $httpCode = 0;

        if (function_exists('curl_init')) {
            $ch = curl_init();
            curl_setopt_array($ch, [
                CURLOPT_URL            => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
                CURLOPT_TIMEOUT        => 8,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_PROTOCOLS      => CURLPROTO_HTTPS,
            ]);
            $response = curl_exec($ch);
            $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $curlErr  = curl_error($ch);
            curl_close($ch);

            if ($response === false) {
                AppLogger::error('Google tokeninfo cURL failed', ['curl_error' => $curlErr]);
                return null;
            }
        } else {
            $context = stream_context_create([
                'http' => ['timeout' => 8, 'ignore_errors' => true],
                'ssl'  => ['verify_peer' => true, 'verify_peer_name' => true],
            ]);
            $response = @file_get_contents($url, false, $context);
            $httpCode = ($response !== false) ? 200 : 0;
        }

        if ($httpCode !== 200 || !is_string($response) || $response === '') {
            AppLogger::warning('Google tokeninfo rejected token', ['http_code' => $httpCode]);
            return null;
        }

        $data = json_decode($response, true);
        if (!is_array($data)) {
            return null;
        }

        // 1. Xác minh audience (aud) khớp đúng Google Client ID của ứng dụng
        $aud = (string)($data['aud'] ?? '');
        if ($aud === '' || !hash_equals($expectedClientId, $aud)) {
            AppLogger::warning('Google ID token aud mismatch');
            return null;
        }

        // 2. Xác minh issuer (iss)
        $iss = (string)($data['iss'] ?? '');
        if (!in_array($iss, ['https://accounts.google.com', 'accounts.google.com'], true)) {
            AppLogger::warning('Google ID token invalid issuer', ['iss' => $iss]);
            return null;
        }

        // 3. Xác minh hạn dùng (exp)
        $exp = (int)($data['exp'] ?? 0);
        if ($exp <= time()) {
            return null;
        }

        // 4. Xác minh email đã được Google xác thực
        $emailVerified = $data['email_verified'] ?? false;
        if ($emailVerified !== true && $emailVerified !== 'true' && $emailVerified !== '1') {
            return null;
        }

        $email = strtolower(trim((string)($data['email'] ?? '')));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return null;
        }

        return [
            'google_id' => (string)($data['sub'] ?? ''),
            'email'     => $email,
            'name'      => trim((string)($data['name'] ?? explode('@', $email)[0])),
            'avatar'    => (string)($data['picture'] ?? ''),
        ];
    }

    /**
     * Lưu phiên người dùng sau khi xác thực thành công:
     * - Chống Session Fixation bằng session_regenerate_id(true).
     * - Lưu password_fingerprint để tự động hủy phiên cũ khi mật khẩu đổi.
     * - Xoay vòng CSRF token mới.
     */
    public static function setCurrentUser(array $user, ?string $passwordHash = null): void {
        self::startSession();
        session_regenerate_id(true);

        unset($user['password']);
        $_SESSION['user'] = $user;
        $_SESSION['login_at'] = time();
        $_SESSION['last_activity'] = time();
        $_SESSION['password_fingerprint'] = ($passwordHash !== null && $passwordHash !== '')
            ? hash('sha256', $passwordHash)
            : '';

        CsrfGuard::rotateToken();

        self::$verifiedUserCache = $user;
        self::$verifiedCacheSet = true;
    }

    /**
     * Lấy thông tin user đang đăng nhập, đồng thời đối chiếu lại với DB:
     * - Kiểm tra timeout phiên.
     * - Kiểm tra user vẫn tồn tại & status = ACTIVE.
     * - Kiểm tra password_fingerprint khớp mật khẩu hiện tại trong DB.
     */
    public static function getCurrentUser(bool $verifyDb = true): ?array {
        self::startSession();

        if (empty($_SESSION['user']) || !is_array($_SESSION['user'])) {
            return null;
        }

        $ttl = max(1800, Env::int('SESSION_TTL_SECONDS', 28800));
        $lastActivity = (int)($_SESSION['last_activity'] ?? $_SESSION['login_at'] ?? 0);
        if ($lastActivity > 0 && (time() - $lastActivity) > $ttl) {
            self::logout();
            return null;
        }

        if (!$verifyDb) {
            return $_SESSION['user'];
        }

        if (self::$verifiedCacheSet) {
            return self::$verifiedUserCache;
        }

        $userId = (int)($_SESSION['user']['id'] ?? 0);
        if ($userId <= 0) {
            self::logout();
            return null;
        }

        try {
            $db = Database::getConnection();
            $stmt = $db->prepare("
                SELECT u.id, u.google_id, u.username, u.email, u.name, u.avatar, u.role, u.branch_id,
                       u.employee_id, u.status, u.password, b.name AS branch_name
                FROM users u
                LEFT JOIN branches b ON u.branch_id = b.id
                WHERE u.id = :id
                LIMIT 1
            ");
            $stmt->execute([':id' => $userId]);
            $row = $stmt->fetch();

            if (!$row || ($row['status'] ?? '') !== 'ACTIVE') {
                self::logout();
                self::$verifiedUserCache = null;
                self::$verifiedCacheSet = true;
                return null;
            }

            // Đối chiếu Password Fingerprint nếu tài khoản đăng nhập bằng mật khẩu
            $sessionFp = (string)($_SESSION['password_fingerprint'] ?? '');
            $dbHash = (string)($row['password'] ?? '');
            if ($sessionFp !== '' && $dbHash !== '') {
                $currentFp = hash('sha256', $dbHash);
                if (!hash_equals($sessionFp, $currentFp)) {
                    AppLogger::warning('Session revoked due to password fingerprint mismatch', ['user_id' => $userId]);
                    self::logout();
                    self::$verifiedUserCache = null;
                    self::$verifiedCacheSet = true;
                    return null;
                }
            }

            unset($row['password']);
            $_SESSION['user'] = $row;
            $_SESSION['last_activity'] = time();

            self::$lastDbCheckFailed = false;
            self::$verifiedUserCache = $row;
            self::$verifiedCacheSet = true;
            return $row;
        } catch (Throwable $e) {
            // Fail-closed (Chuyên đề 3): không cho qua khi DB lỗi, trả 503 ở requireAuth()
            self::$lastDbCheckFailed = true;
            AppLogger::error('Session DB verification failed (fail-closed 503)', ['user_id' => $userId], $e);
            return null;
        }
    }

    public static function requireAuth(): array {
        self::$lastDbCheckFailed = false;
        $user = self::getCurrentUser(true);
        if (!$user) {
            if (self::$lastDbCheckFailed) {
                jsonResponse('error', null, 'Không thể xác minh trạng thái tài khoản lúc này. Vui lòng thử lại sau.', 503);
            }
            jsonResponse('unauthenticated', null, 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập.', 401);
        }
        return $user;
    }

    public static function requireRoles(array $allowedRoles): array {
        $user = self::requireAuth();
        $role = (string)($user['role'] ?? '');
        if (!in_array($role, $allowedRoles, true)) {
            AppLogger::warning('Forbidden role access attempt', [
                'user_id'       => $user['id'] ?? null,
                'role'          => $role,
                'allowed_roles' => $allowedRoles,
            ]);
            jsonResponse('error', null, 'Bạn không có quyền thực hiện thao tác này.', 403);
        }
        return $user;
    }

    public static function requireWriteAccess(): array {
        $user = self::requireAuth();
        if (($user['role'] ?? '') === 'VIEWER') {
            jsonResponse('error', null, 'Tài khoản Người xem (VIEWER) chỉ có quyền xem dữ liệu, không được chỉnh sửa.', 403);
        }
        return $user;
    }

    /**
     * Xác định chi nhánh bị ràng buộc cho người dùng (null = toàn hệ thống / không giới hạn).
     */
    public static function getLockedBranchId(array $user): ?int {
        $role = (string)($user['role'] ?? '');
        if ($role === 'SUPER_ADMIN') {
            return null;
        }
        if ($role === 'ADMIN_CANGLONG') {
            return !empty($user['branch_id']) ? (int)$user['branch_id'] : 1;
        }
        if ($role === 'ADMIN_TANNHUT') {
            return !empty($user['branch_id']) ? (int)$user['branch_id'] : 2;
        }
        // STAFF / VIEWER nếu được gán chi nhánh cụ thể thì cô lập theo chi nhánh đó
        if (!empty($user['branch_id'])) {
            return (int)$user['branch_id'];
        }
        return null;
    }

    /**
     * Ép branch_id hợp lệ theo phạm vi người dùng; trả 403 nếu cố truy cập chi nhánh trái phép.
     */
    public static function assertBranchAccess(array $user, int $targetBranchId): int {
        $locked = self::getLockedBranchId($user);
        if ($locked !== null && $targetBranchId > 0 && $targetBranchId !== $locked) {
            AppLogger::warning('Cross-branch access denied', [
                'user_id'       => $user['id'] ?? null,
                'role'          => $user['role'] ?? '',
                'locked_branch' => $locked,
                'target_branch' => $targetBranchId,
            ]);
            jsonResponse('error', null, 'Bạn không có quyền truy cập dữ liệu của chi nhánh này.', 403);
        }
        return $locked ?? ($targetBranchId > 0 ? $targetBranchId : 1);
    }

    public static function logout(): void {
        self::startSession();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(
                session_name(),
                '',
                [
                    'expires'  => time() - 42000,
                    'path'     => $params['path'] ?? '/',
                    'domain'   => $params['domain'] ?? '',
                    'secure'   => (bool)($params['secure'] ?? false),
                    'httponly' => true,
                    'samesite' => $params['samesite'] ?? 'Lax',
                ]
            );
        }
        session_destroy();
        self::$verifiedUserCache = null;
        self::$verifiedCacheSet = false;
    }
}
