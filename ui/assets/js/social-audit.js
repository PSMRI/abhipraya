(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const message = (text) => {
    $('social-message').textContent = text;
    $('social-message').hidden = !text;
  };
  const request = async (url, options = {}) => {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.status !== 'success') {
      throw new Error(body.message || 'Request failed.');
    }
    return body.data;
  };

  async function init() {
    try {
      const data = await request('/api/v1/qr?limit=500');
      (data.facilities || []).forEach((item) => {
        $('social-facility').add(new Option(`${item.facilityName} — ${item.facilityNIN}`, item.facilityNIN));
      });
      $('social-date').min = new Date().toISOString().slice(0, 10);
      const reports = document.createElement('a');
      reports.href = '/admin/social-audit-reports';
      reports.className = 'social-audit-report-link';
      reports.innerHTML = '<i class="bi bi-bar-chart-line" aria-hidden="true"></i> View Social Audit reports';
      document.querySelector('.social-head')?.append(reports);
    } catch (error) {
      message(error.message);
    }
  }

  const generatedQrUrl = (surveyUrl) =>
    `/ui/qr-image.php?format=svg&data=${encodeURIComponent(location.origin + surveyUrl)}`;

  $('social-audit-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const csrf = (await request('/api/v1/auth/csrf')).csrf_token;
      const data = await request('/api/v1/social-audit/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({
          facility_nin: $('social-facility').value,
          survey_date: $('social-date').value,
        }),
      });
      const qr = $('social-qr');
      qr.src = '/ui/assets/icons/qr.svg';
      $('social-facility-name').textContent = data.facility_name;
      $('social-date-name').textContent = data.survey_date;
      $('social-open').href = data.survey_url;
      $('social-result').hidden = false;
      qr.onload = () => message('');
      qr.onerror = () => {
        qr.onerror = null;
        qr.src = '/ui/assets/icons/qr.svg';
        message('The QR image could not be created. Use “Open public survey” to continue.');
      };
      qr.src = generatedQrUrl(data.survey_url);
    } catch (error) {
      message(error.message);
    }
  });

  init();
})();
