(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const integer = new Intl.NumberFormat();
  let facilities = [];
  let exportRows = [];
  const request = async (url) => {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.status !== 'success') throw new Error(payload.message || 'Unable to load Social Audit data.');
    return payload.data || {};
  };
  const message = (text = '') => { $('sa-report-message').textContent = text; $('sa-report-message').hidden = !text; };
  const scoreClass = (value) => value < 60 ? 'priority' : value < 80 ? 'monitor' : '';
  const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

  function setFacilityOptions() {
    const district = $('sa-district').value;
    const select = $('sa-facility');
    const selected = select.value;
    select.replaceChildren(new Option('All permitted facilities', ''));
    facilities.filter((item) => !district || String(item.districtCode) === district)
      .forEach((item) => select.add(new Option(item.facilityName, item.facilityNIN)));
    if ([...select.options].some((item) => item.value === selected)) select.value = selected;
  }

  function applySingleFacilityView() {
    if (facilities.length !== 1) return;
    const facility = facilities[0];
    $('sa-facility').value = String(facility.facilityNIN || '');
    $('sa-district').closest('label').hidden = true;
    $('sa-facility').closest('label').hidden = true;
    document.querySelector('.sa-report-page')?.classList.add('is-single-facility');
    document.querySelector('.sa-side')?.setAttribute('hidden', '');
    const title = document.querySelector('.sa-report-title h1');
    const subtitle = document.querySelector('.sa-report-subtitle');
    if (title) title.textContent = 'My Facility Social Audit Dashboard';
    if (subtitle) subtitle.textContent = `${facility.facilityName || 'My facility'} · Social Audit reporting`;
  }

  function indicatorMarkup(item) {
      const score = Number(item.compliance) || 0;
      const style = scoreClass(score);
      const question = item.question?.en || item.question?.hi || item.question_id;
      return `<article class="sa-indicator ${style}"><div class="sa-indicator-top"><span class="sa-question-id">${esc(item.question_id)}</span><div><strong>${esc(question)}</strong><p>${integer.format(Number(item.responses) || 0)} responses</p></div></div><div class="sa-score-row"><i><b style="width:${Math.max(0, Math.min(100, score))}%"></b></i><span>${score.toFixed(1)}%</span></div></article>`;
  }
  function renderIndicatorGroup(title, subtitle, tone, items) {
    if (!items.length) return '';
    return `<section class="surface sa-indicator-panel ${tone}"><header><div><p class="eyebrow">${subtitle}</p><h2>${title}</h2></div><span class="sa-group-count">${items.length} indicators</span></header><div class="sa-indicators">${items.map(indicatorMarkup).join('')}</div></section>`;
  }
  function renderIndicators(items) {
    const target = $('sa-indicators');
    if (!items.length) { target.innerHTML = '<p class="sa-empty">No completed Social Audit responses match these filters.</p>'; return; }
    const high = items.filter((item) => Number(item.compliance) >= 80);
    const medium = items.filter((item) => Number(item.compliance) >= 60 && Number(item.compliance) < 80);
    const low = items.filter((item) => Number(item.compliance) < 60);
    target.innerHTML = renderIndicatorGroup('Best performing indicators', '80% or above compliance', 'high', high)
      + renderIndicatorGroup('Indicators to monitor', '60% to 79.9% compliance', 'medium', medium)
      + renderIndicatorGroup('Priority action required', 'Below 60% compliance', 'low', low);
  }

  function renderDistricts(items) {
    const target = $('sa-district-list');
    if (!items.length) { target.innerHTML = '<li class="sa-empty">No district results yet.</li>'; return; }
    target.innerHTML = [...items].sort((left, right) => String(left.district_name || '').localeCompare(String(right.district_name || ''))).map((item, index) => `<li><span class="sa-rank">${index + 1}</span><span><span class="sa-facility-name">${esc(item.district_name)}</span><small class="sa-facility-meta">${integer.format(Number(item.facilities_completed) || 0)} facilities completed</small></span><strong class="sa-facility-score">${Number(item.compliance || 0).toFixed(1)}%</strong></li>`).join('');
  }
  function downloadExcel() {
    const rows = [['District', 'Block', 'Facility NIN', 'Facility name', 'Social Audit month', 'Participants', 'Answers analysed', 'Compliance %']];
    exportRows.forEach((item) => rows.push([item.district_name, item.block_name, item.facility_nin, item.facility_name, item.audit_month, item.participants, item.answers, item.compliance]));
    const csv = '\ufeff' + rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'social-audit-report.csv'; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }

  async function loadReport() {
    message();
    const query = new URLSearchParams();
    ['facility', 'district', 'from', 'to'].forEach((name) => { const value = $(`sa-${name}`).value; if (value) query.set(name === 'facility' ? 'facility_nin' : name === 'district' ? 'district_id' : name, value); });
    try {
      query.set('_', Date.now().toString());
      const data = await request(`/api/v1/social-audit/report?${query.toString()}`);
      exportRows = data.export_rows || [];
      $('sa-download').disabled = exportRows.length === 0;
      const overview = data.overview || {};
      $('sa-submissions').textContent = integer.format(Number(overview.submissions) || 0);
      $('sa-facilities').textContent = integer.format(Number(overview.facilities) || 0);
      const configured = Number(overview.configured_facilities) || facilities.filter((item) => !$('sa-district').value || String(item.districtCode) === $('sa-district').value).length;
      const facilityCount = Number(overview.facilities) || 0;
      const coverage = configured ? facilityCount / configured * 100 : 0;
      $('sa-facility-coverage').textContent = configured ? `${facilityCount} of ${configured} selected facilities` : 'No facilities in scope';
      $('sa-facility-meter').style.width = `${Math.max(0, Math.min(100, coverage))}%`;
      $('sa-answers').textContent = integer.format(Number(overview.answers) || 0);
      $('sa-indicator-count').textContent = integer.format(Number(overview.indicators) || 0);
      const compliance = Number(overview.compliance) || 0;
      $('sa-compliance').textContent = `${compliance.toFixed(1)}%`;
      $('sa-compliance-meter').style.width = `${Math.max(0, Math.min(100, compliance))}%`;
      $('sa-compliance-note').textContent = overview.answers ? 'Positive answers across indicators' : 'No responses in this selection';
      const indicators = data.indicators || [];
      $('sa-priority-count').textContent = integer.format(indicators.filter((item) => Number(item.compliance) < 60).length);
      renderIndicators(indicators); renderDistricts(data.districts || []);
    } catch (error) { exportRows = []; $('sa-download').disabled = true; message(error.message); renderIndicators([]); renderDistricts([]); }
  }

  async function init() {
    try {
      const config = await request('/api/v1/qr?limit=0');
      facilities = config.facilities || [];
      const uniqueDistricts = new Map();
      (config.districts || []).forEach((item) => {
        const code = String(item.districtCode || '').trim();
        if (code && !uniqueDistricts.has(code)) uniqueDistricts.set(code, item.districtName || 'District not specified');
      });
      [...uniqueDistricts.entries()]
        .sort((left, right) => String(left[1]).localeCompare(String(right[1])))
        .forEach(([code, name]) => $('sa-district').add(new Option(name, code)));
      setFacilityOptions();
      applySingleFacilityView();
      await loadReport();
    } catch (error) { message(error.message); }
  }
  $('sa-district').addEventListener('change', () => { setFacilityOptions(); loadReport(); });
  $('sa-report-filters').addEventListener('submit', (event) => { event.preventDefault(); loadReport(); });
  $('sa-download').addEventListener('click', downloadExcel);
  init();
})();
