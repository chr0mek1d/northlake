(() => {
  'use strict';
  const root = document.querySelector('.reader-world');
  if (!root) return;

  const labels = JSON.parse(document.querySelector('#book-labels').textContent);
  const viewport = root.querySelector('.reader-viewport');
  const stage = root.querySelector('.reader-stage');
  const book = root.querySelector('.reader-book');
  const pages = root.querySelector('.reader-pages');
  const cover = root.querySelector('[data-cover-holder]');
  const volume = cover.querySelector('.closed-volume');
  const actions = root.querySelector('.cover-actions');
  const openButton = actions.querySelector('[data-book-open]');
  const spreads = [...pages.querySelectorAll('[data-spread]')];
  const leaves = [...pages.querySelectorAll('[data-leaf]')];
  const controls = root.querySelector('.reader-controls');
  const contents = root.querySelector('.reader-contents');
  const settings = root.querySelector('#reader-settings');
  const counter = root.querySelector('#book-counter');
  const chapterTitle = root.querySelector('[data-current-chapter]');
  const announcement = root.querySelector('#book-announcement');
  const prev = root.querySelector('[data-book-prev]');
  const next = root.querySelector('[data-book-next]');
  const resume = root.querySelector('[data-book-resume]');
  const motion = root.querySelector('[data-reduce-motion]');
  const edges = [...book.querySelectorAll('[data-turn-edge]')];
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'northlake-book-v2';
  const total = leaves.length;
  const pieceCount = 10;
  const perspective = 2200;

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  if (typeof saved !== 'object' || Array.isArray(saved)) saved = {};

  let current = 0;
  let readingPage = 0;
  let part = 0;
  let single = true;
  let layoutSize = '';
  const partsByPage = new Map();
  let measureTimer;
  let coverTimer;
  let covering = false;
  let activeTurn = null;
  let gesture = null;
  let swipe = null;
  const reduced = () => typeof saved.reduced === 'boolean' ? saved.reduced : systemMotion.matches;
  const step = () => single ? 1 : 2;
  const chapterAt = page => Math.max(0, labels.chapterStarts.findLastIndex(start => start <= page));
  const inside = page => page >= 1 && page <= total;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const busy = () => covering || activeTurn !== null;

  function targetInDirection(direction) {
    const nextPart = part + direction;
    if (single && nextPart >= 0 && nextPart < pageParts(current).length) {
      return { page: current, part: nextPart };
    }
    const page = current + direction * step();
    if (!inside(page)) return null;
    return { page, part: single && direction < 0 ? pageParts(page).length - 1 : 0 };
  }

  function persist() {
    try { localStorage.setItem(key, JSON.stringify(saved)); return true; } catch { return false; }
  }

  function applyMotion() {
    motion.checked = reduced();
    root.classList.toggle('is-reduced', reduced());
    root.classList.toggle('motion-opt-in', !reduced());
    if (reduced()) {
      if (covering) finishCover();
      if (activeTurn) finishTurn(activeTurn.commit);
    }
  }

  const nameInput = root.querySelector('#story-name');
  const aboutInput = root.querySelector('#story-about');
  const form = root.querySelector('#story-application');
  const application = root.querySelector('#book-application');
  const receipt = root.querySelector('#book-receipt');
  const status = root.querySelector('#application-status');
  const send = form.querySelector('button[type=submit]');
  const clean = (value, max) => String(value || '').trim().slice(0, max);
  nameInput.value = clean(saved.name, 48);
  aboutInput.value = clean(saved.about, 400);

  function showReceipt(focus = false) {
    application.hidden = true;
    receipt.hidden = false;
    root.dataset.applicationState = 'sent';
    root.querySelector('#receipt-greeting').textContent = labels.greeting + clean(saved.name, 48);
    if (focus && !receipt.closest('[data-leaf]').hidden) {
      receipt.closest('.leaf-content').scrollTop = 0;
      receipt.querySelector('h3').focus({ preventScroll: true });
    }
  }
  if (saved.sent && saved.name) showReceipt();

  function updateResume() {
    const page = Number(saved.page);
    resume.hidden = !inside(page);
    if (!resume.hidden) {
      resume.textContent = labels.resume;
      resume.title = labels.chapterTitles[chapterAt(page)];
    }
  }

  function updateURL() {
    try {
      const url = new URL(location.href);
      url.searchParams.delete('chapter');
      if (current) url.searchParams.set('page', String(readingPage));
      else url.searchParams.delete('page');
      const block = current && single ? pageParts(current)[part]?.start : 0;
      if (block) url.searchParams.set('block', String(block));
      else url.searchParams.delete('block');
      history.replaceState(null, '', url);
    } catch {}
  }

  function updateNavigation() {
    const end = single ? current : Math.min(current + 1, total);
    const pageLabel = end === current
      ? [labels.page, current, labels.of, total].join(' ')
      : [labels.pagesLabel, current + '–' + end, labels.of, total].join(' ');
    const count = single ? pageParts(current).length : 1;
    counter.textContent = count > 1 ? pageLabel + ' · ' + labels.part.toLowerCase() + ' ' + (part + 1) + '/' + count : pageLabel;
    prev.textContent = targetInDirection(-1) ? labels.previous : labels.cover;
    next.disabled = !targetInDirection(1);
    for (const edge of edges) edge.hidden = !targetInDirection(Number(edge.dataset.turnEdge));

    const chapter = chapterAt(readingPage);
    chapterTitle.textContent = labels.chapterTitles[chapter];
    chapterTitle.hidden = false;
    contents.querySelectorAll('[data-book-page]').forEach(button => {
      if (Number(button.dataset.bookPage) === labels.chapterStarts[chapter]) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    announcement.textContent = labels.chapterTitles[chapter] + ', ' + counter.textContent;
    updateURL();
  }

  function cloneLeaf(original) {
    const clone = original.cloneNode(true);
    clone.hidden = false;
    clone.inert = true;
    clone.removeAttribute('aria-label');
    clone.removeAttribute('data-leaf');
    clone.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    clone.querySelectorAll('input,textarea,button,select').forEach(element => { element.disabled = true; });
    return clone;
  }

  // Keep the author's paragraphs, illustrations and marginalia intact when
  // arranging a logical page into consecutive reading frames on small screens.
  function readingBlocks(leaf) {
    return [...leaf.querySelectorAll('.book-prose > p, .leaf-content > .book-illustration, .leaf-content > .handwritten, .leaf-content > .reader-letter, [data-reading-block]')];
  }

  function showBlocks(leaf, range) {
    for (const [index, block] of readingBlocks(leaf).entries()) {
      block.hidden = Boolean(range && (index < range.start || index >= range.end));
    }
  }

  function measureTray(width) {
    const tray = document.createElement('div');
    tray.className = 'reader-measure';
    tray.setAttribute('aria-hidden', 'true');
    tray.inert = true;
    tray.style.width = width + 'px';
    root.append(tray);
    return tray;
  }

  function pageFits(leaf) {
    const body = leaf.querySelector('.leaf-content');
    return body.scrollHeight <= body.clientHeight + 1;
  }

  function pageParts(page) {
    if (partsByPage.has(page)) return partsByPage.get(page);
    const original = leaves[page - 1];
    const blockCount = readingBlocks(original).length;
    let parts = [{ start: 0, end: blockCount }];
    if (blockCount > 1) {
      const tray = measureTray(book.clientWidth);
      const clone = cloneLeaf(original);
      showBlocks(clone, null);
      tray.append(clone);
      if (!pageFits(clone)) {
        parts = [];
        for (let start = 0; start < blockCount;) {
          let end = start + 1;
          while (end < blockCount) {
            showBlocks(clone, { start, end: end + 1 });
            if (!pageFits(clone)) break;
            end++;
          }
          parts.push({ start, end });
          start = end;
        }
      }
      tray.remove();
    }
    partsByPage.set(page, parts);
    return parts;
  }

  function fitLayout(force = false) {
    const style = getComputedStyle(viewport);
    const height = Math.max(1, Math.floor(viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)));
    const size = viewport.clientWidth + '×' + height;
    if (layoutSize === size && !force) return false;
    layoutSize = size;
    root.style.setProperty('--leaf-height', height + 'px');
    partsByPage.clear();

    single = viewport.clientWidth < 1040 || height < 620;
    if (!single) {
      root.classList.remove('is-single');
      const tray = measureTray(book.clientWidth / 2);
      for (const leaf of leaves) {
        if (leaf.classList.contains('leaf-form')) continue;
        const clone = cloneLeaf(leaf);
        showBlocks(clone, null);
        tray.append(clone);
      }
      single = ![...tray.children].every(pageFits);
      tray.remove();
    }
    root.classList.toggle('is-single', single);
    return true;
  }

  function render(index, position = {}) {
    const requested = clamp(index, 1, total);
    current = single ? requested : Math.floor((requested - 1) / 2) * 2 + 1;
    readingPage = requested;
    const parts = single ? pageParts(current) : [];
    part = !single ? 0 : Number.isInteger(position.block)
      ? Math.max(0, parts.findLastIndex(range => range.start <= position.block))
      : clamp(position.part || 0, 0, parts.length - 1);
    const spread = Math.floor((current - 1) / 2);
    spreads.forEach((element, i) => { element.hidden = i !== spread; });
    leaves.forEach((element, i) => {
      element.hidden = single ? i !== current - 1 : Math.floor(i / 2) !== spread;
      if (element.hidden) return;
      showBlocks(element, single ? parts[part] : null);
      const body = element.querySelector('.leaf-content');
      body.scrollTop = 0;
      if (pageFits(element)) body.removeAttribute('tabindex');
      else body.tabIndex = 0;
    });
    updateNavigation();
    saved.page = readingPage;
    saved.block = single ? parts[part].start : 0;
    persist();
    updateResume();
    for (let page = current - step(); page <= current + step() + 1; page++) {
      leaves[page - 1]?.querySelectorAll('img').forEach(image => { image.loading = 'eager'; });
    }
  }

  function focusPage() {
    leaves[readingPage - 1]?.querySelector('h2')?.focus({ preventScroll: true });
  }

  function finishCover() {
    clearTimeout(coverTimer);
    cover.hidden = true;
    cover.inert = false;
    cover.removeAttribute('aria-hidden');
    stage.classList.remove('is-opening');
    covering = false;
  }

  function open(index = 1, animate = true, block = 0) {
    if (busy() || current) return;
    const old = cover.getBoundingClientRect();
    root.classList.remove('is-cover');
    book.hidden = false;
    controls.hidden = false;
    actions.hidden = true;
    chapterTitle.hidden = false;
    viewport.scrollTop = 0;
    fitLayout(true);
    render(index, { block });
    if (!animate || reduced()) {
      finishCover();
      focusPage();
      return;
    }
    const frame = book.getBoundingClientRect();
    const width = single ? frame.width : frame.width / 2;
    const left = frame.right - width;
    stage.style.setProperty('--cover-sx', String(old.width / width));
    stage.style.setProperty('--cover-sy', String(old.height / frame.height));
    stage.style.setProperty('--cover-dx', old.left + old.width / 2 - left - width / 2 + 'px');
    stage.style.setProperty('--cover-dy', old.top + old.height / 2 - frame.top - frame.height / 2 + 'px');
    cover.querySelector('.cover-inside').replaceChildren(cloneLeaf(leaves[current - 1]));
    cover.setAttribute('aria-hidden', 'true');
    cover.inert = true;
    stage.classList.add('is-opening');
    covering = true;
    coverTimer = setTimeout(finishCover, 1450);
    focusPage();
  }

  function toCover() {
    if (busy()) return;
    book.hidden = true;
    controls.hidden = true;
    actions.hidden = false;
    cover.hidden = false;
    current = 0;
    readingPage = 0;
    chapterTitle.hidden = true;
    root.classList.add('is-cover');
    updateURL();
    announcement.textContent = '';
    contents.open = false;
    viewport.scrollTop = 0;
    openButton.focus({ preventScroll: true });
  }

  function addFace(piece, leaf, kind, offset, width, range) {
    const face = document.createElement('div');
    face.className = 'sheet-face ' + kind;
    const copy = cloneLeaf(leaf);
    showBlocks(copy, range);
    copy.style.width = width + 'px';
    copy.style.left = -offset + 'px';
    face.append(copy);
    piece.append(face);
    return face;
  }

  function beginTurn(target) {
    const direction = target.page > current ? 1 : -1;
    const frontPage = single || direction < 0 ? current : current + 1;
    const backPage = single || direction > 0 ? target.page : target.page + 1;
    const underPage = single || direction < 0 ? target.page : target.page + 1;
    const front = leaves[frontPage - 1];
    const back = leaves[backPage - 1];
    const width = front.offsetWidth;
    const height = front.offsetHeight;
    const pitch = width / pieceCount;
    const hinge = single && direction > 0 ? 0 : width;

    const layer = document.createElement('div');
    layer.className = 'book-sheet';
    layer.setAttribute('aria-hidden', 'true');
    layer.inert = true;
    layer.style.height = height + 'px';

    const underlay = document.createElement('div');
    underlay.className = 'book-turn-underlay';
    underlay.setAttribute('aria-hidden', 'true');
    underlay.inert = true;
    underlay.style.insetInlineStart = !single && direction > 0 ? '50%' : '0';
    underlay.style.width = width + 'px';
    underlay.style.height = height + 'px';
    const targetRange = single ? pageParts(target.page)[target.part] : null;
    const frontRange = single ? pageParts(current)[part] : null;
    const underLeaf = cloneLeaf(leaves[underPage - 1]);
    showBlocks(underLeaf, targetRange);
    underlay.append(underLeaf);

    const pieces = Array.from({ length: pieceCount }, (_, index) => {
      const node = document.createElement('div');
      node.className = 'sheet-piece';
      node.style.width = pitch + 0.6 + 'px';
      node.style.transformOrigin = (direction > 0 ? '0' : pitch + 'px') + ' 50%';
      const forwardOffset = index * pitch;
      const reverseOffset = (pieceCount - index - 1) * pitch;
      const frontFace = addFace(node, front, 'sheet-front', direction > 0 ? forwardOffset : reverseOffset, width, frontRange);
      const backFace = addFace(node, back, 'sheet-back', direction > 0 ? reverseOffset : forwardOffset, width, targetRange);
      layer.append(node);
      return { node, frontFace, backFace };
    });

    const turn = { target, direction, width, pitch, hinge, layer, underlay, pieces, eyeX: book.offsetWidth / 2, progress: 0, frame: 0, commit: false };
    activeTurn = turn;
    pages.append(underlay, layer);
    book.classList.add('is-turning');
    paintTurn(turn, 0);
    return turn;
  }

  function paintTurn(turn, progress) {
    turn.progress = progress;
    const { direction, pitch, hinge, pieces } = turn;
    let x = hinge;
    let z = 1;
    const curl = Math.sin(progress * Math.PI) * 0.88;

    // Each strip follows the tangent of the same sheet. The clipped DOM faces
    // preserve type, illustration and direction on both sides of the paper.
    pieces.forEach(({ node, frontFace, backFace }, i) => {
      const position = (i + 0.5) / pieces.length;
      const angle = clamp(progress * Math.PI + curl * (position - 0.34), 0, Math.PI);
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const edgeX = direction * pitch * cosine;
      const edgeZ = pitch * sine;
      const normalTowardsEye = cosine * (perspective - z - edgeZ / 2)
        - direction * sine * (turn.eyeX - x - edgeX / 2);
      const frontVisible = normalTowardsEye >= 0;
      frontFace.style.visibility = frontVisible ? 'visible' : 'hidden';
      backFace.style.visibility = frontVisible ? 'hidden' : 'visible';
      const left = x - (direction > 0 ? 0 : pitch);
      node.style.transform = 'translate3d(' + left + 'px,0,' + z + 'px) rotateY(' + (-direction * angle) + 'rad)';
      node.style.setProperty('--sheet-shade', String(0.33 * sine * (0.95 - position * 0.5)));
      x += edgeX;
      z += edgeZ;
    });
    turn.underlay.style.setProperty('--under-shadow', String((1 - progress) * 0.17));
    turn.layer.dataset.progress = progress.toFixed(3);
  }

  function finishTurn(commit) {
    const turn = activeTurn;
    if (!turn) return;
    cancelAnimationFrame(turn.frame);
    turn.layer.remove();
    turn.underlay.remove();
    book.classList.remove('is-turning', 'is-dragging');
    activeTurn = null;
    if (commit) {
      render(turn.target.page, turn.target);
      focusPage();
    }
  }

  function settle(turn, commit, duration) {
    turn.commit = commit;
    const from = turn.progress;
    const to = commit ? 1 : 0;
    const start = performance.now();
    function frame(time) {
      const t = clamp((time - start) / duration, 0, 1);
      const eased = 1 - (1 - t) ** 3;
      paintTurn(turn, from + (to - from) * eased);
      if (t >= 1) finishTurn(commit);
      else turn.frame = requestAnimationFrame(frame);
    }
    turn.frame = requestAnimationFrame(frame);
  }

  function go(target) {
    if (busy() || !target) return;
    if (target.page === 0) { toCover(); return; }
    if (!inside(target.page)) return;
    const sameLeaf = single ? target.page === current : Math.floor((target.page - 1) / 2) === Math.floor((current - 1) / 2);
    contents.open = false;
    if (reduced() || sameLeaf) {
      render(target.page, target);
      focusPage();
    } else {
      settle(beginTurn(target), true, 440);
    }
  }

  for (const edge of edges) {
    edge.addEventListener('pointerdown', event => {
      if (busy() || gesture || event.button !== 0 || !event.isPrimary) return;
      const direction = Number(edge.dataset.turnEdge);
      const target = targetInDirection(direction);
      if (!target) return;
      event.preventDefault();
      edge.setPointerCapture(event.pointerId);
      gesture = {
        id: event.pointerId, direction, target, x: event.clientX,
        lastX: event.clientX, lastTime: performance.now(), speed: 0, distance: 0,
        moved: false, turn: null,
      };
      contents.open = false;
    });

    edge.addEventListener('pointermove', event => {
      if (event.pointerId !== gesture?.id) return;
      const now = performance.now();
      gesture.speed = (gesture.lastX - event.clientX) * gesture.direction / Math.max(1, now - gesture.lastTime);
      gesture.lastTime = now;
      gesture.lastX = event.clientX;
      gesture.distance = (gesture.x - event.clientX) * gesture.direction;
      if (Math.abs(gesture.distance) > 5) gesture.moved = true;
      if (gesture.distance > 5 && !gesture.turn && !reduced() && gesture.target.page !== current) {
        gesture.turn = beginTurn(gesture.target);
        book.classList.add('is-dragging');
      }
      if (!gesture.turn) return;
      const factor = single ? 1 : 2;
      const displacement = clamp(gesture.distance / (gesture.turn.width * factor), 0, 1);
      paintTurn(gesture.turn, Math.acos(1 - 2 * displacement) / Math.PI);
    });

    function release(event, canceled) {
      if (event.pointerId !== gesture?.id) return;
      const drag = gesture;
      gesture = null;
      book.classList.remove('is-dragging');
      if (!drag.moved && !canceled) { go(drag.target); return; }
      const flick = performance.now() - drag.lastTime < 130 && drag.speed > 0.45 && drag.distance > 28;
      if (drag.turn && activeTurn === drag.turn) {
        const commit = !canceled && (drag.turn.progress >= 0.30 || flick);
        settle(drag.turn, commit, commit ? 380 : 270);
      } else if (!canceled && (drag.distance > 54 || flick)) {
        go(drag.target);
      }
    }
    edge.addEventListener('pointerup', event => release(event, false));
    edge.addEventListener('pointercancel', event => release(event, true));
    edge.addEventListener('lostpointercapture', event => release(event, true));
  }

  root.querySelectorAll('[data-book-open]').forEach(button => button.addEventListener('click', () => open()));
  resume.addEventListener('click', () => open(Number(saved.page) || 1, true, Number(saved.block) || 0));
  prev.addEventListener('click', () => go(targetInDirection(-1) || { page: 0 }));
  next.addEventListener('click', () => go(targetInDirection(1)));
  contents.querySelectorAll('[data-book-page]').forEach(button => {
    button.addEventListener('click', () => go({ page: Number(button.dataset.bookPage), part: 0 }));
  });
  const closeContents = () => {
    contents.open = false;
    contents.querySelector('summary').focus();
  };
  root.querySelector('[data-close-contents]').addEventListener('click', closeContents);

  root.querySelectorAll('[data-book-settings]').forEach(button => {
    button.addEventListener('click', () => {
      contents.open = false;
      settings.showModal();
    });
  });
  root.querySelector('[data-close-book-settings]').addEventListener('click', () => settings.close());
  settings.addEventListener('click', event => {
    if (event.target !== settings) return;
    const { left, right, top, bottom } = settings.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) settings.close();
  });
  motion.addEventListener('change', () => {
    saved.reduced = motion.checked;
    persist();
    applyMotion();
  });
  systemMotion.addEventListener('change', applyMotion);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && contents.open) {
      event.preventDefault();
      closeContents();
      return;
    }
    if (!current || settings.open || contents.open || event.altKey || event.ctrlKey || event.metaKey
      || event.target.closest('input,textarea,select,dialog') || event.target.isContentEditable) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      go(targetInDirection(event.key === 'ArrowRight' ? 1 : -1));
    }
  });

  pages.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && event.isPrimary && !event.target.closest('button,a,input,textarea,select,summary')) {
      swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
    }
  });
  pages.addEventListener('pointerup', event => {
    if (event.pointerId !== swipe?.id) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 72 && Math.abs(dy) < 52) go(targetInDirection(dx < 0 ? 1 : -1));
  });
  pages.addEventListener('pointercancel', () => { swipe = null; });

  function reflowBook(force = false) {
    if (!current) return;
    if (activeTurn) finishTurn(activeTurn.commit);
    if (covering) finishCover();
    gesture = null;
    const focused = document.activeElement?.closest('[data-leaf]');
    const anchorPage = focused ? Number(focused.dataset.leaf) : readingPage;
    const block = single && anchorPage === current ? pageParts(current)[part]?.start || 0 : 0;
    if (fitLayout(force)) render(anchorPage, { block });
  }
  new ResizeObserver(() => {
    clearTimeout(measureTimer);
    measureTimer = setTimeout(reflowBook, 100);
  }).observe(viewport);
  document.fonts.ready.then(() => reflowBook(true));

  cover.addEventListener('pointermove', event => {
    if (reduced() || current || event.pointerType === 'touch') return;
    const bounds = cover.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    volume.style.setProperty('--tilt-x', (7 - y * 4) + 'deg');
    volume.style.setProperty('--tilt-y', (-17 + x * 6) + 'deg');
    volume.style.setProperty('--light-x', (50 + x * 60) + '%');
    volume.style.setProperty('--light-y', (35 + y * 50) + '%');
  });
  cover.addEventListener('pointerleave', () => {
    volume.style.removeProperty('--tilt-x');
    volume.style.removeProperty('--tilt-y');
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity() || send.disabled) return;
    const name = clean(nameInput.value, 48);
    if (!name) {
      nameInput.value = '';
      form.reportValidity();
      return;
    }
    saved.name = name;
    saved.about = clean(aboutInput.value, 400);
    send.disabled = true;
    root.dataset.applicationState = 'sending';
    root.querySelector('.mobile-mail')?.setAttribute('data-caption', labels.sending);
    status.textContent = labels.sending;
    announcement.textContent = labels.sending;
    setTimeout(() => {
      saved.sent = true;
      const ok = persist();
      showReceipt(true);
      send.disabled = false;
      status.textContent = '';
      announcement.textContent = labels.sent;
      if (!ok) {
        const note = document.createElement('p');
        note.className = 'reader-small';
        note.textContent = labels.notSaved;
        receipt.append(note);
      }
    }, reduced() ? 20 : 1850);
  });

  root.querySelector('[data-edit-application]').addEventListener('click', () => {
    saved.sent = false;
    persist();
    receipt.hidden = true;
    application.hidden = false;
    root.dataset.applicationState = '';
    nameInput.focus({ preventScroll: true });
  });

  applyMotion();
  updateResume();
  const params = new URLSearchParams(location.search);
  const requested = Number(params.get('page')) || labels.chapterStarts[Number(params.get('chapter')) - 1];
  if (Number.isInteger(requested) && inside(requested)) open(requested, false, Number(params.get('block')) || 0);
})();
