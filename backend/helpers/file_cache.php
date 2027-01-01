<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * ATOMIC FILE CACHE — CACHE-ASIDE PATTERN (Chuyên đề 2 & 4)
 * - Ghi nguyên tử (tempnam + LOCK_EX + rename) chống đọc dữ liệu nửa chừng (torn reads).
 * - Tên file phẳng SHA-256 tiết kiệm inode trên shared hosting.
 * - Hỗ trợ TTL phân tầng & vô hiệu hóa chủ động (Explicit Write-Through Invalidation).
 * - Dọn rác giới hạn theo xác suất (Bounded Probabilistic GC).
 */
final class FileCache {
    private const GC_CHANCE_DENOMINATOR = 30;
    private const GC_MAX_FILES = 200;

    private static ?string $cacheDir = null;

    public static function setDirectory(string $dir): void {
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        self::$cacheDir = $dir;
    }

    private static function dir(): string {
        if (self::$cacheDir !== null) {
            return self::$cacheDir;
        }
        return Env::storagePath('cache');
    }

    private static function filePath(string $key): string {
        return self::dir() . DIRECTORY_SEPARATOR . 'c_' . hash('sha256', $key) . '.json';
    }

    public static function get(string $key, mixed $default = null): mixed {
        $file = self::filePath($key);
        if (!is_file($file)) {
            return $default;
        }
        $raw = @file_get_contents($file);
        if ($raw === false || $raw === '') {
            return $default;
        }
        $payload = json_decode($raw, true);
        if (!is_array($payload) || !isset($payload['expires_at']) || !array_key_exists('value', $payload)) {
            @unlink($file);
            return $default;
        }
        if ((int)$payload['expires_at'] < time()) {
            @unlink($file);
            return $default;
        }
        return $payload['value'];
    }

    public static function has(string $key): bool {
        $sentinel = new stdClass();
        return self::get($key, $sentinel) !== $sentinel;
    }

    public static function set(string $key, mixed $value, int $ttlSeconds = 300): bool {
        if ($ttlSeconds <= 0) {
            self::forget($key);
            return true;
        }

        $dir = self::dir();
        $target = self::filePath($key);
        $payload = json_encode([
            'key'        => $key,
            'created_at' => time(),
            'expires_at' => time() + $ttlSeconds,
            'value'      => $value,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        if ($payload === false) {
            return false;
        }

        // Atomic write-then-rename
        $tmp = @tempnam($dir, 'hkc_');
        if ($tmp === false) {
            return false;
        }

        $written = @file_put_contents($tmp, $payload, LOCK_EX);
        if ($written === false) {
            @unlink($tmp);
            return false;
        }

        @chmod($tmp, 0664);

        if (!@rename($tmp, $target)) {
            // Windows đôi khi cần xóa đích trước khi rename nếu file tồn tại
            @unlink($target);
            if (!@rename($tmp, $target)) {
                @unlink($tmp);
                return false;
            }
        }

        self::maybeGc();
        return true;
    }

    /**
     * Cache-Aside helper: hit -> trả về ngay; miss -> gọi $loader -> lưu cache -> trả về.
     */
    public static function remember(string $key, int $ttlSeconds, callable $loader): mixed {
        $sentinel = new stdClass();
        $cached = self::get($key, $sentinel);
        if ($cached !== $sentinel) {
            return $cached;
        }
        $fresh = $loader();
        self::set($key, $fresh, $ttlSeconds);
        return $fresh;
    }

    public static function forget(string $key): void {
        $file = self::filePath($key);
        if (is_file($file)) {
            @unlink($file);
        }
    }

    public static function forgetMany(array $keys): void {
        foreach ($keys as $key) {
            self::forget((string)$key);
        }
    }

    public static function maybeGc(): void {
        try {
            if (random_int(1, self::GC_CHANCE_DENOMINATOR) !== 1) {
                return;
            }
            $dir = self::dir();
            $files = @glob($dir . DIRECTORY_SEPARATOR . 'c_*.json') ?: [];
            $now = time();
            $inspected = 0;
            foreach ($files as $f) {
                if (++$inspected > self::GC_MAX_FILES) {
                    break;
                }
                $raw = @file_get_contents($f);
                if ($raw === false) {
                    continue;
                }
                $data = json_decode($raw, true);
                if (!is_array($data) || (int)($data['expires_at'] ?? 0) < $now) {
                    @unlink($f);
                }
            }
        } catch (Throwable $ignored) {}
    }
}
