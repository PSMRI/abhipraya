(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const number = new Intl.NumberFormat();
  let currentExport = { headers: [], rows: [], fileName: 'abhipraya-report' };
  let reportFacilities = [];
  let allReportFacilities = [];
  let districtByFacility = new Map();
  let facilitySearchTimer = null;

  function clearFacilitySearch() {
    const search = byId('report-facility-search');
    const results = byId('report-facility-results');
    if (search) search.value = '';
    if (results) results.hidden = true;
  }

  function chooseReportFacility(facility) {
    const select = byId('report-facility');
    select.replaceChildren(new Option(allFacilitiesLabel(Boolean(byId('report-district').value)), ''));
    select.add(new Option(facility.facilityName, facility.facilityNIN));
    select.value = String(facility.facilityNIN);
    const search = byId('report-facility-search');
    search.value = facility.facilityName;
    byId('report-facility-results').hidden = true;
  }

  function renderFacilitySearchResults(facilities) {
    const results = byId('report-facility-results');
    results.replaceChildren();
    facilities.forEach((facility) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      const name = document.createElement('strong');
      name.textContent = facility.facilityName || 'Unnamed facility';
      const meta = document.createElement('small');
      meta.textContent = `NIN ${facility.facilityNIN}${facility.facilityAddress ? ` · ${facility.facilityAddress}` : ''}`;
      button.append(name, meta);
      button.addEventListener('click', () => chooseReportFacility(facility));
      results.appendChild(button);
    });
    results.hidden = facilities.length === 0;
    byId('report-facility-search').setAttribute('aria-expanded', String(facilities.length > 0));
  }

  async function searchReportFacilities(query) {
    const search = String(query || '').trim();
    if (search.length < 2) {
      renderFacilitySearchResults([]);
      return;
    }
    const api = window.AbhiprayaUI?.json;
    if (!api) return;
    const district = byId('report-district').value;
    const languageQuery = localStorage.getItem('abhipraya_admin_language') === 'hi' ? '&lang=2' : '';
    const districtQuery = district ? `&district_id=${encodeURIComponent(district)}` : '';
    try {
      const payload = await api(`/api/v1/qr?limit=25&search=${encodeURIComponent(search)}${districtQuery}${languageQuery}`);
      if (byId('report-facility-search').value.trim() === search) renderFacilitySearchResults(payload.data?.facilities || []);
    } catch (error) {
      renderFacilitySearchResults([]);
    }
  }

  function allFacilitiesLabel(selectedDistrict = false) {
    if (localStorage.getItem('abhipraya_admin_language') === 'hi') {
      return selectedDistrict ? 'चुने गए जिले के सभी स्वास्थ्य केंद्र' : 'सभी अनुमत स्वास्थ्य केंद्र';
    }
    return selectedDistrict ? 'All facilities in selected district' : 'All permitted facilities';
  }

  function updateFacilityOptions(districtCode = '') {
    const select = byId('report-facility');
    const selectedFacility = select.value;
    const selected = String(districtCode || '').trim();
    const facilities = selected
      ? reportFacilities.filter((facility) => String(facility.districtCode || '') === selected)
      : reportFacilities;

    select.replaceChildren(new Option(allFacilitiesLabel(Boolean(selected)), ''));
    facilities.forEach((facility) => select.add(new Option(facility.facilityName, facility.facilityNIN)));
    if (facilities.some((facility) => String(facility.facilityNIN) === selectedFacility)) {
      select.value = selectedFacility;
    }
  }

  async function loadDistrictFacilities(districtCode = '') {
    const selected = String(districtCode || '').trim();
    reportFacilities = selected ? [] : allReportFacilities;
    updateFacilityOptions(selected);
    clearFacilitySearch();
  }

  const escapeHtml = (value) => String(value ?? '').replace(
    /[&<>'"]/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character])
  );

  function isoDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function scoreClass(score) {
    if (!Number.isFinite(score) || score < 2) return 'critical';
    if (score < 3) return 'priority';
    if (score < 4) return 'monitor';
    if (score < 4.5) return 'good';
    return 'excellent';
  }

  function starMarkup(score) {
    const safe = Math.max(0, Math.min(5, Number(score)));
    const filled = Math.round(safe);
    return `<span class="average-stars score-${scoreClass(safe)}" aria-label="${safe.toFixed(1)} out of 5 stars"><span aria-hidden="true">${'\u2605'.repeat(filled)}</span><span class="empty-stars" aria-hidden="true">${'\u2606'.repeat(5 - filled)}</span></span>`;
  }

  function scoreBadge(score) {
    return Number.isFinite(score)
      ? `<span class="report-score ${scoreClass(score)}">${score.toFixed(1)}/5 ${starMarkup(score)}</span>`
      : '\u2014';
  }

  function reportTypeLabel(type) {
    return ({
      rating: 'Rating',
      binary: 'Yes / No',
      category: 'Category',
      multi_category: 'Multiple choice',
      numeric: 'Numeric',
      text: 'Text',
      duration: 'Duration',
      date: 'Date',
      availability: 'Availability',
      severity: 'Severity',
      demographic: 'Demographic',
      consent: 'Consent',
      ranking: 'Ranking',
      matrix_rating: 'Matrix rating',
      file: 'File'
    })[String(type || '').toLowerCase()] || 'Indicator';
  }

  function indicatorIconMarkup(icon) {
    if (!icon || typeof icon !== 'object') {
      return '<span class="report-indicator-icon"><i class="bi bi-bar-chart-fill" aria-hidden="true"></i></span>';
    }
    const value = String(icon.value || '');
    if (icon.type === 'image' && /^\/api\/assets\/img\/[A-Za-z0-9._/-]+$/.test(value)) {
      return `<span class="report-indicator-icon"><img src="${escapeHtml(value)}" alt="" loading="lazy"></span>`;
    }
    if (icon.type === 'bootstrap' && /^bi-[a-z0-9-]+$/.test(value)) {
      return `<span class="report-indicator-icon"><i class="bi ${escapeHtml(value)}" aria-hidden="true"></i></span>`;
    }
    if (icon.type === 'text' && value) {
      return `<span class="report-indicator-icon" aria-hidden="true">${escapeHtml(value.slice(0, 8))}</span>`;
    }
    return '<span class="report-indicator-icon"><i class="bi bi-bar-chart-fill" aria-hidden="true"></i></span>';
  }

  function indicatorLabel(item, nameKey = 'indicator_name') {
    return `<span class="report-indicator">${indicatorIconMarkup(item.icon)}<span><strong>${escapeHtml(item[nameKey] || 'Indicator')}</strong><small>${escapeHtml(reportTypeLabel(item.report_type))}</small></span></span>`;
  }

  function reportFilters() {
    const query = new URLSearchParams();
    if (localStorage.getItem('abhipraya_admin_language') === 'hi') query.set('lang', '2');
    const facility = byId('report-facility').value;
    const district = byId('report-district').value;
    const department = byId('report-department').value;
    const surveyVersion = byId('report-survey-version').value;
    const from = byId('report-from').value;
    const to = byId('report-to').value;
    if (facility) query.set('facility_nin', facility);
    if (district) query.set('district_id', district);
    if (department) query.set('department_id', department);
    if (surveyVersion) query.set('survey_version', surveyVersion);
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    return query;
  }

  function aggregateDepartments(items) {
    const groups = new Map();
    items.forEach((item) => {
      const key = String(item.department_id ?? item.department_name);
      if (!groups.has(key)) groups.set(key, { name: item.department_name, responses: 0, weighted: 0, weight: 0, facilities: new Set() });
      const group = groups.get(key);
      const responses = Number(item.responses) || 0;
      const score = Number(item.score);
      group.responses += responses;
      if (Number.isFinite(score)) {
        const weight = Math.max(1, responses);
        group.weighted += score * weight;
        group.weight += weight;
      }
      if (item.facility_nin) group.facilities.add(item.facility_nin);
    });
    return [...groups.values()].map((group) => ({
      name: group.name,
      responses: group.responses,
      score: group.weight ? group.weighted / group.weight : null,
      facilities: group.facilities.size
    }));
  }

  function aggregateDistricts(items) {
    const groups = new Map();
    items.forEach((item) => {
      const code = String(item.district_code || 'unknown');
      if (!groups.has(code)) groups.set(code, { name: item.district_name || 'District not specified', facilities: new Set(), responses: 0, weighted: 0, weight: 0 });
      const group = groups.get(code);
      const responses = Number(item.responses) || 0;
      const score = Number(item.score);
      group.facilities.add(String(item.facility_nin || item.facility_name || code));
      group.responses += responses;
      if (Number.isFinite(score)) { group.weighted += score * responses; group.weight += responses; }
    });
    return [...groups.values()].map((group) => ({ name: group.name, facilities: group.facilities.size, responses: group.responses, score: group.weight ? group.weighted / group.weight : null }));
  }

  function aggregateIndicators(items) {
    const departmentGroups = new Map();
    items.forEach((item) => {
      const score = Number(item.score_raw ?? item.score);
      const responses = Math.max(0, Number(item.responses) || 0);
      if (!Number.isFinite(score) || responses === 0) return;
      const indicatorKey = String(item.indicator_id ?? item.indicator_name);
      const departmentKey = String(item.department_id ?? item.department_name ?? '');
      const key = `${indicatorKey}:${departmentKey}`;
      if (!departmentGroups.has(key)) {
        departmentGroups.set(key, {
          ...item,
          indicatorKey,
          departmentKey,
          responses: 0,
          weightedScore: 0,
          facilities: new Map()
        });
      }
      const group = departmentGroups.get(key);
      group.responses += responses;
      group.weightedScore += score * responses;
      const facilityKey = String(item.facility_nin ?? item.facility_name ?? '');
      if (facilityKey) group.facilities.set(facilityKey, item.facility_name || facilityKey);
    });

    const indicatorGroups = new Map();
    departmentGroups.forEach((department) => {
      const departmentAverage = department.weightedScore / department.responses;
      if (!indicatorGroups.has(department.indicatorKey)) {
        indicatorGroups.set(department.indicatorKey, {
          ...department,
          responses: 0,
          weightedScore: 0,
          facilities: new Map(),
          departments: new Map()
        });
      }
      const indicator = indicatorGroups.get(department.indicatorKey);
      indicator.responses += department.responses;
      indicator.weightedScore += departmentAverage * department.responses;
      department.facilities.forEach((name, key) => indicator.facilities.set(key, name));
      if (department.departmentKey) {
        indicator.departments.set(department.departmentKey, department.department_name || department.departmentKey);
      }
    });

    return [...indicatorGroups.values()].map((indicator) => {
      const facilityNames = [...indicator.facilities.values()];
      const departmentNames = [...indicator.departments.values()];
      return {
        ...indicator,
        score: indicator.responses > 0 ? indicator.weightedScore / indicator.responses : null,
        facility_name: facilityNames.length === 1 ? facilityNames[0] : `${facilityNames.length} facilities`,
        department_name: departmentNames.length === 1 ? departmentNames[0] : `${departmentNames.length} departments`
      };
    });
  }

  function setHeaders(headers) {
    byId('report-table-head').innerHTML = `<tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr>`;
  }

  function renderTable(type, data) {
    const body = byId('report-table-body');
    let headers = [];
    let rows = [];
    let htmlRows = [];

    if (type === 'facilities') {
      headers = ['Facility', 'Responses', 'Average score'];
      const items = [...data.facilities].sort((left, right) => (Number(right.score) || 0) - (Number(left.score) || 0));
      rows = items.map((item) => [item.facility_name, Number(item.responses) || 0, item.score ?? '']);
      htmlRows = items.map((item) => {
        const score = Number(item.score);
        return `<tr><td>${escapeHtml(item.facility_name)}</td><td>${number.format(Number(item.responses) || 0)}</td><td>${scoreBadge(score)}</td></tr>`;
      });
    } else if (type === 'districts') {
      headers = ['District', 'Reporting facilities', 'Responses', 'Average score'];
      const items = aggregateDistricts(data.facilities).sort((left, right) => left.name.localeCompare(right.name));
      rows = items.map((item) => [item.name, item.facilities, item.responses, item.score === null ? '' : item.score.toFixed(1)]);
      htmlRows = items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${number.format(item.facilities)}</td><td>${number.format(item.responses)}</td><td>${scoreBadge(Number(item.score))}</td></tr>`);
    } else if (type === 'questions') {
      headers = ['Indicator', 'Type', 'Facilities', 'Departments', 'Valid responses', 'Average score'];
      const items = [...data.indicators].filter((item) => Number.isFinite(Number(item.score))).sort((left, right) => Number(left.score) - Number(right.score));
      rows = items.map((item) => [item.indicator_name, reportTypeLabel(item.report_type), item.facility_name, item.department_name, Number(item.responses) || 0, Number(item.score).toFixed(1)]);
      htmlRows = items.map((item) => `<tr><td>${indicatorLabel(item)}</td><td><span class="report-type-badge">${escapeHtml(reportTypeLabel(item.report_type))}</span></td><td>${escapeHtml(item.facility_name)}</td><td>${escapeHtml(item.department_name)}</td><td>${number.format(Number(item.responses) || 0)}</td><td>${scoreBadge(Number(item.score))}</td></tr>`);
    } else if (type === 'distributions') {
      headers = ['Indicator', 'Type', 'Facility', 'Department', 'Measure / option', 'Count', 'Result'];
      data.categories.forEach((item) => {
        const base = [
          item.question_name || 'Indicator',
          reportTypeLabel(item.report_type),
          item.facility_name || '',
          item.department_name || ''
        ];
        const statistics = item.statistics || null;
        if (statistics) {
          const measures = item.report_type === 'numeric'
            ? [
                ['Average', statistics.count, statistics.average],
                ['Minimum', statistics.count, statistics.minimum],
                ['Maximum', statistics.count, statistics.maximum],
                ['Total', statistics.count, statistics.total]
              ]
            : item.report_type === 'duration'
              ? [
                  ['Average', statistics.count, statistics.average],
                  ['Median', statistics.count, statistics.median],
                  ['Minimum', statistics.count, statistics.minimum],
                  ['Maximum', statistics.count, statistics.maximum]
                ]
            : [['Response count', statistics.count, statistics.count]];
          measures.forEach(([label, count, result]) => {
            rows.push([...base, label, Number(count) || 0, result ?? '']);
            htmlRows.push(`<tr><td>${indicatorLabel(item, 'question_name')}</td><td><span class="report-type-badge">${escapeHtml(reportTypeLabel(item.report_type))}</span></td><td>${escapeHtml(item.facility_name)}</td><td>${escapeHtml(item.department_name)}</td><td>${escapeHtml(label)}</td><td>${number.format(Number(count) || 0)}</td><td>${escapeHtml(result ?? '\u2014')}${item.unit ? ` ${escapeHtml(item.unit)}` : ''}</td></tr>`);
          });
          return;
        }
        (item.items || []).forEach((option) => {
          const result = option.percentage !== undefined
            ? `${Number(option.percentage).toFixed(1)}%`
            : option.average !== undefined
              ? `${Number(option.average).toFixed(1)}/5`
              : option.average_rank !== undefined
                ? `Rank ${Number(option.average_rank).toFixed(1)}`
                : '';
          rows.push([...base, option.label || option.value || '', Number(option.count) || 0, result]);
          htmlRows.push(`<tr><td>${indicatorLabel(item, 'question_name')}</td><td><span class="report-type-badge">${escapeHtml(reportTypeLabel(item.report_type))}</span></td><td>${escapeHtml(item.facility_name)}</td><td>${escapeHtml(item.department_name)}</td><td>${escapeHtml(option.label || option.value || '')}</td><td>${number.format(Number(option.count) || 0)}</td><td>${escapeHtml(result || '\u2014')}</td></tr>`);
        });
      });
    } else {
      headers = ['Department', 'Reporting facilities', 'Responses', 'Average score'];
      const items = aggregateDepartments(data.departments).sort((left, right) => (Number(right.score) || 0) - (Number(left.score) || 0));
      rows = items.map((item) => [item.name, item.facilities, item.responses, item.score === null ? '' : item.score.toFixed(1)]);
      htmlRows = items.map((item) => {
        const score = Number(item.score);
        return `<tr><td>${escapeHtml(item.name)}</td><td>${number.format(item.facilities)}</td><td>${number.format(item.responses)}</td><td>${scoreBadge(score)}</td></tr>`;
      });
    }

    setHeaders(headers);
    body.innerHTML = htmlRows.length ? htmlRows.join('') : `<tr><td colspan="${headers.length}" class="empty">No report data matches the selected filters.</td></tr>`;
    currentExport = {
      headers,
      rows,
      fileName: `abhipraya-${type}-report-${byId('report-from').value || 'all'}-${byId('report-to').value || 'dates'}`
    };
    return rows.length;
  }

  function renderSummary(summary) {
    const averageScore = summary.score === null || summary.score === undefined ? null : Number(summary.score);
    byId('report-total').textContent = number.format(Number(summary.total_responses) || 0);
    byId('report-score').textContent = averageScore === null ? '\u2014' : `${averageScore.toFixed(1)}/5`;
    const scoreStars = byId('report-score-stars');
    scoreStars.innerHTML = averageScore === null ? '' : starMarkup(averageScore);
    scoreStars.setAttribute('aria-label', averageScore === null ? 'No average score available' : `${averageScore.toFixed(1)} out of 5 stars`);
    byId('report-facility-count').textContent = number.format(Number(summary.facility_count) || 0);
  }

  function setSummaryLabels(total, score, facilities) {
    byId('report-total-label').textContent = total;
    byId('report-score-label').textContent = score;
    byId('report-facility-label').textContent = facilities;
  }

  function renderSocialAuditReport(data) {
    const overview = data.overview || {};
    setSummaryLabels('Responses received', 'Overall compliance', 'Facilities audited');
    byId('report-total').textContent = number.format(Number(overview.submissions) || 0);
    byId('report-score').textContent = `${(Number(overview.compliance) || 0).toFixed(1)}%`;
    byId('report-score-stars').innerHTML = '';
    byId('report-score-stars').setAttribute('aria-label', 'Overall Social Audit compliance');
    byId('report-facility-count').textContent = number.format(Number(overview.facilities) || 0);
    const headers = ['District', 'Block', 'Facility NIN', 'Facility', 'Audit month', 'Participants', 'Answers analysed', 'Compliance'];
    const rows = (data.export_rows || []).map((item) => [item.district_name, item.block_name, item.facility_nin, item.facility_name, item.audit_month, item.participants, item.answers, `${(Number(item.compliance) || 0).toFixed(1)}%`]);
    setHeaders(headers);
    byId('report-table-body').innerHTML = rows.length ? rows.map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value ?? '')}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}" class="empty">No completed Social Audit responses match these filters.</td></tr>`;
    currentExport = { headers, rows, fileName: `abhipraya-social-audit-${byId('report-from').value || 'all'}-${byId('report-to').value || 'dates'}` };
    return rows.length;
  }

  function contextLabel() {
    const type = byId('report-type').selectedOptions[0].textContent;
    const facility = byId('report-facility').selectedOptions[0].textContent;
    const district = byId('report-district').selectedOptions[0].textContent;
    const department = byId('report-department').selectedOptions[0].textContent;
    const surveyVersion = byId('report-survey-version').selectedOptions[0].textContent;
    const from = byId('report-from').value;
    const to = byId('report-to').value;
    const scope = [district, facility, department, surveyVersion].filter((value) => !/^All /.test(value)).join(' \u00b7 ') || 'All permitted data';
    const period = from || to ? `${from || 'Beginning'} to ${to || 'Today'}` : 'All available dates';
    return { type, scope, period };
  }

  async function generateReport(event) {
    event.preventDefault();
    const api = window.AbhiprayaUI?.json;
    if (!api) return;
    const from = byId('report-from').value;
    const to = byId('report-to').value;
    if (from && to && from > to) {
      showError('The From date must be earlier than the To date.');
      return;
    }

    const button = byId('generate-report');
    button.disabled = true;
    button.innerHTML = '<i class="bi bi-arrow-repeat" aria-hidden="true"></i>Generating...';
    showError('');
    try {
      const query = reportFilters().toString();
      const reportType = byId('report-type').value;
      if (reportType === 'social_audit') {
        const payload = await api(`/api/v1/social-audit/report${query ? `?${query}` : ''}`);
        const rowCount = renderSocialAuditReport(payload.data || {});
        const context = contextLabel();
        byId('result-title').textContent = 'Social Audit report';
        byId('result-period').textContent = `${context.scope} · ${context.period}`;
        byId('report-context').textContent = `${context.scope} · ${context.period}`;
        byId('report-generated-at').textContent = `Generated ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())}`;
        byId('report-empty').hidden = true;
        byId('report-result').hidden = false;
        byId('download-csv').disabled = rowCount === 0;
        byId('print-report').disabled = false;
        return;
      }
      const reportQuery = new URLSearchParams(query);
      if (reportType === 'distributions') reportQuery.set('include_distributions', '1');
      const encodedQuery = reportQuery.toString();
      const payload = await api(`/api/v1/analytics/summary${encodedQuery ? `?${encodedQuery}` : ''}`);
      const data = {
        summary: payload.data?.summary || {},
        facilities: payload.data?.facilities || [],
        departments: payload.data?.departments || [],
        indicators: aggregateIndicators(payload.data?.indicators || []),
        categories: payload.data?.categories || []
      };
      const type = reportType;
      setSummaryLabels('Total feedback', 'Average score', 'Facilities');
      renderSummary(data.summary);
      const rowCount = renderTable(type, data);
      const context = contextLabel();
      byId('result-title').textContent = context.type;
      byId('result-period').textContent = `${context.scope} \u00b7 ${context.period}`;
      byId('report-context').textContent = `${context.scope} \u00b7 ${context.period}`;
      byId('report-generated-at').textContent = `Generated ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())}`;
      byId('report-empty').hidden = true;
      byId('report-result').hidden = false;
      byId('download-csv').disabled = rowCount === 0;
      byId('print-report').disabled = false;
    } catch (error) {
      showError(error.message || 'Unable to generate this report.');
      byId('download-csv').disabled = true;
      byId('print-report').disabled = true;
    } finally {
      button.disabled = false;
      button.innerHTML = '<i class="bi bi-file-earmark-text" aria-hidden="true"></i>Generate report';
    }
  }

  function showError(text) {
    const message = byId('report-message');
    message.textContent = text;
    message.hidden = !text;
  }

  function downloadCsv() {
    const rows = [currentExport.headers, ...currentExport.rows];
    const csv = '\ufeff' + rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${currentExport.fileName}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function loadConfiguration() {
    const api = window.AbhiprayaUI?.json;
    if (!api) return;
    const languageQuery = localStorage.getItem('abhipraya_admin_language') === 'hi' ? '&lang=2' : '';
    try {
      const [payload, versionPayload] = await Promise.all([
        api(`/api/v1/qr?limit=1${languageQuery}`),
        api(`/api/v1/analytics/summary?summary_only=1${languageQuery}`)
      ]);
      const departments = payload.data?.departments || [];
      const versions = versionPayload.data?.available_versions || [];
      departments.forEach((item) => byId('report-department').add(new Option(item.departmentName, item.departmentId)));
      versions.forEach((version) => byId('report-survey-version').add(new Option(`Version ${version}`, version)));
      districtByFacility = new Map();
      allReportFacilities = [];
      reportFacilities = allReportFacilities;
      updateFacilityOptions();
      (payload.data?.districts || []).forEach((district) => byId('report-district').add(new Option(district.districtName, district.districtCode)));
    } catch (error) {
      showError(error.message || 'Unable to load report settings.');
    }
  }

  const now = new Date();
  byId('report-to').value = isoDate(now);
  byId('report-from').value = isoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  byId('report-form').addEventListener('submit', generateReport);
  byId('report-type').addEventListener('change', () => {
    const selectedType = byId('report-type').value;
    const districtReport = selectedType === 'districts' || selectedType === 'social_audit';
    const socialAuditReport = selectedType === 'social_audit';
    byId('report-district-field').hidden = !districtReport;
    byId('report-department-field').hidden = socialAuditReport;
    byId('report-survey-version-field').hidden = socialAuditReport;
    byId('generate-report').innerHTML = socialAuditReport
      ? '<i class="bi bi-file-earmark-text" aria-hidden="true"></i>Generate Social Audit report'
      : '<i class="bi bi-file-earmark-text" aria-hidden="true"></i>Generate report';
    if (!districtReport) {
      byId('report-district').value = '';
      loadDistrictFacilities();
    }
  });
  byId('report-district').addEventListener('change', (event) => loadDistrictFacilities(event.target.value));
  byId('report-facility-search').addEventListener('input', (event) => {
    window.clearTimeout(facilitySearchTimer);
    const query = event.target.value;
    if (!query.trim()) {
      byId('report-facility').value = '';
      renderFacilitySearchResults([]);
      return;
    }
    facilitySearchTimer = window.setTimeout(() => searchReportFacilities(query), 220);
  });
  byId('report-facility-search').addEventListener('blur', () => window.setTimeout(() => {
    byId('report-facility-results').hidden = true;
  }, 160));
  byId('download-csv').addEventListener('click', downloadCsv);
  byId('print-report').addEventListener('click', () => window.print());
  document.querySelector('[data-topnav-toggle]')?.addEventListener('click', (event) => {
    const navigation = byId('primary-navigation');
    const open = navigation.classList.toggle('is-open');
    event.currentTarget.setAttribute('aria-expanded', String(open));
  });
  loadConfiguration();
})();
