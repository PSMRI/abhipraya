(() => {
  'use strict';
  const app = document.querySelector('#app');
  const token = new URLSearchParams(location.search).get('token') || '';
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let data, language = '', current = 0, audioEnabled = false, audioMuted = false, activeAudio = null, playbackVersion = 0, autoPlayTimer = null;
  const request = async (url, options = {}) => { const response = await fetch(url, { headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers || {}) }, ...options }); const body = await response.json().catch(() => ({})); if (!response.ok || body.status !== 'success') throw new Error(body.message || 'Unable to load survey.'); return body.data; };
  const respondentKey = () => localStorage.socialAuditKey || (localStorage.socialAuditKey = crypto.randomUUID());
  const audio = (question) => question.audio?.[language] ? `/${question.audio[language]}?v=20261215-q2-cho` : '';
  const selectionAudio = (value) => `/ui/assets/audio/social-audit/${language}/selected-${value}.mp3?v=20261215-q2-cho`;
  const requiredAudio = () => `/ui/assets/audio/social-audit/${language}/selected-required.mp3?v=20261215-q2-cho`;
  const stopPlayback = () => {
    playbackVersion += 1;
    if (autoPlayTimer !== null) { window.clearTimeout(autoPlayTimer); autoPlayTimer = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (!activeAudio) return;
    activeAudio.pause(); activeAudio.currentTime = 0; activeAudio = null;
  };
  const startAudio = (source, version) => {
    if (audioMuted || !source || version !== playbackVersion) return;
    const player = new Audio(source);
    activeAudio = player;
    player.addEventListener('ended', () => { if (activeAudio === player) activeAudio = null; }, { once: true });
    player.play().catch(() => { if (activeAudio === player) activeAudio = null; });
  };
  const spokenGuidance = (question) => {
    const isHindi = language === 'hi';
    const answers = question.type === 'yes_no'
      ? (isHindi ? 'हाँ के लिए हरा दबाएं। नहीं के लिए लाल दबाएं।' : 'Choose green for Yes, or red for No.')
      : (isHindi ? 'हाँ के लिए हरा दबाएं। नहीं के लिए लाल दबाएं। कभी-कभी के लिए नारंगी दबाएं। पता नहीं के लिए नीला दबाएं।' : 'Choose green for Yes, red for No, orange for Sometimes, or blue for Don\'t know.');
    const navigation = current === 0
      ? (isHindi ? 'आगे बढ़ने के लिए बैंगनी दबाएं।' : 'Choose Next to continue.')
      : current === data.questions.length - 1
        ? (isHindi ? 'पीछे जाने के लिए पीला दबाएं। सर्वे जमा करने के लिए बैंगनी दबाएं।' : 'Choose Back to return, or Submit to finish.')
        : (isHindi ? 'पीछे जाने के लिए पीला दबाएं। आगे बढ़ने के लिए बैंगनी दबाएं।' : 'Choose Back to return, or Next to continue.');
    return `${question.text[language] || question.text.en} ${answers} ${navigation}`;
  };
  const speak = (text) => {
    if (audioMuted || !('speechSynthesis' in window)) return false;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utterance);
    return true;
  };
  const playQuestion = (question) => { stopPlayback(); startAudio(audio(question), playbackVersion); };
  const queueQuestion = (question) => {
    stopPlayback();
    const version = playbackVersion;
    autoPlayTimer = window.setTimeout(() => { if (version === playbackVersion) playQuestion(question); }, 300);
  };
  const playSelection = (value) => { stopPlayback(); startAudio(selectionAudio(value), playbackVersion); };
  const showSelectionRequired = () => {
    const message = language === 'hi' ? 'कृपया आगे बढ़ने से पहले एक उत्तर चुनें।' : 'Please select an answer before continuing.';
    const existing = app.querySelector('.selectionRequired');
    if (existing) existing.remove();
    app.querySelector('.qbox')?.insertAdjacentHTML('beforeend', `<p class="selectionRequired" role="alert">${message}</p>`);
    play(requiredAudio());
  };
  const play = (source) => { stopPlayback(); startAudio(source, playbackVersion); };
  const audioControls = () => `<div class="audioControls" aria-label="Audio controls"><button class="audioControl" id="sound" type="button" title="Play audio again" aria-label="Play audio again">🔊</button><button class="audioControl" id="mute" type="button" title="${audioMuted ? 'Turn audio on' : 'Mute audio'}" aria-label="${audioMuted ? 'Turn audio on' : 'Mute audio'}" aria-pressed="${audioMuted}">${audioMuted ? '🔇' : '🔈'}</button></div>`;
  const toggleMute = () => { audioMuted = !audioMuted; if (audioMuted) stopPlayback(); };
  function languageScreen() {
    app.innerHTML = `<div class="lang">${audioControls()}<h1 class="title">Social Audit Survey</h1><p>भाषा चुनें / Select language</p><button class="button" data-language="en">English</button><button class="button" data-language="hi">हिन्दी</button></div>`;
    app.onclick = (event) => {
      if (event.target.id === 'mute') { toggleMute(); languageScreen(); return; }
      if (event.target.id === 'sound') { audioMuted = false; play('/ui/assets/audio/social-audit/hi/language_select.mp3'); return; }
      if (event.target.dataset.language) {
        language = event.target.dataset.language;
        audioEnabled = !audioMuted;
        // Start inside the language-button tap so mobile browsers permit
        // playback, matching the OPD survey's first-question behaviour.
        playQuestion(data.questions[current]);
        render();
      }
    };
  }
  function render() {
    const question = data.questions[current]; const options = data.answer_options[question.type]?.[language] || data.answer_options[question.type]?.en || []; const answer = data.answers?.[question.id] || '';
    app.innerHTML = `${audioControls()}<h1 class="title">${language === 'hi' ? 'सामाजिक अंकेक्षण सर्वेक्षण' : 'Social Audit Survey'}</h1><p class="progress">${language === 'hi' ? 'प्रश्न' : 'Question'} ${current + 1} ${language === 'hi' ? '/' : 'of'} ${data.questions.length}</p><div class="progressbar"><span style="width:${(current + 1) * 100 / data.questions.length}%"></span></div><section class="qbox"><h3>${escapeHtml(question.text[language] || question.text.en)}</h3>${options.map((item) => `<label class="option option-${escapeHtml(item.value)}"><input type="radio" name="answer" value="${escapeHtml(item.value)}" ${answer === item.value ? 'checked' : ''}>${escapeHtml(item.label)}</label>`).join('')}</section><div class="nav"><button class="back" id="back" ${current ? '' : 'disabled'}>← ${language === 'hi' ? 'पीछे' : 'Back'}</button><button class="${current === data.questions.length - 1 ? 'submit' : 'next'}" id="next">${current === data.questions.length - 1 ? (language === 'hi' ? 'सबमिट करें ✓' : 'Submit ✓') : (language === 'hi' ? 'आगे →' : 'Next →')}</button></div>`;
    app.onclick = async (event) => { if (event.target.id === 'mute') { toggleMute(); render(); return; } if (event.target.id === 'sound') { audioMuted = false; audioEnabled = true; playQuestion(question); return; } if (event.target.id === 'back') { stopPlayback(); current--; render(); if (audioEnabled && !audioMuted) queueQuestion(data.questions[current]); return; } if (event.target.id !== 'next') return; const selected = app.querySelector('input:checked'); if (!selected) return showSelectionRequired(); stopPlayback(); (data.answers ||= {})[question.id] = selected.value; if (current < data.questions.length - 1) { current++; render(); if (audioEnabled && !audioMuted) queueQuestion(data.questions[current]); return; } try { await request('/api/v1/social-audit/submit', { method: 'POST', body: JSON.stringify({ token, language, answers: data.answers, respondent_key: respondentKey() }) }); app.innerHTML = `<div class="lang"><h1 class="title">Thank you</h1><p>${language === 'hi' ? 'आपकी राय सफलतापूर्वक दर्ज हो गई है।' : 'Your opinion has been submitted successfully.'}</p></div>`; } catch (error) { alert(error.message); } };
    // Keep the answer visible so users can follow the spoken colour guidance
    // and use the Next button, matching the OPD survey flow.
    app.onchange = (event) => {
      if (event.target.name === 'answer') playSelection(event.target.value);
    };
  }
  request(`/api/v1/social-audit/resolve?token=${encodeURIComponent(token)}`).then((result) => { data = result; languageScreen(); }).catch((error) => { app.innerHTML = `<p class="error">${escapeHtml(error.message)}</p>`; });
})();
