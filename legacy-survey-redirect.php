<?php
declare(strict_types=1);

/**
 * Redirect a QR URL printed by the earlier department-specific survey pages
 * to the single current QR entry point.  Keep this file and its small wrapper
 * pages deployed for as long as any old posters may still be in use.
 *
 * @param int $departmentId Department represented by the legacy filename.
 */
function redirectLegacySurvey(int $departmentId): void
{
    $nin = trim((string) ($_GET['nin'] ?? ''));

    // Do not turn an invalid value into a valid-looking survey reference.
    if (!preg_match('/^\d{6,20}(?:_\d{1,2})?$/', $nin)) {
        http_response_code(400);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'This QR survey link is invalid.';
        exit;
    }

    // A temporary redirect avoids browsers permanently caching an old mapping
    // while existing printed QR posters are being transitioned.
    $reference = str_contains($nin, '_') ? $nin : $nin . '_' . $departmentId;
    header('Location: /question.php?' . http_build_query([
        'nin' => $reference,
    ], '', '&', PHP_QUERY_RFC3986), true, 302);
    exit;
}
