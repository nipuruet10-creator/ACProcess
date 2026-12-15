<?php
/**
 * Live Google Sheets Proxy for Sheet Metal Dashboard Section
 * Hardcoded to the authorized AC Process Sheet Metal Google Sheet ID.
 */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Expose-Headers: X-Sync-Source, X-Sync-Time');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$SHEET_ID = '1y4EIqyRN4-5V2lwVikTrOYsugyqGsskTLwXatSRjDj0';
$EXPORT_URL = "https://docs.google.com/spreadsheets/d/{$SHEET_ID}/export?format=xlsx";
$CACHE_FILE = sys_get_temp_dir() . '/acprocess_sheet_metal_cache.xlsx';
$CACHE_TTL_SECONDS = 300; // 5 minutes

$forceRefresh = isset($_GET['force']) && ($_GET['force'] === '1' || $_GET['force'] === 'true');

if (!$forceRefresh && file_exists($CACHE_FILE) && filesize($CACHE_FILE) > 5000) {
    $age = time() - filemtime($CACHE_FILE);
    if ($age < $CACHE_TTL_SECONDS) {
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: inline; filename="sheet_metal_live.xlsx"');
        header('X-Sync-Source: cache');
        header('X-Sync-Time: ' . gmdate('c', filemtime($CACHE_FILE)));
        readfile($CACHE_FILE);
        exit;
    }
}

$binary = false;
$httpCode = 0;

if (function_exists('curl_init')) {
    $ch = curl_init($EXPORT_URL);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_MAXREDIRS, 5);
    curl_setopt($ch, CURLOPT_TIMEOUT, 20);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 10);
    curl_setopt($ch, CURLOPT_USERAGENT, 'Walton-AC-Process-Dashboard/1.0');
    $result = curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($result !== false && $httpCode >= 200 && $httpCode < 300 && strlen($result) > 5000) {
        $binary = $result;
    }
}

if ($binary === false && ini_get('allow_url_fopen')) {
    $ctx = stream_context_create([
        'http' => [
            'timeout' => 20,
            'follow_location' => 1,
            'header' => "User-Agent: Walton-AC-Process-Dashboard/1.0\r\n",
        ],
    ]);
    $result = @file_get_contents($EXPORT_URL, false, $ctx);
    if ($result !== false && strlen($result) > 5000) {
        $binary = $result;
    }
}

if ($binary !== false) {
    @file_put_contents($CACHE_FILE, $binary);
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header('Content-Disposition: inline; filename="sheet_metal_live.xlsx"');
    header('X-Sync-Source: live');
    header('X-Sync-Time: ' . gmdate('c'));
    echo $binary;
    exit;
}

if (file_exists($CACHE_FILE) && filesize($CACHE_FILE) > 5000) {
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header('Content-Disposition: inline; filename="sheet_metal_cached.xlsx"');
    header('X-Sync-Source: stale-cache');
    header('X-Sync-Time: ' . gmdate('c', filemtime($CACHE_FILE)));
    readfile($CACHE_FILE);
    exit;
}

http_response_code(502);
header('Content-Type: application/json');
echo json_encode([
    'success' => false,
    'error' => 'Unable to fetch Sheet Metal Google Sheet export right now.',
    'http_code' => $httpCode,
]);
