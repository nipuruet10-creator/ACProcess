<?php
/**
 * Mirror route shim -> delegates directly to report/api/sop_sync.php
 * Ensures /api/sop_sync.php works identically with or without .htaccess rewrite.
 */
require_once dirname(__DIR__) . '/report/api/sop_sync.php';
