<?php
declare(strict_types=1);

require_once dirname(__DIR__, 3) . '/public_api.php';
require_once dirname(__DIR__, 3) . '/assets/conn/db.php';
require_once dirname(__DIR__, 3) . '/helpers/AccessScope.php';
require_once dirname(__DIR__, 3) . '/helpers/SurveyConfig.php';

Security::requireMethod('GET');
SessionManager::requireLogin();

if (!in_array(SessionManager::roleId(), [1, 2, 3, 7, 8], true)) {
    Response::forbidden('Your role is not allowed to view Social Audit reports.');
}

try {
    $facilityNin = trim((string) ($_GET['facility_nin'] ?? ''));
    $districtId = trim((string) ($_GET['district_id'] ?? ''));
    $from = trim((string) ($_GET['from'] ?? ''));
    $to = trim((string) ($_GET['to'] ?? ''));
    foreach (['from' => $from, 'to' => $to] as $field => $value) {
        if ($value !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            Response::validation([$field => 'Use YYYY-MM-DD.']);
        }
    }
    if ($from !== '' && $to !== '' && $from > $to) {
        Response::validation(['to' => 'End date must be on or after start date.']);
    }
    if ($facilityNin !== '' && !preg_match('/^\d{6,20}$/', $facilityNin)) {
        Response::validation(['facility_nin' => 'Select a valid facility.']);
    }

    $facilities = AccessScope::filterFacilities(SurveyConfig::facilities());
    if ($districtId !== '') {
        $facilities = array_values(array_filter($facilities, static fn(array $facility): bool =>
            (string) ($facility['districtCode'] ?? '') === $districtId
        ));
    }
    $facilityByNin = [];
    foreach ($facilities as $facility) {
        $nin = (string) ($facility['facilityNIN'] ?? '');
        if ($nin !== '') $facilityByNin[$nin] = $facility;
    }
    if ($facilityNin !== '') {
        if (!isset($facilityByNin[$facilityNin])) Response::forbidden('This facility is outside your assigned scope.');
        $facilityByNin = [$facilityNin => $facilityByNin[$facilityNin]];
    }
    $districtNameCounts = [];
    foreach ($facilityByNin as $facility) {
        $code = trim((string) ($facility['districtCode'] ?? '')) ?: 'unknown';
        $name = trim((string) ($facility['districtName'] ?? '')) ?: 'District not specified';
        $districtNameCounts[$code][$name] = ($districtNameCounts[$code][$name] ?? 0) + 1;
    }
    $districtNames = [];
    foreach ($districtNameCounts as $code => $names) {
        arsort($names);
        $districtNames[$code] = (string) array_key_first($names);
    }

    $where = ['1 = 1'];
    $types = '';
    $values = [];
    if ($facilityByNin === []) {
        $where[] = '1 = 0';
    } else {
        $where[] = 'facility_nin IN (' . implode(',', array_fill(0, count($facilityByNin), '?')) . ')';
        $types .= str_repeat('s', count($facilityByNin));
        foreach (array_keys($facilityByNin) as $nin) $values[] = $nin;
    }
    if ($from !== '') { $where[] = 'survey_date >= ?'; $types .= 's'; $values[] = $from; }
    if ($to !== '') { $where[] = 'survey_date <= ?'; $types .= 's'; $values[] = $to; }
    $whereSql = implode(' AND ', $where);
    $bind = static function (mysqli_stmt $statement, string $bindTypes, array $bindValues): void {
        if ($bindTypes === '') return;
        $parameters = [$bindTypes];
        foreach ($bindValues as $index => $value) $parameters[] = &$bindValues[$index];
        call_user_func_array([$statement, 'bind_param'], $parameters);
    };
    $query = static function (string $sql) use ($con, $bind, $types, $values): array {
        $statement = $con->prepare($sql);
        $bind($statement, $types, $values);
        $statement->execute();
        $rows = $statement->get_result()->fetch_all(MYSQLI_ASSOC);
        $statement->close();
        return $rows;
    };

    $overview = $query("SELECT COUNT(DISTINCT CONCAT(token, ':', respondent_key)) AS submissions, COUNT(DISTINCT facility_nin) AS facilities, COUNT(*) AS answers, COALESCE(SUM(answer_value = 'yes') / NULLIF(COUNT(*), 0) * 100, 0) AS compliance FROM social_audit_answers WHERE {$whereSql}")[0] ?? [];
    $indicators = $query("SELECT question_id, COUNT(*) AS responses, SUM(answer_value = 'yes') AS yes_count, ROUND(SUM(answer_value = 'yes') / NULLIF(COUNT(*), 0) * 100, 1) AS compliance FROM social_audit_answers WHERE {$whereSql} GROUP BY question_id ORDER BY compliance DESC, question_id ASC");
    $facilitiesReport = $query("SELECT facility_nin, MAX(survey_date) AS latest_audit_date, COUNT(DISTINCT CONCAT(token, ':', respondent_key)) AS submissions, COUNT(*) AS answers, ROUND(SUM(answer_value = 'yes') / NULLIF(COUNT(*), 0) * 100, 1) AS compliance FROM social_audit_answers WHERE {$whereSql} GROUP BY facility_nin");
    $exportRows = $query("SELECT facility_nin, DATE_FORMAT(survey_date, '%Y-%m') AS audit_month, COUNT(DISTINCT CONCAT(token, ':', respondent_key)) AS participants, COUNT(*) AS answers, ROUND(SUM(answer_value = 'yes') / NULLIF(COUNT(*), 0) * 100, 1) AS compliance FROM social_audit_answers WHERE {$whereSql} GROUP BY facility_nin, DATE_FORMAT(survey_date, '%Y-%m') ORDER BY audit_month DESC, facility_nin ASC");
    foreach ($exportRows as &$exportRow) {
        $facility = $facilityByNin[(string) $exportRow['facility_nin']] ?? [];
        $exportRow['district_name'] = (string) ($facility['districtName'] ?? '');
        $exportRow['block_name'] = (string) ($facility['blockName'] ?? $facility['blockCode'] ?? '');
        $exportRow['facility_name'] = (string) ($facility['facilityName'] ?? $exportRow['facility_nin']);
    }
    unset($exportRow);
    $districtsReport = [];
    foreach ($districtNames as $districtCode => $districtName) {
        if (!isset($districtsReport[$districtCode])) {
            $districtsReport[$districtCode] = ['district_name' => $districtName, 'facilities_completed' => 0, 'answers' => 0, 'positive_answers' => 0];
        }
    }
    foreach ($facilitiesReport as &$row) {
        $facility = $facilityByNin[(string) $row['facility_nin']] ?? [];
        $row['facility_name'] = (string) ($facility['facilityName'] ?? $row['facility_nin']);
        $row['district_name'] = (string) ($facility['districtName'] ?? '');
        $districtCode = trim((string) ($facility['districtCode'] ?? '')) ?: 'unknown';
        if (!isset($districtsReport[$districtCode])) $districtsReport[$districtCode] = ['district_name' => $districtNames[$districtCode] ?? 'District not specified', 'facilities_completed' => 0, 'answers' => 0, 'positive_answers' => 0];
        $districtsReport[$districtCode]['facilities_completed']++;
        $districtsReport[$districtCode]['answers'] += (int) $row['answers'];
        $districtsReport[$districtCode]['positive_answers'] += (int) round(((float) $row['compliance'] / 100) * (int) $row['answers']);
    }
    unset($row);
    $latestAuditDate = '';
    foreach ($facilitiesReport as $facilityReport) {
        if ((string) $facilityReport['latest_audit_date'] > $latestAuditDate) $latestAuditDate = (string) $facilityReport['latest_audit_date'];
    }
    $districtsReport = array_values(array_map(static function (array $district): array {
        $district['compliance'] = $district['answers'] > 0 ? round($district['positive_answers'] / $district['answers'] * 100, 1) : 0;
        unset($district['positive_answers']);
        return $district;
    }, $districtsReport));
    usort($districtsReport, static fn(array $left, array $right): int => strcasecmp($left['district_name'], $right['district_name']));
    $config = json_decode((string) file_get_contents(dirname(__DIR__, 3) . '/masters/social-audit/survey_questions.json'), true) ?: [];
    $questions = [];
    foreach (($config['questions'] ?? []) as $question) {
        $questions[(string) ($question['id'] ?? '')] = $question['text'] ?? [];
    }
    foreach ($indicators as &$row) {
        $row['question'] = $questions[(string) $row['question_id']] ?? ['en' => $row['question_id'], 'hi' => $row['question_id']];
    }
    unset($row);
    Response::success('Social Audit report loaded.', [
        'overview' => [
            'submissions' => (int) ($overview['submissions'] ?? 0),
            'facilities' => (int) ($overview['facilities'] ?? 0),
            'configured_facilities' => count($facilityByNin),
            'facilities_completed' => count($facilitiesReport),
            'latest_audit_date' => $latestAuditDate,
            'answers' => (int) ($overview['answers'] ?? 0),
            'compliance' => round((float) ($overview['compliance'] ?? 0), 1),
            'indicators' => count($questions),
        ],
        'indicators' => $indicators,
        'districts' => $districtsReport,
        'export_rows' => $exportRows,
    ]);
} catch (Throwable $exception) {
    ErrorHandler::log($exception, ['endpoint' => 'social-audit.report', 'user_id' => SessionManager::userId()]);
    Response::serverError('Unable to load the Social Audit report.');
}
