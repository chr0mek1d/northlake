(() => {
  const root = document.querySelector('[data-student-portal]');
  if (!root) return;

  const { labels: t, places, tracks, links } = JSON.parse(root.querySelector('#portal-data').textContent);
  const select = root.querySelector('[data-portal-program]');
  const content = root.querySelector('[data-portal-content]');
  const status = root.querySelector('[data-portal-status]');
  const tabs = [...root.querySelectorAll('[data-portal-tab]')];
  const tabsByName = new Map(tabs.map(tab => [tab.dataset.portalTab, tab]));
  const byTrack = new Map(tracks.map(track => [track.id, track]));
  const storageKey = 'northlake-student-v1';
  const audio = new Audio();
  const days = t.days.length;
  const escape = value => String(value).replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const read = key => {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  };
  const remembered = read(storageKey);
  const saved = object(remembered) ? remembered : {};
  if (!object(saved.work)) saved.work = {};
  const receipt = read('northlake-book-v2');
  if (receipt?.sent && typeof receipt.name === 'string' && receipt.name.trim()) {
    root.querySelector('[data-portal-greeting]').textContent = t.greeting + receipt.name.trim().slice(0, 48);
  }

  let track;
  let record;
  let view = 'week';
  let day = 0;
  let course = 0;
  let playback;
  let frameTimer;

  function readRecord() {
    const activity = track.exercise;
    const old = object(saved.work[track.id]) ? saved.work[track.id] : {};
    if (activity.kind === 'choices') {
      const answers = activity.steps.map((step, index) => {
        const answer = old.answers?.[index];
        return Number.isInteger(answer) && answer >= 0 && answer < step.options.length ? answer : -1;
      });
      return { answers, reviewed: old.reviewed === true && answers.every(answer => answer >= 0) };
    }
    const order = Array.isArray(old.order)
      ? [...new Set(old.order.filter(id => activity.items.some(item => item.id === id)))].slice(0, 3)
      : [];
    return { order, reviewed: old.reviewed === true && order.length === 3 };
  }

  function remember(announce = false) {
    saved.program = track.id;
    saved.work[track.id] = record;
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved));
      if (announce) status.textContent = t.saved;
    } catch {
      if (announce) status.textContent = t.unsaved;
    }
  }

  function bounded(value, max) {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 && number < max ? number : 0;
  }

  function applyURL() {
    stopPreview();
    const query = new URLSearchParams(location.search);
    track = byTrack.get(query.get('program')) || byTrack.get(saved.program) || tracks[0];
    view = tabsByName.has(query.get('tab')) ? query.get('tab') : 'week';
    day = bounded(query.get('day'), days);
    course = bounded(query.get('course'), track.classes.length);
    record = readRecord();
    select.value = track.id;
    render();
  }

  function updateURL() {
    const url = new URL(location.href);
    url.searchParams.set('program', track.id);
    if (view === 'week') url.searchParams.delete('tab');
    else url.searchParams.set('tab', view);
    if (day > 0) url.searchParams.set('day', String(day));
    else url.searchParams.delete('day');
    if (view === 'courses' && course > 0) url.searchParams.set('course', String(course));
    else url.searchParams.delete('course');
    try { history.replaceState(null, '', url); } catch {}
  }

  function ready() {
    return record.answers ? record.answers.every(answer => answer >= 0) : record.order.length === 3;
  }

  function complete() {
    if (!record.reviewed) return false;
    const exercise = track.exercise;
    if (exercise.kind === 'choices') return exercise.steps.every((step, index) => record.answers[index] === step.correct);
    return exercise.kind === 'sound' || exercise.order.every((id, index) => record.order[index] === id);
  }

  function progress() {
    if (complete()) return t.done;
    return record.answers?.some(answer => answer >= 0) || record.order?.length ? t.progress : t.noDraft;
  }

  const link = (href, label) => `<a class="portal-link" href="${escape(href)}">${escape(label)}</a>`;
  const action = (name, label) => `<button type="button" class="portal-text-button" data-portal-view="${name}">${escape(label)}</button>`;
  const mapLink = slug => link(places[slug].map, t.onMap);
  const placeLink = slug => link(places[slug].page, places[slug].name);
  const classLink = (index, label) =>
    `<button type="button" class="portal-text-button" data-portal-course="${index}">${escape(label)}</button>`;
  const moved = () => track.id === 'music-production-sound-design';

  function eventsForDay() {
    if (track.expanded) return day === 4 ? [['16:00', track.exercise.title, t.taskDue, '', action('lab', t.openTask)]] : [];
    if (day === 0) return [['08:45', t.orientation, t.orientationDesc, 'student-services', link(links.access, t.accessDetails)]];
    if (day === 1) return [['12:50', t.lunch, t.lunchDesc, 'cedar-shore-cafe', link(links.cafeMenu, t.cafeMenu)]];
    if (day === 4) return [
      ['16:00', track.exercise.title, t.taskDue, '', action('lab', t.openTask)],
      ['17:30', t.showcase, t.showcaseDesc, 'theatre-gallery', link(links.thread, t.forum)],
    ];
    return [];
  }

  function scheduleView() {
    const rows = track.schedule[day].map(({ course: index, lesson, start, end }) => {
      const subject = track.classes[index];
      return [start, subject.name, subject.sessions[lesson], subject.place, classLink(index, t.details), end,
        moved() && day === 0 && index === 0 && lesson === 0 ? t.moved : ''];
    }).concat(eventsForDay()).sort((left, right) => left[0].localeCompare(right[0]));
    return `<div class="portal-panel-heading"><h2>${escape(t.days[day])}</h2></div>
      <div class="portal-days" role="group" aria-label="${t.daysLabel}">
        ${t.shortDays.map((name, index) => `<button type="button" data-portal-day="${index}"
          aria-label="${escape(t.days[index])}" aria-pressed="${index === day}">${escape(name)}</button>`).join('')}
      </div>
      <ol class="portal-schedule">
        ${rows.map(([start, title, text, place, extra, end, note]) => `<li class="portal-session">
          <div class="portal-time"><time datetime="${start}">${start}</time>${end ? `<small>${end}</small>` : ''}</div>
          <div>
            ${note ? `<span class="portal-session-note">${note}</span>` : ''}
            <h3>${escape(title)}</h3><p>${escape(text)}</p>
            <div class="portal-session-links">${place ? `${placeLink(place)}${mapLink(place)}` : ''}${extra}</div>
          </div>
        </li>`).join('')}
      </ol>`;
  }

  function coursesView() {
    const subject = track.classes[course];
    return `<div class="portal-panel-heading"><h2>${t.studyList}</h2>${link(track.program, t.programPage)}</div>
      <div class="portal-course-picker" role="group" aria-label="${t.studyList}">
        ${track.classes.map((item, index) => `<button type="button" data-portal-course="${index}"
          aria-pressed="${index === course}">${escape(item.name)}</button>`).join('')}
      </div>
      <article class="portal-course-details">
        <h3>${escape(subject.name)}</h3>
        <div class="portal-session-links">${placeLink(subject.place)}${mapLink(subject.place)}</div>
        <h4>${t.activities}</h4>
        <ol>${subject.sessions.map(session => `<li>${escape(session)}</li>`).join('')}</ol>
        <h4>${t.materials}</h4><p>${escape(subject.materials)}</p>
        ${action('lab', t.openTask)}
      </article>`;
  }

  function inboxView() {
    const first = track.classes[0];
    return `<div class="portal-panel-heading"><h2>${t.inbox}</h2></div>
      <ul class="portal-inbox">
        <li><span>${t.lecturer}</span><h3>${escape(moved() ? t.moved : first.name)}</h3>
          <p>${escape(first.sessions[0])}. ${t.materials} — ${escape(first.materials)}</p>${classLink(0, t.details)} ${mapLink(first.place)}</li>
        <li><span>${t.days[1]} · 12:50</span><h3>${t.lunch}</h3><p>${t.lunchDesc}</p>${link(links.cafeMenu, t.cafeMenu)}</li>
        <li><span>${t.days[4]} · 17:30</span><h3>${t.showcase}</h3><p>${t.showcaseDesc}</p>
          ${link(links.notice, t.readNotice)} ${link(links.seats, t.forum)}</li>
      </ul>`;
  }

  function choicesMarkup() {
    return track.exercise.steps.map((step, index) => `<fieldset class="portal-decision">
      <legend>${escape(step.prompt)}</legend>
      ${step.options.map((option, value) => `<label class="portal-choice">
        <input type="radio" name="portal-option-${index}" data-portal-decision="${index}" value="${value}" ${record.answers[index] === value ? 'checked' : ''}>
        <span>${escape(option)}</span>
      </label>`).join('')}
    </fieldset>`).join('');
  }

  function sequenceMarkup() {
    const { items, kind, media } = track.exercise;
    const audioTask = kind === 'sound';
    const previewLabel = audioTask ? t.hearMix : media === 'film' ? t.showCut : '';
    return `<div class="portal-sequence">
      <section><h3>${t.available}</h3>
        <ul class="portal-piece-bank">${items.map(item => `<li>
          ${item.photo ? `<img src="${escape(item.photo)}" width="800" height="450" alt="" loading="lazy">` : ''}
          <strong>${escape(item.name)}</strong><p>${escape(item.detail)}</p>
          <div class="portal-piece-actions">
            <button type="button" class="portal-text-button" data-add-piece="${item.id}"
              ${record.order.includes(item.id) || record.order.length === 3 ? 'disabled' : ''}>${t.add}</button>
            ${audioTask ? `<button type="button" class="portal-text-button" data-play-piece="${item.id}">${t.listen}</button> ${link(item.map, t.onMap)}` : ''}
          </div>
        </li>`).join('')}</ul>
      </section>
      <section class="portal-sequence-board"><h3>${t.assemble}${audioTask ? ' · 30 ' + (document.documentElement.lang === 'en' ? 'sec' : 'с') : ''}</h3>
        <ol class="portal-slots">${[0, 1, 2].map(index => {
          const item = items.find(piece => piece.id === record.order[index]);
          return `<li><span class="portal-slot-index">${index + 1}</span><div>
            <strong>${escape(item?.name || t.emptySlot)}</strong>
            ${item ? `<div class="portal-piece-actions">
              <button type="button" data-shift-piece="${index}" data-shift="-1" ${index === 0 ? 'disabled' : ''}>${t.earlier}</button>
              <button type="button" data-shift-piece="${index}" data-shift="1" ${index === record.order.length - 1 ? 'disabled' : ''}>${t.later}</button>
              <button type="button" data-remove-piece="${index}">${t.remove}</button>
            </div>` : ''}
          </div></li>`;
        }).join('')}</ol>
        ${previewLabel ? `<div class="portal-preview-actions">
          <button type="button" class="button quiet" data-play-sequence ${ready() ? '' : 'disabled'}>${previewLabel}</button>
          <button type="button" class="portal-text-button" data-stop-preview disabled>${t.stop}</button>
        </div><div class="portal-media-preview" data-media-preview aria-live="polite"></div>` : ''}
      </section>
    </div>`;
  }

  function reviewMarkup() {
    if (!record.reviewed) return '';
    const exercise = track.exercise;
    const good = complete();
    const note = good ? exercise.success : exercise.kind === 'order' ? t.orderTip : t.nextTry;
    return `<aside class="portal-review"><h3>${t.coach}</h3><p>${escape(note)}</p>
      ${exercise.steps ? `<ol>${exercise.steps.map((step, index) => `<li><b>${record.answers[index] === step.correct ? t.goodStep : t.revisit}</b>
        <span>${escape(step.reason)}</span></li>`).join('')}</ol>` : ''}
    </aside>`;
  }

  function labView() {
    const exercise = track.exercise;
    return `<div class="portal-panel-heading"><h2>${escape(exercise.title)}</h2><p>${t.due}</p></div>
      <p class="portal-task-brief">${escape(exercise.brief)}</p>
      <div data-portal-work>${exercise.kind === 'choices' ? choicesMarkup() : sequenceMarkup()}</div>
      <button type="button" class="button primary portal-check" data-portal-check ${ready() ? '' : 'disabled'}>${t.check}</button>
      <div data-portal-review aria-live="polite">${reviewMarkup()}</div>`;
  }

  function updateAside() {
    root.querySelector('[data-portal-kicker]').textContent = track.professional ? t.professionalWeek : t.introductoryWeek;
    root.querySelector('[data-portal-task-title]').textContent = track.exercise.title;
    root.querySelector('[data-portal-task-status]').textContent = progress();
    root.classList.toggle('portal-complete', complete());
  }

  function themeLinks() {
    const theme = document.documentElement.dataset.theme;
    if (!theme) return;
    for (const anchor of content.querySelectorAll('a[href]')) {
      const url = new URL(anchor.href, location.href);
      if (url.pathname.endsWith('.html')) {
        url.searchParams.set('theme', theme);
        anchor.href = url.href;
      }
    }
  }

  function render() {
    for (const tab of tabs) {
      const active = tab.dataset.portalTab === view;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute('aria-selected', String(active));
    }
    content.setAttribute('aria-labelledby', tabsByName.get(view).id);
    const renderPanel = { week: scheduleView, courses: coursesView, lab: labView, inbox: inboxView }[view];
    content.innerHTML = renderPanel();
    updateAside();
    themeLinks();
  }

  function switchView(next, moveFocus = false) {
    stopPreview();
    view = next;
    updateURL();
    render();
    if (moveFocus) content.focus();
  }

  function stopPreview(clear = true) {
    audio.pause();
    clearTimeout(frameTimer);
    playback = null;
    const stop = root.querySelector('[data-stop-preview]');
    if (stop) stop.disabled = true;
    const preview = root.querySelector('[data-media-preview]');
    if (preview && clear) preview.replaceChildren();
  }

  function previewPiece() {
    const run = playback;
    if (!run) return;
    const item = run.items[run.index];
    const preview = root.querySelector('[data-media-preview]');
    if (!item || !preview) {
      stopPreview(false);
      return;
    }
    preview.innerHTML = `${item.photo ? `<img src="${escape(item.photo)}" width="800" height="450" alt="">` : ''}
      <p>${run.items.length > 1 ? `${run.index + 1} / ${run.items.length} · ` : ''}${escape(item.name)}</p>`;
    if (item.audio) {
      audio.src = item.audio;
      audio.play().catch(() => {
        if (playback !== run) return;
        preview.textContent = t.playError;
        stopPreview(false);
      });
    } else {
      frameTimer = setTimeout(advancePreview, 2100);
    }
  }

  function advancePreview() {
    if (!playback) return;
    playback.index++;
    previewPiece();
  }

  function startPreview(ids) {
    stopPreview();
    const items = ids.map(id => track.exercise.items.find(item => item.id === id));
    playback = { items, index: 0 };
    root.querySelector('[data-stop-preview]').disabled = false;
    previewPiece();
  }

  function changedOrder(focusSelector) {
    stopPreview();
    record.reviewed = false;
    content.querySelector('[data-portal-work]').innerHTML = sequenceMarkup();
    content.querySelector('[data-portal-check]').disabled = !ready();
    content.querySelector('[data-portal-review]').replaceChildren();
    themeLinks();
    updateAside();
    remember();
    (content.querySelector(focusSelector + ':not(:disabled)') ||
      content.querySelector('[data-add-piece]:not(:disabled), [data-portal-check]:not(:disabled)'))?.focus({ preventScroll: true });
  }

  select.addEventListener('change', () => {
    const next = byTrack.get(select.value);
    if (!next) return;
    track = next;
    day = 0;
    course = 0;
    record = readRecord();
    remember();
    switchView('week');
  });
  root.addEventListener('change', event => {
    const input = event.target.closest('[data-portal-decision]');
    if (!input) return;
    record.answers[Number(input.dataset.portalDecision)] = Number(input.value);
    record.reviewed = false;
    content.querySelector('[data-portal-check]').disabled = !ready();
    content.querySelector('[data-portal-review]').replaceChildren();
    remember();
    updateAside();
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (data.portalTab) switchView(data.portalTab);
    else if (data.portalView) switchView(data.portalView, true);
    else if (data.portalDay !== undefined) {
      day = bounded(data.portalDay, days);
      updateURL();
      render();
      content.querySelector(`[data-portal-day="${day}"]`).focus({ preventScroll: true });
    } else if (data.portalCourse !== undefined) {
      course = bounded(data.portalCourse, track.classes.length);
      switchView('courses', true);
    } else if (data.addPiece && record.order.length < 3 && !record.order.includes(data.addPiece)) {
      record.order.push(data.addPiece);
      changedOrder(`[data-remove-piece="${record.order.length - 1}"]`);
    } else if (data.removePiece !== undefined) {
      const [removed] = record.order.splice(Number(data.removePiece), 1);
      changedOrder(`[data-add-piece="${removed}"]`);
    } else if (data.shiftPiece !== undefined) {
      const index = Number(data.shiftPiece);
      const to = index + Number(data.shift);
      [record.order[index], record.order[to]] = [record.order[to], record.order[index]];
      changedOrder(`[data-shift-piece="${to}"][data-shift="${data.shift}"]`);
    } else if (data.playPiece) startPreview([data.playPiece]);
    else if (button.hasAttribute('data-play-sequence') && ready()) startPreview(record.order);
    else if (button.hasAttribute('data-stop-preview')) stopPreview();
    else if (button.hasAttribute('data-portal-check') && ready()) {
      record.reviewed = true;
      content.querySelector('[data-portal-review]').innerHTML = reviewMarkup();
      updateAside();
      remember(true);
    }
  });
  root.querySelector('.portal-tabs').addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target);
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
      (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
    switchView(tabs[next].dataset.portalTab);
    tabs[next].focus();
  });
  audio.addEventListener('ended', advancePreview);
  window.addEventListener('pagehide', () => stopPreview());
  window.addEventListener('popstate', applyURL);
  applyURL();
})();
