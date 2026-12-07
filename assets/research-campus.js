const atlas = document.querySelector('[data-research-atlas]');
if (atlas) {
  const choices = [...atlas.querySelectorAll('[data-research-choice]')];
  const previews = [...atlas.querySelectorAll('[data-research-preview]')];
  const previewArea = atlas.querySelector('.research-previews');
  const alternate = document.querySelector('[data-language-switch]');
  function select(slug, preserve) {
    if (!previews.some(preview => preview.dataset.researchPreview === slug)) return;
    for (const preview of previews) preview.hidden = preview.dataset.researchPreview !== slug;
    for (const choice of choices) {
      if (choice.dataset.researchChoice === slug) choice.setAttribute('aria-current', 'location');
      else choice.removeAttribute('aria-current');
    }
    if (alternate) {
      const localized = new URL(alternate.href);
      localized.searchParams.set('place', slug);
      if (location.hash === '#research-map' || preserve) localized.hash = 'research-map';
      alternate.href = localized.href;
    }
    if (preserve) {
      const url = new URL(location.href);
      url.searchParams.set('place', slug);
      try { history.replaceState(history.state, '', url); } catch { /* Local file previews can only change the fragment. */ }
    }
  }
  const initial = new URLSearchParams(location.search).get('place');
  select(previews.some(preview => preview.dataset.researchPreview === initial) ? initial : previews[0].dataset.researchPreview, false);
  atlas.addEventListener('click', event => {
    const link = event.target.closest('[data-research-choice]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    select(link.dataset.researchChoice, true);
    if (matchMedia('(max-width: 660px)').matches) {
      previewArea.scrollIntoView({block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    }
  });
}
