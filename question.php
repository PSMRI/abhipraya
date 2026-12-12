<?php
declare(strict_types=1);

/*
 * Public QR entry point. New posters use:
 * /question.php?nin=FACILITY_NIN_DEPARTMENT_ID
 *
 * Older OPD posters used a bare NIN on this same endpoint.  Their filename
 * supplies the missing context, so preserve them by mapping bare NIN to OPD.
 */
if (isset($_GET['nin']) && preg_match('/^\d{6,20}$/', trim((string) $_GET['nin']))) {
    require __DIR__ . '/legacy-survey-redirect.php';
    redirectLegacySurvey(4);
}

require __DIR__ . '/ui/pages/public-survey/question.php';
