<?php
declare(strict_types=1);

/**
 * CẤU HÌNH KẾT NỐI CƠ SỞ DỮ LIỆU MYSQL / MARIADB (Chuyên đề 1, 4 & 6)
 * - Nạp cấu hình từ .env (local) và tự động overlay .env.hosting (production).
 * - Không lưu mật khẩu production trong mã nguồn.
 * - Tắt emulate prepares, thiết lập timeout 5s, ẩn chi tiết lỗi SQL khỏi client.
 */

require_once __DIR__ . '/../helpers/env.php';
require_once __DIR__ . '/../helpers/logger.php';

Env::load();

if (!defined('DB_HOST')) {
    $defaultHost = Env::isLocalHost() ? '127.0.0.1' : '';
    define('DB_HOST', (string)(Env::get('DB_HOST', $defaultHost) ?? $defaultHost));
}
if (!defined('DB_PORT')) {
    define('DB_PORT', (string)(Env::get('DB_PORT', '3306') ?? '3306'));
}
if (!defined('DB_NAME')) {
    $defaultName = Env::isLocalHost() ? 'happykids_hrm' : '';
    define('DB_NAME', (string)(Env::get('DB_NAME', $defaultName) ?? $defaultName));
}
if (!defined('DB_USER')) {
    $defaultUser = Env::isLocalHost() ? 'root' : '';
    define('DB_USER', (string)(Env::get('DB_USER', $defaultUser) ?? $defaultUser));
}
if (!defined('DB_PASS')) {
    define('DB_PASS', (string)(Env::get('DB_PASS', '') ?? ''));
}
if (!defined('DB_CHARSET')) {
    define('DB_CHARSET', 'utf8mb4');
}

class Database {
    private static ?PDO $instance = null;

    public static function getConnection(): PDO {
        if (self::$instance !== null) {
            return self::$instance;
        }

        if (DB_HOST === '' || DB_NAME === '' || DB_USER === '') {
            AppLogger::error('Database configuration is missing (.env or .env.hosting not configured)');
            throw new RuntimeException('Hệ thống chưa được cấu hình kết nối cơ sở dữ liệu. Vui lòng kiểm tra tệp .env.');
        }

        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
            PDO::ATTR_TIMEOUT            => 5,
        ];

        $hostsToTry = [DB_HOST];
        if (Env::isLocalHost() && DB_HOST === '127.0.0.1') {
            $hostsToTry[] = 'localhost';
        } elseif (Env::isLocalHost() && DB_HOST === 'localhost') {
            $hostsToTry[] = '127.0.0.1';
        }

        $lastEx = null;
        foreach ($hostsToTry as $host) {
            try {
                $dsn = sprintf(
                    'mysql:host=%s;port=%s;dbname=%s;charset=%s',
                    $host,
                    DB_PORT,
                    DB_NAME,
                    DB_CHARSET
                );
                $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
                $pdo->exec("SET time_zone = '+07:00'");
                self::$instance = $pdo;
                return self::$instance;
            } catch (PDOException $e) {
                $lastEx = $e;
            }
        }

        AppLogger::error('Database connection failed', [
            'db_name' => DB_NAME,
            'port'    => DB_PORT,
        ], $lastEx);

        throw new RuntimeException('Không thể kết nối cơ sở dữ liệu. Vui lòng thử lại sau hoặc liên hệ quản trị viên.');
    }
}
