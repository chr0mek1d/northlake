(() => {
  const plainClick = event => !event.defaultPrevented && event.button === 0 &&
    !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  function replaceURL(url) {
    try {
      history.replaceState(null, '', url);
    } catch (error) {
      if (location.protocol !== 'file:') throw error;
    }
  }

  const atlas = document.querySelector('[data-campus-atlas]');
  if (atlas) enhanceAtlas(atlas);
  const menu = document.querySelector('[data-cedar-menu]');
  if (menu) enhanceMenu(menu);

  function enhanceAtlas(root) {
    const geometry = JSON.parse(root.querySelector('#campus-atlas-geometry').textContent);
    const figure = root.querySelector('.atlas-figure');
    const viewport = root.querySelector('[data-atlas-viewport]');
    const world = root.querySelector('[data-atlas-world]');
    const filters = [...root.querySelectorAll('[data-atlas-filter]')];
    const links = [...root.querySelectorAll('[data-atlas-select]')];
    const pins = [...root.querySelectorAll('[data-atlas-pin]')];
    const directory = [...root.querySelectorAll('[data-atlas-directory-item]')];
    const previews = new Map([...root.querySelectorAll('[data-atlas-preview]')]
      .map(article => [article.dataset.atlasPreview, article]));
    const zoomControls = [...root.querySelectorAll('[data-atlas-zoom]')];
    const walkHint = root.querySelector('[data-atlas-walk-hint]');
    const status = root.querySelector('[data-atlas-status]');
    const count = root.querySelector('[data-atlas-count]');
    const walkEnd = root.querySelector('[data-walk-end]');
    const walkStart = root.querySelector('[data-walk-start]');
    const lines = [...root.querySelectorAll('[data-walk-outline], [data-walk-line]')];
    const panHint = root.querySelector('[data-atlas-pan-hint]');
    const levels = [1, 1.4, 1.85, 2.45];
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const initialPlace = root.dataset.atlasInitial ?? previews.keys().next().value;
    let active = initialPlace;
    let group = 'all';
    let walking = false;
    let zoom = 0;
    let x = 0;
    let y = 0;
    let drag;

    function renderView(nextX, nextY) {
      const scale = levels[zoom];
      x = Math.max(viewport.clientWidth * (1 - scale), Math.min(0, nextX));
      y = Math.max(viewport.clientHeight * (1 - scale), Math.min(0, nextY));
      world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
      world.style.setProperty('--pin-scale', String(1 / scale));
      viewport.classList.toggle('atlas-zoomed', zoom > 0);
      panHint.hidden = zoom > 0;
      for (const control of zoomControls) {
        const type = control.dataset.atlasZoom;
        control.disabled = type === 'in' ? zoom === levels.length - 1 : zoom === 0;
      }
    }

    function centerActive() {
      const [pinX, pinY] = geometry.pins[active];
      renderView(
        viewport.clientWidth * (.5 - levels[zoom] * pinX / geometry.width),
        viewport.clientHeight * (.5 - levels[zoom] * pinY / geometry.height),
      );
    }

    function changeZoom(type) {
      zoom = type === 'fit' ? 0 : Math.max(0, Math.min(levels.length - 1, zoom + (type === 'in' ? 1 : -1)));
      centerActive();
    }

    function drawWalk() {
      const points = walking ? geometry.walks[active] : null;
      const coords = points ? points.map(point => point.join(',')).join(' ') : '';
      for (const line of lines) line.setAttribute('points', coords);
      if (points) {
        const [[sx, sy], [ex, ey]] = [points[0], points.at(-1)];
        walkStart.setAttribute('cx', sx);
        walkStart.setAttribute('cy', sy);
        walkEnd.setAttribute('cx', ex);
        walkEnd.setAttribute('cy', ey);
      }
      figure.classList.toggle('atlas-walking', Boolean(points));
      walkHint.hidden = !points;
      for (const control of root.querySelectorAll('[data-atlas-walk]')) {
        control.setAttribute('aria-pressed', String(Boolean(points) && control.closest('[data-atlas-preview]').dataset.atlasPreview === active));
      }
    }

    function render() {
      for (const filter of filters) filter.setAttribute('aria-pressed', String(filter.dataset.atlasFilter === group));
      let shown = 0;
      for (const item of [...pins, ...directory]) {
        item.hidden = group !== 'all' && item.dataset.atlasGroup !== group;
        if (item.hasAttribute('data-atlas-directory-item') && !item.hidden) shown++;
      }
      for (const [slug, article] of previews) {
        article.hidden = slug !== active;
        if (article.hidden) article.querySelector('[data-campus-sample]')?.pause();
      }
      for (const link of links) {
        if (link.dataset.atlasSelect === active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
      count.textContent = `${count.dataset.countLabel} · ${shown}`;
      status.textContent = `${root.dataset.atlasSpotLabel} · ${previews.get(active).querySelector('h2').textContent}`;
      drawWalk();
    }

    function updateURL() {
      const url = new URL(location.href);
      url.searchParams.set('place', active);
      if (walking) url.searchParams.set('walk', '1');
      else url.searchParams.delete('walk');
      if (group !== 'all') url.searchParams.set('group', group);
      else url.searchParams.delete('group');
      replaceURL(url);
    }

    function readURL() {
      const params = new URLSearchParams(location.search);
      const selected = params.get('place');
      active = previews.has(selected) ? selected : initialPlace;
      const requestedGroup = params.get('group');
      const activeGroup = pins.find(pin => pin.dataset.atlasSelect === active).dataset.atlasGroup;
      group = activeGroup === requestedGroup ? requestedGroup : 'all';
      walking = params.get('walk') === '1' && Boolean(geometry.walks[active]);
      render();
      centerActive();
    }

    for (const filter of filters) filter.addEventListener('click', () => {
      group = filter.dataset.atlasFilter;
      const visible = pins.filter(pin => group === 'all' || pin.dataset.atlasGroup === group);
      if (!visible.some(pin => pin.dataset.atlasSelect === active)) {
        active = visible[0].dataset.atlasSelect;
        walking = false;
      }
      render();
      centerActive();
      updateURL();
    });

    for (const link of links) link.addEventListener('click', event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      const pin = pins.find(item => item.dataset.atlasSelect === link.dataset.atlasSelect);
      active = pin.dataset.atlasSelect;
      if (group !== 'all' && group !== pin.dataset.atlasGroup) group = 'all';
      walking = false;
      render();
      if (link !== pin) {
        centerActive();
        const card = previews.get(active);
        card.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
        card.querySelector('h2').focus({ preventScroll: true });
      } else if (matchMedia('(max-width: 700px)').matches) {
        previews.get(active).scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
      }
      updateURL();
    });

    for (const button of root.querySelectorAll('[data-atlas-walk]')) button.addEventListener('click', () => {
      walking = !walking;
      if (walking) changeZoom('fit');
      drawWalk();
      updateURL();
      if (walking && matchMedia('(max-width: 930px)').matches) {
        viewport.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
      }
    });

    for (const button of zoomControls) button.addEventListener('click', () => {
      changeZoom(button.dataset.atlasZoom);
      if (button.disabled) viewport.focus({ preventScroll: true });
    });
    viewport.addEventListener('keydown', event => {
      if (event.target !== viewport) return;
      const offsets = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
      if (zoom && offsets[event.key]) {
        event.preventDefault();
        const [dx, dy] = offsets[event.key];
        renderView(x + dx, y + dy);
      } else if (['+', '=', '-', '0'].includes(event.key)) {
        event.preventDefault();
        changeZoom(event.key === '0' ? 'fit' : event.key === '-' ? 'out' : 'in');
      }
    });
    viewport.addEventListener('pointerdown', event => {
      if (!zoom || event.button !== 0 || !event.isPrimary || event.target.closest('a')) return;
      drag = { id: event.pointerId, startX: event.clientX - x, startY: event.clientY - y };
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('atlas-dragging');
    });
    viewport.addEventListener('pointermove', event => {
      if (drag?.id === event.pointerId) renderView(event.clientX - drag.startX, event.clientY - drag.startY);
    });
    viewport.addEventListener('lostpointercapture', () => {
      drag = undefined;
      viewport.classList.remove('atlas-dragging');
    });

    root.classList.add('atlas-ready');
    readURL();
    window.addEventListener('popstate', readURL);
    new ResizeObserver(() => renderView(x, y)).observe(viewport);
  }

  function enhanceMenu(root) {
    const tabs = [...root.querySelectorAll('[data-menu-select]')];
    const panels = [...root.querySelectorAll('[data-menu-panel]')];
    const seasons = [...root.querySelectorAll('[data-menu-season]')];
    const seasonLinks = [...root.querySelectorAll('[data-season-select]')];
    const categoryLinks = [...root.querySelectorAll('[data-menu-jump]')];
    const diet = root.querySelector('#cedar-diet');
    const count = root.querySelector('[data-menu-count]');
    const empty = root.querySelector('[data-menu-empty]');
    const items = [...root.querySelectorAll('[data-diet]')];
    const categories = [...root.querySelectorAll('[data-menu-category]')];
    const month = new Date().getMonth();
    const currentSeason = month < 2 || month === 11 ? 'winter' : month < 5 ? 'spring' : month < 8 ? 'summer' : 'autumn';
    let mode = 'regular';
    let season = currentSeason;

    function render() {
      for (const panel of panels) panel.hidden = panel.dataset.menuPanel !== mode;
      for (const section of seasons) section.hidden = section.dataset.menuSeason !== season;
      for (const tab of tabs) {
        if (tab.dataset.menuSelect === mode) tab.setAttribute('aria-current', 'true');
        else tab.removeAttribute('aria-current');
      }
      for (const link of seasonLinks) {
        if (link.dataset.seasonSelect === season) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
      let total = 0;
      for (const item of items) {
        const matches = diet.value === 'all' || item.dataset.diet === diet.value ||
          (diet.value === 'veg' && item.dataset.diet === 'plant');
        item.hidden = !matches;
        if (matches && !item.closest('[data-menu-panel][hidden], [data-menu-season][hidden]')) total++;
      }
      for (const category of categories) {
        const categoryLink = categoryLinks.find(link => link.hash === '#' + category.id);
        category.hidden = !category.querySelector('[data-diet]:not([hidden])');
        categoryLink.hidden = category.hidden;
      }
      count.textContent = `${count.dataset.resultLabel} · ${total}`;
      empty.hidden = total > 0;
    }

    function readURL() {
      const hash = location.hash;
      const selected = seasons.find(section => '#' + section.id === hash);
      mode = selected || hash === '#seasonal' ? 'seasonal' : 'regular';
      season = selected?.dataset.menuSeason || currentSeason;
      const savedDiet = new URLSearchParams(location.search).get('diet');
      diet.value = ['veg', 'plant'].includes(savedDiet) ? savedDiet : 'all';
      render();
    }

    for (const link of [...tabs, ...seasonLinks]) link.addEventListener('click', event => {
      if (!plainClick(event)) return;
      event.preventDefault();
      const url = new URL(location.href);
      url.hash = link.dataset.menuSelect === 'seasonal' ? 'season-' + season : link.hash;
      if (url.href !== location.href) history.pushState(null, '', url);
      readURL();
    });
    diet.addEventListener('change', () => {
      const url = new URL(location.href);
      if (diet.value === 'all') url.searchParams.delete('diet');
      else url.searchParams.set('diet', diet.value);
      replaceURL(url);
      render();
    });
    root.classList.add('cedar-menu-ready');
    readURL();
    window.addEventListener('hashchange', readURL);
    window.addEventListener('popstate', readURL);
  }
})();
