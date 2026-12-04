(() => {
  const root = document.querySelector('[data-forum-section]');
  if (!root) return;

  const data = JSON.parse(document.querySelector('#forum-data').textContent);
  const section = root.dataset.forumSection;
  const en = data.lang === 'en';
  const L = (ru, eng) => en ? eng : ru;
  const key = 'northlake-forum-v1';
  const categories = new Map(data.categories.map(category => [category.id, category.label]));
  const validId = id => typeof id === 'string' && /^[a-z0-9-]+$/i.test(id);
  const clean = (value, limit) => String(value ?? '').trim().slice(0, limit);
  const normalize = value => String(value).trim().toLocaleLowerCase().replaceAll('ё', 'е');
  const element = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  const ownPosts = Array.isArray(saved.posts) ? saved.posts : [];
  const memory = {
    posts: ownPosts.filter(post => post && validId(post.id) && categories.has(post.category)
      && typeof post.title === 'string' && typeof post.body === 'string').map(post => ({
      ...post, own: true, title: clean(post.title, 120), body: clean(post.body, 3000), author: clean(post.author, 40),
    })),
    replies: Object.assign(Object.create(null), saved.replies),
    liked: Array.isArray(saved.liked) ? saved.liked.filter(validId) : [],
    removed: Array.isArray(saved.removed) ? saved.removed.filter(validId) : [],
  };
  const blankAuthor = L('Студент', 'Student');
  const persist = () => {
    try { localStorage.setItem(key, JSON.stringify(memory)); return true; } catch { return false; }
  };
  const allTopics = () => [...memory.posts, ...data.topics].filter(topic => !memory.removed.includes(topic.id));
  const sectionFor = topic => topic.category === 'rumours' ? 'rumours' : 'discussions';
  const votes = topic => (topic.votes || 0) + Number(memory.liked.includes(topic.id));
  function replies(topic) {
    const own = memory.replies[topic.id];
    return [...(topic.replies || []), ...(Array.isArray(own) ? own.filter(reply => reply && typeof reply.body === 'string') : [])];
  }

  function topicURL(topic) {
    const url = new URL(data.routes[sectionFor(topic)], location.href);
    const currentURL = new URL(location.href);
    url.search = currentURL.search;
    url.searchParams.set('thread', topic.id);
    url.searchParams.set('theme', document.documentElement.dataset.theme);
    url.hash = '';
    return url;
  }

  const params = new URLSearchParams(location.search);
  const legacyThread = allTopics().find(topic => topic.id === params.get('thread') || '#thread-' + topic.id === location.hash);
  if (legacyThread && section !== sectionFor(legacyThread)) {
    location.replace(topicURL(legacyThread));
    return;
  }
  if (section === 'home' && categories.has(params.get('category')) && params.get('category') !== 'all') {
    const category = params.get('category');
    const url = new URL(data.routes[category === 'rumours' ? 'rumours' : 'discussions'], location.href);
    url.search = location.search;
    location.replace(url);
    return;
  }
  if (section !== 'discussions' && section !== 'rumours') return;

  const isRumour = section === 'rumours';
  const feedView = root.querySelector('.forum-feed-view');
  const feed = root.querySelector('#forum-feed');
  const search = root.querySelector('#forum-search');
  const sort = root.querySelector('#forum-sort');
  const status = root.querySelector('#forum-status');
  const undo = root.querySelector('#forum-undo');
  const view = root.querySelector('#forum-thread');
  const content = root.querySelector('#thread-content');
  const compose = root.querySelector('#compose-dialog');
  const composeButton = root.querySelector('[data-compose]');
  const form = root.querySelector('#compose-form');
  const replyForm = root.querySelector('#reply-form');
  const filters = [...root.querySelectorAll('[data-forum-category]')];
  let category = 'all';
  let current = null;
  let undoId = null;

  function updateURL(push = false) {
    const url = new URL(location.href);
    url.hash = '';
    for (const [name, value] of [['category', category === 'all' ? '' : category], ['search', search.value], ['thread', current]]) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    try { history[push ? 'pushState' : 'replaceState'](null, '', url); } catch {}
  }

  function topicLink(topic) {
    const link = element('a', topic.title);
    link.href = topicURL(topic).href;
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
      event.preventDefault();
      showThread(topic, true);
    });
    return link;
  }

  function renderUndo() {
    undo.replaceChildren();
    if (!undoId) return;
    const row = element('div', undefined, 'forum-undo');
    const button = element('button', L('Восстановить', 'Restore'), 'forum-link');
    button.type = 'button';
    button.addEventListener('click', () => {
      memory.removed = memory.removed.filter(id => id !== undoId);
      undoId = null;
      persist();
      renderFeed();
      feed.querySelector('a')?.focus();
    });
    row.append(element('span', L('Тема убрана из ленты', 'Topic removed from the feed')), button);
    undo.append(row);
  }

  function renderFeed() {
    const query = normalize(search.value);
    const matches = allTopics().filter(topic => sectionFor(topic) === section
      && (category === 'all' || topic.category === category)
      && normalize([topic.title, topic.body, topic.author, topic.keywords || ''].join(' ')).includes(query));
    matches.sort(sort.value === 'new'
      ? (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
      : (a, b) => votes(b) + replies(b).length * 2 - votes(a) - replies(a).length * 2);

    status.textContent = en ? 'Topics found: ' + matches.length : 'Найдено тем: ' + matches.length;
    renderUndo();
    feed.replaceChildren();
    if (!matches.length) {
      feed.append(element('p', L('По этому запросу тем нет', 'No topics match your search'), 'forum-empty'));
      return;
    }
    for (const topic of matches) {
      const row = element('article', undefined, isRumour ? 'rumour-note' : 'discussion-row');
      const info = element('div', undefined, 'topic-info');
      const heading = element('h2');
      heading.append(topicLink(topic));
      const meta = isRumour ? L('Не подтверждено', 'Unconfirmed') : categories.get(topic.category);
      const author = clean(topic.author, 40) || blankAuthor;
      info.append(element('p', meta + ' · ' + author, 'topic-meta'), heading);
      if (isRumour) info.append(element('p', topic.body, 'rumour-excerpt'));
      row.append(info);
      const metrics = element('div', undefined, 'topic-metrics');
      const repliesLabel = L('Ответы', 'Replies');
      const supportLabel = L('Поддержка', 'Support');
      for (const [name, count] of [[repliesLabel, replies(topic).length], [supportLabel, votes(topic)]]) {
        const cell = element('span', undefined, 'topic-metric');
        cell.append(element('b', String(count)), element('span', name));
        metrics.append(cell);
      }
      row.append(metrics);
      feed.append(row);
    }
  }

  function showFeed(push = false, focus = false) {
    current = null;
    feedView.hidden = false;
    view.hidden = true;
    renderFeed();
    updateURL(push);
    if (focus) {
      const heading = feedView.querySelector('h1');
      heading.tabIndex = -1;
      heading.focus();
    }
  }

  function makeReaction(topic) {
    const button = element('button', undefined, 'forum-reaction');
    button.type = 'button';
    function update() {
      button.textContent = L('Поддержать', 'Support') + ' · ' + votes(topic);
      button.setAttribute('aria-pressed', String(memory.liked.includes(topic.id)));
    }
    button.addEventListener('click', () => {
      if (memory.liked.includes(topic.id)) memory.liked = memory.liked.filter(id => id !== topic.id);
      else memory.liked.push(topic.id);
      persist();
      update();
    });
    update();
    return button;
  }

  function renderReplies(topic, container) {
    const items = replies(topic);
    container.replaceChildren();
    for (const reply of items) {
      const card = element('article', undefined, 'forum-reply');
      card.append(element('h3', clean(reply.author, 40) || blankAuthor), element('p', clean(reply.body, 2000)));
      container.append(card);
    }
    if (!items.length) container.append(element('p', L('Ответов пока нет', 'No replies yet'), 'forum-empty'));
  }

  function showThread(topic, push = false, focus = true) {
    current = topic.id;
    feedView.hidden = true;
    view.hidden = false;
    content.replaceChildren();
    root.querySelector('#reply-status').textContent = '';
    const original = element('article', undefined, 'forum-original-post');
    const categoryLabel = isRumour ? L('Слух · не подтверждено', 'Rumour · unconfirmed') : categories.get(topic.category);
    const heading = element('h1', topic.title);
    heading.tabIndex = -1;
    const byline = element('p', clean(topic.author, 40) || blankAuthor, 'thread-byline');
    const actions = element('div', undefined, 'forum-card-actions');
    actions.append(makeReaction(topic));
    if (topic.own) {
      const remove = element('button', L('Убрать мою тему', 'Remove my topic'), 'forum-reaction');
      remove.type = 'button';
      remove.addEventListener('click', () => {
        memory.removed.push(topic.id);
        undoId = topic.id;
        persist();
        showFeed(true, true);
      });
      actions.append(remove);
    }
    original.append(element('p', categoryLabel, 'topic-meta'), heading, byline,
      element('p', topic.body, 'thread-body'), actions);
    const list = element('div', undefined, 'thread-replies');
    list.id = 'thread-replies';
    renderReplies(topic, list);
    content.append(original, element('h2', L('Ответы', 'Replies'), 'thread-replies-title'), list);
    updateURL(push);
    if (focus) heading.focus();
  }

  function readURL() {
    const params = new URLSearchParams(location.search);
    const requestedCategory = params.get('category');
    category = !isRumour && categories.has(requestedCategory) && requestedCategory !== 'rumours'
      ? requestedCategory : 'all';
    filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.forumCategory === category)));
    search.value = params.get('search') || '';
    const thread = allTopics().find(topic => topic.id === params.get('thread') && sectionFor(topic) === section);
    if (thread) showThread(thread, false, false);
    else showFeed();
  }

  filters.forEach(button => button.addEventListener('click', () => {
    category = button.dataset.forumCategory;
    filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    renderFeed();
    updateURL();
  }));
  search.addEventListener('input', () => { renderFeed(); updateURL(); });
  sort.addEventListener('change', renderFeed);
  root.querySelector('[data-back-to-feed]').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
    event.preventDefault();
    showFeed(true, true);
  });
  composeButton.addEventListener('click', () => compose.showModal());
  root.querySelector('[data-close-compose]').addEventListener('click', () => compose.close());
  compose.addEventListener('click', event => {
    if (event.target !== compose) return;
    const { left, right, top, bottom } = compose.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) compose.close();
  });

  function validateFields(form, fields) {
    for (const [field, minimum] of fields) {
      const control = form.elements.namedItem(field);
      if (control.value.trim().length < minimum) {
        control.setCustomValidity(L('Добавь текст, чтобы продолжить', 'Enter some text to continue'));
        control.reportValidity();
        return false;
      }
    }
    return form.reportValidity();
  }
  for (const editor of [form, replyForm]) {
    editor.addEventListener('input', event => event.target.setCustomValidity?.(''));
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!validateFields(form, [['author', 1], ['title', 4], ['body', 8]])) return;
    const fields = new FormData(form);
    const topic = {
      id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      category: isRumour ? 'rumours' : fields.get('category'),
      title: clean(fields.get('title'), 120),
      body: clean(fields.get('body'), 3000),
      author: clean(fields.get('author'), 40),
      createdAt: Date.now(), own: true, votes: 0, replies: [],
    };
    memory.posts.unshift(topic);
    const ok = persist();
    form.reset();
    compose.close();
    showThread(topic, true);
    if (!ok) content.querySelector('.thread-byline').append(' · ', L('Сохранено на время сеанса', 'Saved for this session'));
  });

  replyForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!current || !validateFields(replyForm, [['author', 1], ['body', 2]])) return;
    const fields = new FormData(replyForm);
    if (!Array.isArray(memory.replies[current])) memory.replies[current] = [];
    memory.replies[current].push({
      author: clean(fields.get('author'), 40),
      body: clean(fields.get('body'), 2000),
      createdAt: Date.now(),
    });
    const ok = persist();
    replyForm.querySelector('textarea').value = '';
    renderReplies(allTopics().find(topic => topic.id === current), root.querySelector('#thread-replies'));
    root.querySelector('#reply-status').textContent = ok
      ? L('Ответ сохранён в этом браузере', 'Reply saved in this browser')
      : L('Ответ показан на время сеанса', 'Reply displayed for this session');
  });

  window.addEventListener('popstate', readURL);
  readURL();
})();
