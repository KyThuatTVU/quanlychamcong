<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../helpers/file_cache.php';

class Branch {
    private PDO $db;
    private const CACHE_KEY_ALL = 'branches.all';
    private const CACHE_TTL     = 600; // 10 phút (Chuyên đề 2 & 4)

    public function __construct() {
        $this->db = Database::getConnection();
    }

    public function getAll(): array {
        return FileCache::remember(self::CACHE_KEY_ALL, self::CACHE_TTL, function (): array {
            $stmt = $this->db->query("SELECT * FROM branches ORDER BY id ASC");
            return $stmt->fetchAll();
        });
    }

    public function getById(int $id): ?array {
        $stmt = $this->db->prepare("SELECT * FROM branches WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $id]);
        $res = $stmt->fetch();
        return $res ?: null;
    }

    public function getByCode(string $code): ?array {
        $stmt = $this->db->prepare("SELECT * FROM branches WHERE code = :code LIMIT 1");
        $stmt->execute([':code' => $code]);
        $res = $stmt->fetch();
        return $res ?: null;
    }

    public static function invalidateCache(): void {
        FileCache::forget(self::CACHE_KEY_ALL);
    }
}
