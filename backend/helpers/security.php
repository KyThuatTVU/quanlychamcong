<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/logger.php';

/**
 * SECURITY HEADERS, REQUEST SIZE GUARD & DUAL-LAYER CSRF GUARD
 * Áp dụng Chuyên đề 1, 4 & 6.
 */
final class SecurityHeaders {
    private static bool $applied = false;

    public static function apply(bool $isApi = true): void {
        if (self::$applied || PHP_SAPI === 'cli' || headers_sent()) {
            return;
        }
        self::$applied = true;

        @header_remove('X-Powered-By');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: DENY');
        header('X-XSS-Protection: 0');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()');
        header('Cross-Origin-Opener-Policy: same-origin-allow-popups');
        header('Cross-Origin-Resource-Policy: same-site');

        if ($isApi) {
            header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
            header('Cache-Control: no-store, no-cache, must-revalidate, private');
            header('Pragma: no-cache');
        } else {
            // CSP cho các trang HTML (tương thích Google Sign-In, Google Fonts, Lucide Icons, Chart.js, VietQR)
            $csp = implode('; ', [
                "default-src 'self'",
                "script-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net https://accounts.google.com https://apis.google.com",
                "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
                "font-src 'self' https://fonts.gstatic.com data:",
                "img-src 'self' data: blob: https://ui-avatars.com https://*.googleusercontent.com https://img.vietqr.io",
                "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com",
                "frame-src https://accounts.google.com",
                "object-src 'none'",
                "frame-ancestors 'none'",
                "base-uri 'self'",
                "form-action 'self'",
            ]);
            header('Content-Security-Policy: ' . $csp);
        }

        if (Env::isHttpsRequest() && !Env::isLocalHost()) {
            header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
        }
    }
}

final class RequestGuard {
    public static function enforce(int $maxBytes = 8388608): void {
        if (PHP_SAPI === 'cli') {
            return;
        }
        $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
        if ($contentLength > $maxBytes) {
            AppLogger::warning('Request body exceeded size limit', [
                'content_length' => $contentLength,
                'max_bytes'      => $maxBytes,
            ]);
            if (function_exists('jsonResponse')) {
                jsonResponse('error', null, 'Dữ liệu gửi lên vượt quá giới hạn cho phép (8MB).', 413);
            }
            http_response_code(413);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['status' => 'error', 'message' => 'Payload Too Large'], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }
}

final class CsrfGuard {
    private const SESSION_KEY = 'hk_csrf_token';

    public static function getToken(): string {
        if (session_status() === PHP_SESSION_NONE && class_exists('AuthHelper')) {
            AuthHelper::startSession();
        }
        if (empty($_SESSION[self::SESSION_KEY]) || !is_string($_SESSION[self::SESSION_KEY])) {
            $_SESSION[self::SESSION_KEY] = bin2hex(random_bytes(32));
        }
        return $_SESSION[self::SESSION_KEY];
    }

    public static function rotateToken(): string {
        if (session_status() === PHP_SESSION_NONE && class_exists('AuthHelper')) {
            AuthHelper::startSession();
        }
        $_SESSION[self::SESSION_KEY] = bin2hex(random_bytes(32));
        return $_SESSION[self::SESSION_KEY];
    }

    public static function extractOrigin(string $url): ?string {
        $parts = parse_url(trim($url));
        if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
            return null;
        }
        $origin = strtolower($parts['scheme']) . '://' . strtolower($parts['host']);
        if (!empty($parts['port'])) {
            $port = (int)$parts['port'];
            $isDefault = ($parts['scheme'] === 'http' && $port === 80) || ($parts['scheme'] === 'https' && $port === 443);
            if (!$isDefault) {
                $origin .= ':' . $port;
            }
        }
        return $origin;
    }

    public static function isOriginTrusted(?string $originHeader, ?string $refererHeader, ?string $expectedOrigin, bool $requireSource = false): bool {
        if ($expectedOrigin === null || $expectedOrigin === '') {
            return true;
        }
        $expected = strtolower($expectedOrigin);

        if ($originHeader !== null && trim($originHeader) !== '' && strtolower(trim($originHeader)) !== 'null') {
            $parsed = self::extractOrigin($originHeader);
            return $parsed !== null && hash_equals($expected, $parsed);
        }

        if ($refererHeader !== null && trim($refererHeader) !== '') {
            $parsed = self::extractOrigin($refererHeader);
            return $parsed !== null && hash_equals($expected, $parsed);
        }

        return !$requireSource;
    }

    /**
     * Xác thực CSRF 2 lớp (Origin/Referer + X-CSRF-Token bằng hash_equals).
     * Bỏ qua các phương thức đọc an toàn (GET, HEAD, OPTIONS).
     */
    public static function verify(): void {
        $method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }

        // Lớp 1: Kiểm tra Origin / Referer cùng nguồn
        if (Env::bool('CSRF_CHECK_ORIGIN', true)) {
            $expected = Env::detectedOrigin();
            $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
            $referer = $_SERVER['HTTP_REFERER'] ?? null;
            $requireSource = Env::bool('CSRF_REQUIRE_SOURCE', !Env::isLocalHost());

            if (!self::isOriginTrusted($origin, $referer, $expected, $requireSource)) {
                AppLogger::warning('CSRF Origin/Referer check failed', [
                    'origin'   => $origin,
                    'referer'  => $referer,
                    'expected' => $expected,
                ]);
                self::reject('Yêu cầu không hợp lệ (nguồn gốc Origin/Referer không khớp).');
            }
        }

        // Lớp 2: Kiểm tra X-CSRF-Token khớp với token lưu trong Session bằng hash_equals
        $sessionToken = self::getToken();
        $provided = trim((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['_csrf'] ?? '')));

        if ($provided === '' || !hash_equals($sessionToken, $provided)) {
            AppLogger::warning('CSRF token mismatch or missing', [
                'has_token' => $provided !== '',
            ]);
            self::reject('Phiên bảo mật (CSRF Token) đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.');
        }
    }

    private static function reject(string $message): void {
        if (!headers_sent()) {
            // Cấp mã 419 tường minh tương thích Apache/mod_php (Chuyên đề 4)
            header('HTTP/1.1 419 Authentication Timeout', true, 419);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode([
            'status'    => 'error',
            'code'      => 'CSRF_MISMATCH',
            'message'   => $message,
            'data'      => null,
            'timestamp' => date('Y-m-d H:i:s'),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

/**
 * SERVER-SIDE RECURSIVE XSS INPUT GUARD (Chuyên đề 4.1)
 * Quét đệ quy mọi trường văn bản gửi lên qua POST/PUT/PATCH để chặn Stored/Reflected XSS
 * trước khi chạm tầng nghiệp vụ và CSDL.
 */
final class XssInputGuard {
    private const DANGEROUS_PATTERNS = [
        '/<\s*\/?\s*script\b/i',
        '/<\s*(iframe|object|embed|applet|svg|math|base|form|meta|link)\b/i',
        '/<[^>]*\bon[a-z]{2,}\s*=/i',
        '/\bon(error|load|click|mouseover|mouseenter|focus|blur|input|change|submit|toggle|animationstart|pointerenter)\s*=/i',
        '/\b(javascript|vbscript)\s*:/i',
        '/data\s*:\s*text\/html/i',
        '/\bsrcdoc\s*=/i',
    ];

    // Các khóa kỹ thuật được bỏ qua (ví dụ Google ID Token JWT chỉ gồm Base64URL)
    private const SKIP_KEYS = ['credential', 'id_token', 'password', 'account_password'];

    public static function findViolation(mixed $value, string $path = '', int $depth = 0): ?string {
        if ($depth > 8) {
            return null;
        }
        if (is_array($value)) {
            foreach ($value as $k => $v) {
                $keyStr = is_string($k) ? $k : (string)$k;
                if (in_array(strtolower($keyStr), self::SKIP_KEYS, true)) {
                    continue;
                }
                $childPath = $path === '' ? $keyStr : ($path . '.' . $keyStr);
                $hit = self::findViolation($v, $childPath, $depth + 1);
                if ($hit !== null) {
                    return $hit;
                }
            }
            return null;
        }
        if (is_string($value) && $value !== '') {
            foreach (self::DANGEROUS_PATTERNS as $pattern) {
                if (preg_match($pattern, $value) === 1) {
                    return $path !== '' ? $path : 'payload';
                }
            }
        }
        return null;
    }

    public static function assertSafe(array $payload): void {
        $field = self::findViolation($payload);
        if ($field !== null) {
            AppLogger::warning('XSS payload blocked by XssInputGuard', ['field' => $field]);
            if (function_exists('jsonResponse')) {
                jsonResponse('error', null, 'Dữ liệu đầu vào chứa ký tự/mã thực thi không hợp lệ và đã bị chặn.', 400);
            }
            http_response_code(400);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode(['status' => 'error', 'code' => 'XSS_BLOCKED', 'message' => 'Invalid input detected.']);
            exit;
        }
    }
}
