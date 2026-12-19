(function () {
  'use strict';

  var MAX_RESULTS = 8;

  function normalizeText(value) {
    return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function isPreparedEntry(entry) {
    return !!(entry && entry.__prepared === true && entry.raw);
  }

  function prepareEntry(entry) {
    if (isPreparedEntry(entry)) return entry;
    var raw = entry || {};
    var heading = normalizeText(raw.heading);
    var pageTitle = normalizeText(raw.pageTitle);
    var eyebrow = normalizeText(raw.eyebrow);
    var body = normalizeText(raw.text || raw.snippet);
    return {
      __prepared: true,
      raw: raw,
      heading: heading,
      pageTitle: pageTitle,
      eyebrow: eyebrow,
      body: body,
      combined: heading + ' ' + pageTitle + ' ' + eyebrow + ' ' + body
    };
  }

  function prepareIndex(entries) {
    if (!Array.isArray(entries)) return [];
    var prepared = new Array(entries.length);
    for (var i = 0; i < entries.length; i++) {
      prepared[i] = prepareEntry(entries[i]);
    }
    return prepared;
  }

  function tokenize(query) {
    var clean = normalizeText(query);
    if (!clean) return [];
    return clean.split(' ').filter(Boolean);
  }

  function makeSnippet(text, maxLength) {
    var value = String(text || '');
    var limit = maxLength || 180;
    if (value.length <= limit) return value;
    var sliced = value.slice(0, limit);
    var boundary = sliced.lastIndexOf(' ');
    var trimmed = boundary > 80 ? sliced.slice(0, boundary) : sliced;
    return trimmed.replace(/[,:;.\-\s]+$/, '') + '...';
  }

  function resolveIndexUrl(doc, loc) {
    var lang = doc && doc.documentElement ? String(doc.documentElement.lang || '').trim().toLowerCase() : '';
    if (lang && lang !== 'en') return '/' + lang + '/docs/search-index.json';
    var pathname = loc && typeof loc.pathname === 'string' ? loc.pathname : '';
    var match = pathname.match(/^\/([a-z]{2})\/docs(?:\/|$)/);
    if (match && match[1] !== 'en') return '/' + match[1] + '/docs/search-index.json';
    return '/docs/search-index.json';
  }

  function scoreEntry(entry, phrase, tokens) {
    var prepared = isPreparedEntry(entry) ? entry : prepareEntry(entry);
    var heading = prepared.heading;
    var pageTitle = prepared.pageTitle;
    var eyebrow = prepared.eyebrow;
    var body = prepared.body;
    var combined = prepared.combined;

    for (var i = 0; i < tokens.length; i++) {
      if (combined.indexOf(tokens[i]) === -1) return 0;
    }

    var score = 0;
    if (heading.indexOf(phrase) !== -1) score += 140;
    if (pageTitle.indexOf(phrase) !== -1) score += 100;
    if (eyebrow.indexOf(phrase) !== -1) score += 70;
    if (body.indexOf(phrase) !== -1) score += 30;

    for (var j = 0; j < tokens.length; j++) {
      var token = tokens[j];
      var headingPos = heading.indexOf(token);
      if (headingPos !== -1) {
        score += 45;
        if (headingPos === 0 || heading.charAt(headingPos - 1) === ' ') score += 15;
      }
      var titlePos = pageTitle.indexOf(token);
      if (titlePos !== -1) {
        score += 30;
        if (titlePos === 0 || pageTitle.charAt(titlePos - 1) === ' ') score += 10;
      }
      if (eyebrow.indexOf(token) !== -1) score += 20;
      if (body.indexOf(token) !== -1) score += 10;
    }
    return score;
  }

  function searchIndex(entries, query) {
    var phrase = normalizeText(query);
    var tokens = tokenize(phrase);
    if (!tokens.length || !Array.isArray(entries)) return [];

    var scored = [];
    for (var i = 0; i < entries.length; i++) {
      var item = entries[i];
      var score = scoreEntry(item, phrase, tokens);
      if (score > 0) scored.push({entry: isPreparedEntry(item) ? item.raw : item, score: score, order: i});
    }
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.order - b.order;
    });

    var results = [];
    var limit = Math.min(scored.length, MAX_RESULTS);
    for (var k = 0; k < limit; k++) results.push(scored[k].entry);
    return results;
  }

  function readMessages(container) {
    var defaults = {
      count: '{count} matching sections',
      one: '1 matching section',
      empty: 'No matching sections',
      loading: 'Loading search index...',
      error: 'Search index unavailable'
    };
    if (!container || typeof container.querySelectorAll !== 'function') return defaults;
    var nodes = container.querySelectorAll('[data-search-msg]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-search-msg');
      var text = String(nodes[i].textContent || '').trim();
      if (key && text) defaults[key] = text;
    }
    return defaults;
  }

  function initSearchWidget(container, doc, win) {
    var input = container.querySelector('.docs-search-input');
    var list = container.querySelector('.docs-search-results');
    var status = container.querySelector('.docs-search-status');
    if (!input || !list || !status) return;
    if (typeof list.setAttribute === 'function') list.setAttribute('tabindex', '-1');

    var messages = readMessages(container);
    var indexUrl = resolveIndexUrl(doc, win && win.location);
    var entries = null;
    var loadPromise = null;
    var activeIndex = -1;
    var renderedItems = [];

    function setStatus(text) {
      status.textContent = text;
    }

    function clearResults(keepStatus) {
      renderedItems = [];
      activeIndex = -1;
      list.innerHTML = '';
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      if (!keepStatus) setStatus('');
    }

    function setActive(nextIndex) {
      if (!renderedItems.length) {
        activeIndex = -1;
        input.removeAttribute('aria-activedescendant');
        return;
      }
      var bounded = nextIndex;
      if (bounded < 0) bounded = renderedItems.length - 1;
      if (bounded >= renderedItems.length) bounded = 0;
      activeIndex = bounded;

      for (var i = 0; i < renderedItems.length; i++) {
        var li = renderedItems[i].li;
        var selected = i === activeIndex;
        li.setAttribute('aria-selected', selected ? 'true' : 'false');
        if (selected) {
          input.setAttribute('aria-activedescendant', li.id);
          if (typeof li.scrollIntoView === 'function') li.scrollIntoView({block: 'nearest'});
        }
      }
    }

    function navigateTo(url) {
      if (!url || !win || !win.location) return;
      if (typeof win.location.assign === 'function') win.location.assign(url);
      else win.location.href = url;
    }

    function bindOptionEvents(li, url) {
      if (typeof li.addEventListener !== 'function') return;
      li.addEventListener('mousedown', function (event) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
      });
      li.addEventListener('click', function () {
        clearResults(true);
        navigateTo(url);
      });
    }

    function renderResults(matches) {
      renderedItems = [];
      activeIndex = -1;
      list.innerHTML = '';
      input.removeAttribute('aria-activedescendant');

      if (!matches.length) {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        setStatus(messages.empty);
        return;
      }

      for (var i = 0; i < matches.length; i++) {
        var item = matches[i];
        var li = doc.createElement('li');
        li.className = 'docs-search-item';
        li.id = 'docs-search-option-' + i;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');

        var link = doc.createElement('span');
        link.className = 'docs-search-link';

        var meta = doc.createElement('span');
        meta.className = 'docs-search-item-meta';
        meta.textContent = item.pageTitle;

        var title = doc.createElement('span');
        title.className = 'docs-search-item-title';
        title.textContent = item.heading;

        var snippet = doc.createElement('span');
        snippet.className = 'docs-search-item-snippet';
        snippet.textContent = item.snippet || makeSnippet(item.text, 180);

        link.appendChild(meta);
        link.appendChild(title);
        link.appendChild(snippet);
        li.appendChild(link);
        bindOptionEvents(li, item.url);
        list.appendChild(li);
        renderedItems.push({li: li, link: link, url: item.url});
      }

      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      setStatus(matches.length === 1 ? messages.one : messages.count.replace('{count}', String(matches.length)));
    }

    function ensureIndex() {
      if (entries !== null) return Promise.resolve(entries);
      if (loadPromise) return loadPromise;
      if (!win || typeof win.fetch !== 'function') return Promise.resolve([]);

      setStatus(messages.loading);
      loadPromise = win.fetch(indexUrl).then(function (response) {
        if (!response || !response.ok) throw new Error('HTTP ' + (response ? response.status : 'error'));
        return response.json();
      }).then(function (data) {
        entries = prepareIndex(Array.isArray(data && data.entries) ? data.entries : []);
        return entries;
      }).catch(function () {
        loadPromise = null;
        setStatus(messages.error);
        return null;
      });
      return loadPromise;
    }

    function runQuery() {
      var query = String(input.value || '').trim();
      if (!query) {
        clearResults(false);
        return;
      }
      ensureIndex().then(function (loaded) {
        if (loaded === null) return;
        if (String(input.value || '').trim() !== query) return;
        renderResults(searchIndex(loaded, query));
      });
    }

    input.addEventListener('focus', function () {
      ensureIndex().then(function (loaded) {
        if (loaded !== null && !String(input.value || '').trim()) {
          setStatus('');
        }
      });
    });

    input.addEventListener('input', runQuery);

    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown') {
        if (!renderedItems.length) return;
        event.preventDefault();
        setActive(activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        if (!renderedItems.length) return;
        event.preventDefault();
        setActive(activeIndex <= 0 ? renderedItems.length - 1 : activeIndex - 1);
      } else if (event.key === 'Enter') {
        if (!renderedItems.length) return;
        event.preventDefault();
        var target = renderedItems[activeIndex >= 0 ? activeIndex : 0];
        if (target) navigateTo(target.url);
      } else if (event.key === 'Tab') {
        if (!list.hidden) {
          clearResults(true);
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (!list.hidden) {
          clearResults(false);
        } else if (input.value) {
          input.value = '';
          clearResults(false);
        }
      }
    });

    if (typeof container.addEventListener === 'function') {
      container.addEventListener('focusout', function (event) {
        var nextTarget = event && event.relatedTarget;
        if (!nextTarget || typeof container.contains !== 'function' || !container.contains(nextTarget)) {
          clearResults(true);
        }
      });
    }

    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('click', function (event) {
        if (typeof container.contains === 'function' && !container.contains(event.target)) {
          clearResults(true);
        }
      });
    }
  }

  function bootstrap(doc, win) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var widgets = doc.querySelectorAll('[data-docs-search]');
    for (var i = 0; i < widgets.length; i++) {
      initSearchWidget(widgets[i], doc, win);
    }
  }

  if (typeof window !== 'undefined') {
    window.__emberstageDocsSearch = {
      resolveIndexUrl: resolveIndexUrl,
      prepareIndex: prepareIndex,
      searchIndex: searchIndex,
      makeSnippet: makeSnippet,
      initSearchWidget: initSearchWidget
    };
  }

  bootstrap(typeof document !== 'undefined' ? document : null, typeof window !== 'undefined' ? window : null);
})();
