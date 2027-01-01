<?php
declare(strict_types=1);

/**
 * STREAMING SQL DATABASE BACKUP TOOL (Chuyên đề 4)
 * - Chỉ chạy qua CLI (chặn tuyệt đối HTTP).
 * - Dùng giao dịch REPEATABLE READ đảm bảo ảnh chụp nhất quán (consistent snapshot).
 * - Tự động bỏ qua các cột GENERATED (VIRTUAL/STORED) để restore không lỗi.
 * - Đọc và ghi theo luồng (batch 100 dòng) với bộ nhớ O(1), tối ưu cho shared hosting.
 *
 * Cách dùng:
 *   d:\xampp\php\php.exe backend/bin/backup-database.php
 *   d:\xampp\php\php.exe backend/bin/backup-database.php --output=backend/storage/backups/custom.sql
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Forbidden: CLI only');
}

require_once __DIR__ . '/../helpers/env.php';
require_once __DIR__ . '/../config/database.php';

Env::load();

$options = getopt('', ['output::', 'batch::']);
$batchSize = isset($options['batch']) ? max(10, min(500, (int)$options['batch'])) : 100;

$backupDir = Env::storagePath('backups');
$defaultFile = $backupDir . DIRECTORY_SEPARATOR . 'happykids_' . date('Ymd_His') . '.sql';
$outputFile = !empty($options['output']) ? (string)$options['output'] : $defaultFile;

$outParent = dirname($outputFile);
if (!is_dir($outParent)) {
    @mkdir($outParent, 0775, true);
}

$fp = @fopen($outputFile, 'wb');
if ($fp === false) {
    fwrite(STDERR, "[ERROR] Không thể mở tệp sao lưu để ghi: {$outputFile}\n");
    exit(1);
}

try {
    $pdo = Database::getConnection();

    // Kết nối thứ 2 chạy unbuffered query để stream bảng lớn với RAM O(1)
    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=%s', DB_HOST, DB_PORT, DB_NAME, DB_CHARSET);
    $streamPdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE                  => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE       => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES         => false,
        PDO::MYSQL_ATTR_USE_BUFFERED_QUERY => false,
    ]);

    $streamPdo->exec('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    $streamPdo->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');

    fwrite($fp, "-- HappyKids HRM Streaming SQL Backup\n");
    fwrite($fp, "-- Generated at: " . date('c') . "\n");
    fwrite($fp, "-- Database: " . DB_NAME . "\n\n");
    fwrite($fp, "SET NAMES utf8mb4;\n");
    fwrite($fp, "SET FOREIGN_KEY_CHECKS = 0;\n");
    fwrite($fp, "SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';\n\n");

    $tablesStmt = $pdo->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    $tables = $tablesStmt->fetchAll(PDO::FETCH_NUM);

    $totalRows = 0;

    foreach ($tables as $tRow) {
        $table = (string)$tRow[0];
        $escapedTable = '`' . str_replace('`', '``', $table) . '`';

        // 1. Lấy cấu trúc CREATE TABLE
        $createStmt = $pdo->query("SHOW CREATE TABLE {$escapedTable}");
        $createRow = $createStmt->fetch(PDO::FETCH_NUM);
        if (!$createRow || empty($createRow[1])) {
            continue;
        }

        fwrite($fp, "-- --------------------------------------------------------\n");
        fwrite($fp, "-- Table structure for {$escapedTable}\n");
        fwrite($fp, "-- --------------------------------------------------------\n");
        fwrite($fp, "DROP TABLE IF EXISTS {$escapedTable};\n");
        fwrite($fp, $createRow[1] . ";\n\n");

        // 2. Lấy danh sách cột không phải GENERATED
        $colStmt = $pdo->prepare("
            SELECT COLUMN_NAME
            FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = :db
              AND TABLE_NAME = :tbl
              AND EXTRA NOT LIKE '%GENERATED%'
            ORDER BY ORDINAL_POSITION ASC
        ");
        $colStmt->execute([':db' => DB_NAME, ':tbl' => $table]);
        $columns = $colStmt->fetchAll(PDO::FETCH_COLUMN);

        if (empty($columns)) {
            continue;
        }

        $colListSql = implode(', ', array_map(
            static fn(string $c): string => '`' . str_replace('`', '``', $c) . '`',
            $columns
        ));

        // 3. Stream từng dòng với unbuffered query, gộp thành từng batch 100 dòng
        $dataStmt = $streamPdo->query("SELECT {$colListSql} FROM {$escapedTable}");
        $batch = [];
        $tableRows = 0;

        $flushBatch = static function () use (&$batch, $fp, $escapedTable, $colListSql): void {
            if (empty($batch)) {
                return;
            }
            fwrite($fp, "INSERT INTO {$escapedTable} ({$colListSql}) VALUES\n" . implode(",\n", $batch) . ";\n");
            $batch = [];
        };

        while (($row = $dataStmt->fetch(PDO::FETCH_ASSOC)) !== false) {
            $vals = [];
            foreach ($columns as $col) {
                $v = $row[$col] ?? null;
                if ($v === null) {
                    $vals[] = 'NULL';
                } elseif (is_int($v) || is_float($v)) {
                    $vals[] = (string)$v;
                } else {
                    $vals[] = $pdo->quote((string)$v);
                }
            }
            $batch[] = '(' . implode(', ', $vals) . ')';
            $tableRows++;
            $totalRows++;

            if (count($batch) >= $batchSize) {
                $flushBatch();
            }
        }
        $dataStmt->closeCursor();
        $flushBatch();

        if ($tableRows > 0) {
            fwrite($fp, "\n");
        }
        fwrite(STDOUT, "  [OK] {$table}: {$tableRows} rows\n");
    }

    $streamPdo->exec('COMMIT');
    fwrite($fp, "SET FOREIGN_KEY_CHECKS = 1;\n");
    fclose($fp);

    $sizeKb = round((@filesize($outputFile) ?: 0) / 1024, 2);
    fwrite(STDOUT, "\n[DONE] Backup hoàn tất: {$outputFile} ({$totalRows} dòng, {$sizeKb} KB)\n");
    exit(0);
} catch (Throwable $e) {
    if (is_resource($fp)) {
        fclose($fp);
    }
    @unlink($outputFile);
    fwrite(STDERR, "[ERROR] Backup thất bại: " . $e->getMessage() . "\n");
    exit(1);
}
