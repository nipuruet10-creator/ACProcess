<?php
/**
 * Walton SOP Maker Enterprise — Hostinger Multi-PC Cloud Sync API
 * Stores each SOP & Draft as an individual JSON file with LOCK_EX atomic writes.
 * Endpoint: https://acprocess.com/api/sop_sync.php
 */

error_reporting(E_ALL);
ini_set('display_errors', '0');

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Origin, X-Requested-With, Content-Type, Accept, Authorization, x-cloud-sync-url');
header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$baseDir = dirname(__DIR__) . '/uploads/sop_data';
$sopsDir = $baseDir . '/sops';
$draftsDir = $baseDir . '/drafts';

foreach ([$baseDir, $sopsDir, $draftsDir] as $dir) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
}

function clean_key($raw) {
    $cleaned = preg_replace('/[^a-zA-Z0-9_\-]/', '_', (string) $raw);
    return trim($cleaned, '_');
}

function read_json_body() {
    $raw = file_get_contents('php://input');
    if (!$raw) return null;
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : null;
}

function write_json_atomic($path, $data) {
    $encoded = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($encoded === false) return false;
    return file_put_contents($path, $encoded, LOCK_EX) !== false;
}

$action = isset($_GET['action']) ? trim($_GET['action']) : '';
$userId = isset($_GET['userId']) ? clean_key($_GET['userId']) : '';
$sopId = isset($_GET['id']) ? clean_key($_GET['id']) : '';

try {
    // ----------------------------------------------------
    // ACTION: testConnection
    // ----------------------------------------------------
    if ($action === 'testConnection') {
        $sopFiles = glob($sopsDir . '/*.json') ?: [];
        echo json_encode([
            'success' => true,
            'backend' => 'hostinger_php',
            'message' => 'Connected to acprocess.com Hostinger SOP Cloud Storage.',
            'sopCount' => count($sopFiles),
            'writable' => is_writable($sopsDir),
            'timestamp' => gmdate('c'),
        ]);
        exit;
    }

    // ----------------------------------------------------
    // ACTION: getAllSOPs
    // ----------------------------------------------------
    if ($action === 'getAllSOPs' || ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === '' && $userId === '' && $sopId === '')) {
        $files = glob($sopsDir . '/*.json') ?: [];
        $sops = [];
        foreach ($files as $file) {
            $raw = @file_get_contents($file);
            if (!$raw) continue;
            $doc = json_decode($raw, true);
            if (is_array($doc) && isset($doc['header'])) {
                $sops[] = $doc;
            }
        }
        usort($sops, function ($a, $b) {
            $ta = isset($a['updatedAt']) ? strtotime($a['updatedAt']) : 0;
            $tb = isset($b['updatedAt']) ? strtotime($b['updatedAt']) : 0;
            return $tb - $ta;
        });

        echo json_encode([
            'success' => true,
            'source' => 'hostinger_php',
            'count' => count($sops),
            'sops' => $sops,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    // ----------------------------------------------------
    // ACTION: getSop
    // ----------------------------------------------------
    if ($action === 'getSop' && $sopId !== '') {
        $path = $sopsDir . '/' . $sopId . '.json';
        if (file_exists($path)) {
            $doc = json_decode(@file_get_contents($path), true);
            echo json_encode(['success' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } else {
            http_response_code(404);
            echo json_encode(['success' => false, 'error' => 'SOP not found.']);
        }
        exit;
    }

    // ----------------------------------------------------
    // ACTION: saveSop
    // ----------------------------------------------------
    if ($action === 'saveSop') {
        $doc = read_json_body();
        if (!$doc || !isset($doc['header'])) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Invalid SOP payload.']);
            exit;
        }
        $targetId = clean_key(isset($doc['id']) && $doc['id'] ? $doc['id'] : ($sopId ?: ('sop_' . round(microtime(true) * 1000))));
        $doc['id'] = $targetId;
        $doc['_syncedAt'] = gmdate('c');

        $targetPath = $sopsDir . '/' . $targetId . '.json';

        // Safety guard: do not let an older draft overwrite a newer approved record
        if (file_exists($targetPath)) {
            $existing = json_decode(@file_get_contents($targetPath), true);
            if (is_array($existing)) {
                $existingStatus = isset($existing['status']) ? $existing['status'] : 'draft';
                $incomingStatus = isset($doc['status']) ? $doc['status'] : 'draft';
                if ($existingStatus === 'approved' && $incomingStatus !== 'approved') {
                    echo json_encode([
                        'success' => true,
                        'protected' => true,
                        'doc' => $existing,
                        'id' => $targetId,
                    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    exit;
                }
            }
        }

        if (!write_json_atomic($targetPath, $doc)) {
            http_response_code(500);
            echo json_encode(['success' => false, 'error' => 'Failed to persist SOP JSON on server.']);
            exit;
        }

        if (!empty($doc['authorId'])) {
            $authorKey = clean_key($doc['authorId']);
            if ($authorKey !== '') {
                @write_json_atomic($draftsDir . '/' . $authorKey . '.json', $doc);
            }
        }

        echo json_encode([
            'success' => true,
            'id' => $targetId,
            'doc' => $doc,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    // ----------------------------------------------------
    // ACTION: deleteSop
    // ----------------------------------------------------
    if ($action === 'deleteSop' && $sopId !== '') {
        $targetPath = $sopsDir . '/' . $sopId . '.json';
        if (file_exists($targetPath)) {
            @unlink($targetPath);
        }
        echo json_encode(['success' => true, 'deletedId' => $sopId]);
        exit;
    }

    // ----------------------------------------------------
    // ACTION: getDraft
    // ----------------------------------------------------
    if ($action === 'getDraft' && $userId !== '') {
        $path = $draftsDir . '/' . $userId . '.json';
        if (file_exists($path)) {
            $doc = json_decode(@file_get_contents($path), true);
            echo json_encode(['success' => true, 'source' => 'hostinger_php', 'doc' => $doc], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } else {
            echo json_encode(['success' => true, 'source' => 'hostinger_php', 'doc' => null]);
        }
        exit;
    }

    // ----------------------------------------------------
    // ACTION: saveDraft
    // ----------------------------------------------------
    if ($action === 'saveDraft' && $userId !== '') {
        $doc = read_json_body();
        if (!$doc || !isset($doc['header'])) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Invalid draft payload.']);
            exit;
        }
        $doc['_syncedAt'] = gmdate('c');
        $path = $draftsDir . '/' . $userId . '.json';
        write_json_atomic($path, $doc);
        echo json_encode(['success' => true, 'doc' => $doc], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    echo json_encode([
        'success' => true,
        'message' => 'Walton SOP Hostinger sync endpoint active.',
        'timestamp' => gmdate('c'),
    ]);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
