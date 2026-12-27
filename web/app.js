const labels = {
  Company: 'Entreprises',
  EducationalInstitution: 'Établissements scolaires',
  Artist: 'Artistes',
  Athlete: 'Sportifs',
  OfficeHolder: 'Personnalités politiques',
  MeanOfTransportation: 'Transports',
  Building: 'Bâtiments',
  NaturalPlace: 'Lieux naturels',
  Village: 'Villages',
  Animal: 'Animaux',
  Plant: 'Plantes',
  Album: 'Albums',
  Film: 'Films',
  WrittenWork: 'Œuvres écrites',
};
const names = { hybrid: 'Hybride', bm25: 'BM25', dense: 'Sémantique' };
const $ = (selector) => document.querySelector(selector);
const element = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const store = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
const state = {
  category: '',
  sequence: 0,
  history: load('atlas-history', []),
  saved: load('atlas-pinned', []),
  suggestions: [],
  selected: -1,
  request: 0,
};
if (!Array.isArray(state.history)) state.history = [];
if (!Array.isArray(state.saved)) state.saved = [];

async function data(url) {
  const response = await fetch(url);
  const payload = await response.json();
  if (!response.ok) throw Error(payload.error || 'Erreur du serveur');
  return payload;
}
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('atlas-scene-theme', theme);
  } catch {}
  const dark = theme === 'dark';
  $('#theme-toggle').setAttribute(
    'aria-label',
    dark ? 'Activer le thème clair' : 'Activer le thème sombre',
  );
}
setTheme(document.documentElement.dataset.theme || 'dark');
$('#theme-toggle').onclick = () =>
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

function navigate(page, home = false) {
  document.body.classList.toggle(
    'landing',
    page === 'search' && (home || !document.body.classList.contains('started')),
  );
  window.scrollTo(0, 0);
  for (const name of ['search', 'eval', 'saved']) {
    $('#' + name + '-page').classList.toggle('hidden', name !== page);
    $('#nav-' + name).classList.toggle('active', name === page);
  }
  if (page === 'eval') evaluation();
  if (page === 'saved') renderSaved();
  closeSuggestions();
}
$('#nav-search').onclick = () => {
  navigate('search');
  $('#query').focus();
};
$('#nav-eval').onclick = () => navigate('eval');
$('#nav-saved').onclick = () => navigate('saved');
$('.brand').onclick = (event) => {
  event.preventDefault();
  navigate('search', true);
};

// Search filters and recent queries
function facet(name, count) {
  const button = element('button', 'facet' + (state.category === name ? ' active' : ''));
  button.append(
    element('span', '', name ? labels[name] || name : 'Toutes les catégories'),
    element('span', '', String(count)),
  );
  button.onclick = () => {
    state.category = name;
    document.querySelectorAll('.facet').forEach((node) => node.classList.remove('active'));
    button.classList.add('active');
    search();
  };
  return button;
}
function highlight(node, text, query) {
  const words = new Set(
    (query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(
      (x) =>
        x.length > 2 &&
        ![
          'the',
          'and',
          'for',
          'with',
          'from',
          'that',
          'who',
          'was',
          'are',
          'her',
          'his',
          'its',
          'into',
        ].includes(x),
    ),
  );
  for (const part of text.split(/([\p{L}\p{N}]+)/gu))
    node.append(
      words.has(part.toLocaleLowerCase())
        ? element('mark', '', part)
        : document.createTextNode(part),
    );
}
function renderHistory() {
  const target = $('#history');
  target.replaceChildren();
  for (const q of state.history) {
    const button = element('button', '', q);
    button.title = q;
    button.onclick = () => {
      $('#query').value = q;
      search();
    };
    target.append(button);
  }
  if (!state.history.length)
    target.append(element('small', 'status', 'Aucune recherche enregistrée'));
}
$('#clear-history').onclick = () => {
  state.history = [];
  store('atlas-history', state.history);
  renderHistory();
};
function recordHistory(query) {
  state.history = [query, ...state.history.filter((value) => value !== query)].slice(0, 6);
  store('atlas-history', state.history);
  renderHistory();
}

// Compare up to three saved results, keeping their original scores.
function updateSaved() {
  store('atlas-pinned', state.saved);
  $('#saved-count').textContent = state.saved.length;
  document.querySelectorAll('[data-pin]').forEach((button) => {
    const selected = state.saved.some((row) => String(row.entity_id) === button.dataset.pin);
    button.classList.toggle('active', selected);
    button.textContent = selected ? '✓ Épinglé' : '+ Épingler';
    button.setAttribute('aria-pressed', String(selected));
  });
}
function toggleSaved(entry, method, query) {
  const index = state.saved.findIndex((row) => row.entity_id === entry.entity_id);
  if (index >= 0) state.saved.splice(index, 1);
  else if (state.saved.length < 3) state.saved.push({ ...entry, method, query });
  else {
    $('#status').textContent = 'Le comparateur contient déjà trois notices.';
    return;
  }
  updateSaved();
  if (!$('#saved-page').classList.contains('hidden')) renderSaved();
}
function renderSaved() {
  const list = $('#saved-list');
  list.replaceChildren();
  if (!state.saved.length) {
    list.append(
      element(
        'div',
        'empty',
        'Aucune notice épinglée. Ouvrez Recherche et sélectionnez Épingler sur un résultat.',
      ),
    );
    return;
  }
  for (const entry of state.saved) {
    const card = element('article', 'compare-card');
    card.append(
      element('div', 'category', labels[entry.category_name] || entry.category_name),
      element('h2', '', entry.title),
      element(
        'div',
        'compare-meta',
        `${names[entry.method]} · Score ${entry.score.toFixed(4)} · ID ${entry.entity_id}`,
      ),
      element('p', '', `Requête : ${entry.query}`),
    );
    const excerpt = element('p', 'excerpt');
    highlight(excerpt, entry.evidence || entry.description, entry.query);
    card.append(excerpt, element('p', '', entry.description));
    const remove = element('button', 'pin', 'Retirer');
    remove.onclick = () => toggleSaved(entry, entry.method, entry.query);
    card.append(remove);
    list.append(card);
  }
}

function renderEntry(entry, index, query, method) {
  const row = element('article', 'result');
  row.append(element('div', 'rank', String(index + 1).padStart(2, '0')));
  const info = element('div', 'record');
  info.append(
    element('span', 'category', labels[entry.category_name] || entry.category_name),
    element('h3', '', entry.title),
  );
  const quote = element('p', 'excerpt');
  highlight(quote, entry.evidence || entry.description, query);
  info.append(quote);
  const details = element('details', 'details');
  details.append(
    element('summary', '', 'Notice intégrale · ' + entry.entity_id),
    element('p', '', entry.description),
  );
  info.append(details);
  row.append(info);
  const score = element('div', 'score');
  score.append(
    element('strong', '', entry.score.toFixed(method === 'hybrid' ? 4 : 2)),
    element(
      'small',
      '',
      'Score ' + (method === 'hybrid' ? 'RRF' : method === 'dense' ? 'cosinus' : 'BM25'),
    ),
  );
  score.append(
    element(
      'div',
      'subscore',
      'BM25 ' +
        entry.bm25.toFixed(2) +
        (entry.dense === null ? '' : ' · Cos. ' + entry.dense.toFixed(2)),
    ),
  );
  const pin = element('button', 'pin');
  pin.dataset.pin = String(entry.entity_id);
  pin.onclick = () => toggleSaved(entry, method, query);
  score.append(pin);
  row.append(score);
  return row;
}
function diagnostics(result) {
  const d = result.diagnostics;
  $('#diagnostic-count').textContent = `${d.candidate_count.toLocaleString('fr-FR')} candidats`;
  const info = $('#diagnostic-info');
  info.replaceChildren(
    element('p', '', `Termes dans l’index BM25 : ${d.known_terms.join(', ') || 'aucun'}`),
    element('p', '', `Termes hors index : ${d.unknown_terms.join(', ') || 'aucun'}`),
  );
  if (result.method === 'hybrid')
    info.append(
      element(
        'p',
        '',
        `Fusion actuelle : ${100 - Math.round(result.semantic_weight * 100)} % lexical / ${Math.round(result.semantic_weight * 100)} % sémantique`,
      ),
    );
}
async function search(save = true) {
  const query = $('#query').value.trim();
  if (!query) return;
  if (document.body.classList.contains('landing')) openWorkspace();
  closeSuggestions();
  const attempt = ++state.sequence;
  const method = $('input[name=method]:checked').value;
  $('#status').textContent = 'Recherche en cours…';
  $('#results').classList.add('loading');
  try {
    const p = new URLSearchParams({
      q: query,
      method,
      weight: Number($('#weight').value) / 100,
      limit: $('#limit').value,
    });
    if (state.category) p.set('category', state.category);
    const result = await data('/api/search?' + p);
    if (attempt !== state.sequence) return;
    const results = $('#results');
    results.replaceChildren();
    result.results.forEach((entry, index) =>
      results.append(renderEntry(entry, index, query, method)),
    );
    if (!result.results.length)
      results.append(
        element(
          'div',
          'empty',
          'Aucune notice ne correspond. Essayez d’autres indices ou une autre catégorie.',
        ),
      );
    $('#status').textContent =
      `${result.results.length} notices · ${names[method]} · ${Math.round(result.elapsed_ms)} ms`;
    diagnostics(result);
    updateSaved();
    if (save) recordHistory(query);
  } catch (error) {
    if (attempt === state.sequence) {
      $('#results').replaceChildren(element('div', 'empty', error.message));
      $('#status').textContent = 'Erreur de recherche';
    }
  } finally {
    if (attempt === state.sequence) {
      $('#results').classList.remove('loading');
    }
  }
}
$('#search-form').onsubmit = (event) => {
  event.preventDefault();
  search();
};
document.querySelectorAll('[data-query]').forEach(
  (button) =>
    (button.onclick = () => {
      $('#query').value = button.dataset.query;
      state.category = '';
      document
        .querySelectorAll('.facet')
        .forEach((node, i) => node.classList.toggle('active', i === 0));
      search();
    }),
);
document.querySelectorAll('input[name=method]').forEach(
  (input) =>
    (input.onchange = () => {
      $('#weight-panel').classList.toggle('hidden', input.value !== 'hybrid');
      search(false);
    }),
);
$('#limit').onchange = () => search(false);
$('#weight').oninput = () => ($('#weight-value').textContent = $('#weight').value + ' %');
$('#weight').onchange = () => search(false);

// Ignore late responses when the user has moved on to another query.
function closeSuggestions() {
  state.request++;
  state.suggestions = [];
  state.selected = -1;
  $('#suggestions').replaceChildren();
  $('#suggestions').classList.add('hidden');
  $('#query').setAttribute('aria-expanded', 'false');
  $('#query').removeAttribute('aria-activedescendant');
}
function chooseSuggestion(index) {
  const chosen = state.suggestions[index];
  if (!chosen) return;
  $('#query').value = chosen.title;
  search();
}
function markSuggestion(index) {
  state.selected = index;
  document
    .querySelectorAll('.suggestion')
    .forEach((node, i) => node.setAttribute('aria-selected', String(i === index)));
  if (index >= 0) $('#query').setAttribute('aria-activedescendant', 'suggestion-' + index);
}
let suggestTimer;
$('#query').oninput = () => {
  clearTimeout(suggestTimer);
  closeSuggestions();
  const value = $('#query').value.trim();
  if (value.length < 2) return;
  const request = state.request;
  suggestTimer = setTimeout(async () => {
    try {
      const result = await data('/api/suggest?' + new URLSearchParams({ q: value }));
      if (request !== state.request || !result.suggestions.length) return;
      state.suggestions = result.suggestions;
      const target = $('#suggestions');
      target.replaceChildren();
      state.suggestions.forEach((row, index) => {
        const option = element('div', 'suggestion');
        option.id = 'suggestion-' + index;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        option.append(
          element('span', '', row.title),
          element('small', '', labels[row.category_name] || row.category_name),
        );
        option.onpointerdown = (event) => event.preventDefault();
        option.onclick = () => chooseSuggestion(index);
        target.append(option);
      });
      target.classList.remove('hidden');
      $('#query').setAttribute('aria-expanded', 'true');
    } catch {}
  }, 150);
};
$('#query').onkeydown = (event) => {
  if (event.key === 'Escape') {
    closeSuggestions();
    return;
  }
  if (!state.suggestions.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const count = state.suggestions.length;
    markSuggestion(
      state.selected === -1
        ? delta === 1
          ? 0
          : count - 1
        : (state.selected + delta + count) % count,
    );
  }
  if (event.key === 'Enter' && state.selected >= 0) {
    event.preventDefault();
    chooseSuggestion(state.selected);
  }
};
document.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.input-wrap')) closeSuggestions();
});
document.addEventListener('keydown', (event) => {
  if (
    event.key === '/' &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
  ) {
    event.preventDefault();
    navigate('search');
    $('#query').focus();
  }
});

function table(headers, rows, cls) {
  const t = element('table', cls),
    head = element('thead'),
    h = element('tr'),
    body = element('tbody');
  headers.forEach((x) => h.append(element('th', '', x)));
  head.append(h);
  t.append(head);
  for (const row of rows) {
    const tr = element('tr');
    row.forEach((x) => tr.append(element('td', '', String(x ?? '—'))));
    body.append(tr);
  }
  t.append(body);
  return t;
}
async function evaluation() {
  try {
    const report = await data('/api/evaluation');
    const methods = Object.keys(report.methods);
    $('#eval-intro').textContent =
      `${report.query_count} requêtes de test sur ${report.corpus_size.toLocaleString('fr-FR')} notices authentiques (100 par catégorie). Les métriques portent sur cet échantillon de développement.`;
    const percent = (x) => Math.round(x * 1000) / 10 + ' %';
    $('#metric-area').replaceChildren(
      table(
        ['Méthode', 'Recall@1', 'Recall@5', 'Recall@10', 'MRR', 'Temps moyen'],
        methods.map((m) => {
          const r = report.methods[m];
          return [
            names[m],
            percent(r['Recall@1']),
            percent(r['Recall@5']),
            percent(r['Recall@10']),
            r.MRR.toFixed(3),
            r.mean_ms.toFixed(2) + ' ms',
          ];
        }),
        'metric-table',
      ),
    );
    const cases = report.methods[methods[0]].cases;
    $('#case-area').replaceChildren(
      table(
        ['Description anglaise', 'Cible (ID)', ...methods.map((m) => names[m])],
        cases.map((c, i) => [
          c.query,
          c.expected_id,
          ...methods.map((m) => report.methods[m].cases[i].rank),
        ]),
        'cases-table',
      ),
    );
  } catch (error) {
    $('#metric-area').replaceChildren(element('p', 'empty', error.message));
  }
}

(async () => {
  renderHistory();
  updateSaved();
  try {
    const info = await data('/api/info');
    if (info.app !== 'ATLAS') throw Error('Le service ATLAS est introuvable.');
    $('#corpus-size').textContent = info.total.toLocaleString('fr-FR');
    $('#class-count').textContent = Object.keys(info.categories).length;
    $('#facets').replaceChildren(
      facet('', info.total),
      ...Object.entries(info.categories).map(([key, value]) => facet(key, value)),
    );
    $('#status').textContent = 'Saisissez une description';
    $('#results').append(
      element('div', 'empty', 'Choisissez une méthode puis lancez une recherche.'),
    );
  } catch (error) {
    $('#status').textContent = error.message;
    $('#status-model').textContent = 'Moteur indisponible';
  }
})();

function openWorkspace() {
  document.body.classList.add('started');
  document.body.classList.remove('landing');
  window.scrollTo(0, 0);
}
$('#filters').onclick = () => {
  openWorkspace();
  $('.sidebar input').focus({ preventScroll: true });
};
