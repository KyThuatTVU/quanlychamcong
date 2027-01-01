<?php
declare(strict_types=1);

/**
 * ENVIRONMENT PROFILE OVERLAY LOADER (Chuyên đề 4 & 6)
 * - Nạp `.env` mặc định cho local.
 * - Tự động nạp đè `.env.hosting` khi APP_PROFILE=hosting hoặc khi chạy trên domain production.
 * - Không bao giờ lưu bí mật trong mã nguồn.
 */
final class Env {
    private static bool $loaded = false;
    private static array $values = [];

    public static function projectRoot(): string {
        return dirname(__DIR__, 2);
    }

    public static function storagePath(string $sub = ''): string {
        $base = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage';
        $path = $sub !== '' ? $base . DIRECTORY_SEPARATOR . trim($sub, '/\\') : $base;
        if (!is_dir($path)) {
            @mkdir($path, 0775, true);
        }
        return $path;
    }

    public static function load(bool $force = false): void {
        if (self::$loaded && !$force) {
            return;
        }
        self::$loaded = true;
        self::$values = [];

        $root = self::projectRoot();
        $backendDir = dirname(__DIR__);

        // 1. Nạp cấu hình nền (.env)
        self::parseFile($root . DIRECTORY_SEPARATOR . '.env', false);
        self::parseFile($backendDir . DIRECTORY_SEPARATOR . '.env', false);

        // 2. Xác định profile: auto | local | hosting
        $profile = strtolower((string)(self::get('APP_PROFILE', 'auto') ?? 'auto'));
        $useHosting = ($profile === 'hosting') || ($profile === 'auto' && !self::isLocalHost());

        if ($useHosting) {
            // Overlay đè các giá trị production/hosting lên cấu hình nền
            self::parseFile($root . DIRECTORY_SEPARATOR . '.env.hosting', true);
            self::parseFile($backendDir . DIRECTORY_SEPARATOR . '.env.hosting', true);
        }
    }

    private static function parseFile(string $filePath, bool $override): void {
        if (!is_file($filePath) || !is_readable($filePath)) {
            return;
        }
        $lines = @file($filePath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            return;
        }

        foreach ($lines as $rawLine) {
            $line = trim($rawLine);
            if ($line === '' || $line[0] === '#') {
                continue;
            }
            if (stripos($line, 'export ') === 0) {
                $line = trim(substr($line, 7));
            }
            $eqPos = strpos($line, '=');
            if ($eqPos === false) {
                continue;
            }
            $key = trim(substr($line, 0, $eqPos));
            $val = trim(substr($line, $eqPos + 1));

            if ($key === '' || !preg_match('/^[A-Z0-9_]+$/i', $key)) {
                continue;
            }

            // Gỡ dấu nháy bao quanh nếu có
            $len = strlen($val);
            if ($len >= 2 && (($val[0] === '"' && $val[$len - 1] === '"') || ($val[0] === "'" && $val[$len - 1] === "'"))) {
                $val = substr($val, 1, -1);
            } else {
                // Cắt comment nội tuyến dạng `VALUE # comment`
                $hashPos = strpos($val, ' #');
                if ($hashPos !== false) {
                    $val = trim(substr($val, 0, $hashPos));
                }
            }

            if ($override || !array_key_exists($key, self::$values)) {
                self::$values[$key] = $val;
            }
        }
    }

    public static function get(string $key, ?string $default = null): ?string {
        self::load();
        if (array_key_exists($key, self::$values)) {
            return self::$values[$key];
        }
        $envVal = getenv($key);
        if ($envVal !== false) {
            return (string)$envVal;
        }
        if (isset($_ENV[$key])) {
            return (string)$_ENV[$key];
        }
        return $default;
    }

    public static function bool(string $key, bool $default = false): bool {
        $raw = self::get($key);
        if ($raw === null || $raw === '') {
            return $default;
        }
        $val = strtolower(trim($raw));
        if (in_array($val, ['1', 'true', 'yes', 'on'], true)) {
            return true;
        }
        if (in_array($val, ['0', 'false', 'no', 'off'], true)) {
            return false;
        }
        return $default;
    }

    public static function int(string $key, int $default = 0): int {
        $raw = self::get($key);
        if ($raw === null || $raw === '' || !is_numeric($raw)) {
            return $default;
        }
        return (int)$raw;
    }

    public static function isLocalHost(): bool {
        if (PHP_SAPI === 'cli') {
            $env = strtolower((string)(self::$values['APP_ENV'] ?? getenv('APP_ENV') ?: 'local'));
            return $env !== 'production';
        }
        $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? $_SERVER['SERVER_NAME'] ?? 'localhost'));
        $hostOnly = preg_replace('/:\d+$/', '', $host) ?? $host;
        return in_array($hostOnly, ['localhost', '127.0.0.1', '::1'], true)
            || str_ends_with($hostOnly, '.local')
            || str_ends_with($hostOnly, '.test');
    }

    public static function isHttpsRequest(): bool {
        if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') {
            return true;
        }
        if ((int)($_SERVER['SERVER_PORT'] ?? 0) === 443) {
            return true;
        }
        $xfp = strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
        if ($xfp === 'https') {
            return true;
        }
        $xfs = strtolower((string)($_SERVER['HTTP_X_FORWARDED_SSL'] ?? ''));
        return $xfs === 'on';
    }

    public static function detectedOrigin(): ?string {
        $host = trim((string)($_SERVER['HTTP_HOST'] ?? ''));
        if ($host === '') {
            return null;
        }
        $scheme = self::isHttpsRequest() ? 'https' : 'http';
        return $scheme . '://' . strtolower($host);
    }

    public static function isDebug(): bool {
        return self::bool('APP_DEBUG', false) && self::isLocalHost();
    }

    /**
     * Fail-Fast Production Config Guard (Chuyên đề 7.1):
     * Tự động tắt hiển thị lỗi PHP trên production và chặn vận hành nếu cấu hình production mất an toàn.
     */
    public static function assertSafeProductionConfig(): void {
        static $checked = false;
        if ($checked) {
            return;
        }
        $checked = true;
        self::load();

        if (self::isLocalHost()) {
            return;
        }

        // Luôn tắt display_errors trên môi trường hosting/production
        @ini_set('display_errors', '0');
        @ini_set('display_startup_errors', '0');

        $issues = [];
        if (self::bool('APP_DEBUG', false)) {
            $issues[] = 'APP_DEBUG=true on production';
        }
        $dbPass = (string)(self::get('DB_PASS', '') ?? '');
        if ($dbPass === '') {
            $issues[] = 'DB_PASS is empty on production';
        }
        $cors = trim((string)(self::get('CORS_ORIGIN', '') ?? ''));
        if ($cors === '*') {
            $issues[] = 'CORS_ORIGIN=* is disallowed with credentials';
        }

        if (!empty($issues)) {
            if (class_exists('AppLogger')) {
                AppLogger::error('Unsafe production configuration detected', ['issues' => $issues]);
            }
            if (self::bool('STRICT_PROD_FAIL_FAST', false)) {
                if (!headers_sent()) {
                    http_response_code(503);
                    header('Content-Type: application/json; charset=utf-8');
                }
                echo json_encode([
                    'status'  => 'error',
                    'message' => 'Hệ thống tạm dừng để hoàn tất cấu hình bảo mật máy chủ.',
                    'data'    => null,
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }
    }
}
