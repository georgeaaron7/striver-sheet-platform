const STORE = 'recall-a2z-progress-v1';
const NOTES = 'recall-a2z-notes-v1';
const GEMINI_KEY = 'recall-gemini-api-key-v1';
const SEMANTIC_ROUTES = 'recall-semantic-routes-v1';
const reviewPlan = {blank: 3, start: 5, almost: 7, easy: 10, again: 3, hard: 5, good: 10};
let problems = [], graph = new Map(), state = load(STORE), notes = load(NOTES), semanticRoutes = load(SEMANTIC_ROUTES), mode = 'due', revealed = false, selectedId = null, activeApproach = 0, rapidMode = false, rapidReviewed = 0, recommendation = null;
const $ = (selector) => document.querySelector(selector);

function load(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }
function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
function record(problem) { return state[problem.id] || {}; }
function due(problem) { const next = record(problem).next; return !next || next <= Date.now(); }
function escapeHTML(value = '') { const node = document.createElement('div'); node.textContent = value; return node.innerHTML; }
function plain(value = '') { return escapeHTML(value).replace(/\n/g, '<br>'); }
function interval(rating) { return reviewPlan[rating]; }
function struggleCount(r) { return (r.blankCount || 0) + (r.startCount || 0) + (r.almostCount || 0) + (r.hardCount || (r.lastRating === 'hard' ? 1 : 0)) + (r.againCount || (r.lastRating === 'again' ? 1 : 0)); }
function feedbackLabel(rating) { return ({blank:'Blank', start:'Had a start', almost:'Almost solved', easy:'Felt easy', again:'Again', hard:'Hard', good:'Good'})[rating] || 'Reviewed'; }
function nextText(time) { if (!time) return 'Not scheduled'; const days = Math.ceil((time - Date.now()) / 86400000); return days <= 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`; }
function startOfToday() { const today = new Date(); today.setHours(0, 0, 0, 0); return today.getTime(); }
function allFiltered() { const section = $('#section-filter').value, difficulty = $('#difficulty-filter').value, status = $('#status-filter').value, query = $('#search').value.trim().toLowerCase(); return problems.filter(p => { const r = record(p); const statusMatch = !status || (status === 'new' && !r.reviews) || (status === 'hard' && ['blank', 'start', 'again', 'hard'].includes(r.lastRating)) || (status === 'struggle' && struggleCount(r) > 0) || (status === 'bookmarked' && r.bookmarked) || (status === 'due' && due(p)); return (mode !== 'due' || due(p)) && (mode !== 'learned' || r.reviews) && (!section || p.section === section) && (!difficulty || p.difficulty === difficulty) && statusMatch && (!query || `${p.name} ${p.subcategory} ${p.section} ${(r.tags || []).join(' ')}`.toLowerCase().includes(query)); }); }
function ordered() { const list = allFiltered(); return rapidMode ? list.sort((a, b) => a.section.localeCompare(b.section) || a.name.localeCompare(b.name)) : list.sort((a, b) => (record(a).next || 0) - (record(b).next || 0) || a.name.localeCompare(b.name)); }
function current() { const list = ordered(); return list.find(p => p.id === selectedId) || list[0]; }

function difficultyValue(difficulty) { return ({Easy: 1, Medium: 2, Hard: 3})[difficulty] || 2; }
function sharedTopics(a, b) { return (a.topics || []).filter(tag => (b.topics || []).includes(tag)).length; }
function buildGraph() {
  graph = new Map(problems.map(problem => {
    const neighbors = problems.filter(candidate => candidate.id !== problem.id).map(candidate => ({candidate, score: (candidate.section === problem.section ? 16 : 0) + sharedTopics(problem, candidate) * 5 + (candidate.subcategory === problem.subcategory ? 4 : 0) - Math.abs(difficultyValue(problem.difficulty) - difficultyValue(candidate.difficulty)) * 2})).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name)).slice(0, 30);
    return [problem.id, neighbors];
  }));
}
function createRecommendation(problem, feedback) {
  const delta = {blank: -1, start: 0, almost: 0, easy: 1}[feedback] ?? 0;
  const route = {blank: 'Build the prerequisite first', start: 'Reinforce the same pattern', almost: 'Try a close variation', easy: 'Stretch to a harder variant'}[feedback] || 'Continue the route';
  const targetDifficulty = Math.max(1, Math.min(3, difficultyValue(problem.difficulty) + delta));
  const candidates = (graph.get(problem.id) || []).sort((a, b) => Math.abs(difficultyValue(a.candidate.difficulty) - targetDifficulty) - Math.abs(difficultyValue(b.candidate.difficulty) - targetDifficulty) || b.score - a.score);
  return {source: problem, feedback, route, candidate: candidates[0]?.candidate, fallback: candidates.slice(0, 24).map(item => item.candidate), ai: '', aiStatus: 'graph'};
}
async function requestGeminiReason(item) {
  const apiKey = localStorage.getItem(GEMINI_KEY);
  if (!apiKey || !item?.candidate) return;
  const routeKey = `${item.source.id}:${item.feedback}`;
  const cached = semanticRoutes[routeKey];
  if (cached) {
    const cachedCandidate = item.fallback.find(problem => problem.id === cached.candidateId);
    if (cachedCandidate) { item.candidate = cachedCandidate; item.ai = cached.reason; item.aiStatus = 'gemini'; renderRecommendation(); return; }
  }
  item.ai = 'Gemini is selecting the most meaningful next problem…'; item.aiStatus = 'loading'; renderRecommendation();
  try {
    const candidates = item.fallback.map(problem => ({id: problem.id, name: problem.name, topic: problem.section, difficulty: problem.difficulty, tags: (problem.topics || []).slice(0, 4)}));
    const prompt = `You are selecting the next DSA revision problem. The learner found the current problem ${feedbackLabel(item.feedback).toLowerCase()}. Choose exactly one candidate ID from the provided candidate list. Connections should be semantic: prerequisite, same pattern with an appropriate twist, or a meaningful harder variant. Never choose outside the list. Do not provide a solution. Return JSON only: {"id":"candidate id","reason":"one concise no-spoiler sentence"}.\n\nCurrent problem:\n${JSON.stringify({id:item.source.id,name:item.source.name,topic:item.source.section,difficulty:item.source.difficulty,tags:item.source.topics,statement:(item.source.statement || '').slice(0,700)})}\n\nCandidates:\n${JSON.stringify(candidates)}`;
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent', {method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': apiKey}, body: JSON.stringify({contents: [{parts: [{text: prompt}]}], generationConfig: {temperature: 0.2, maxOutputTokens: 120, responseMimeType: 'application/json'}})});
    if (!response.ok) throw new Error(`Gemini request failed (${response.status})`);
    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim() || '{}';
    const selection = JSON.parse(text.replace(/^```json\s*|\s*```$/g, ''));
    const selected = item.fallback.find(problem => problem.id === String(selection.id));
    if (!selected || typeof selection.reason !== 'string') throw new Error('Gemini returned an invalid route');
    item.candidate = selected; item.ai = selection.reason.slice(0, 280); item.aiStatus = 'gemini';
    semanticRoutes[routeKey] = {candidateId: selected.id, reason: item.ai}; save(SEMANTIC_ROUTES, semanticRoutes);
  } catch (error) {
    item.ai = `Using the graph fallback. ${error.message || 'Gemini is unavailable right now.'}`; item.aiStatus = 'fallback';
  }
  if (recommendation === item) renderRecommendation();
}
function renderRecommendation() {
  const host = $('#next-recommendation');
  if (!recommendation?.candidate) { host.innerHTML = ''; return; }
  const {source, feedback, route, candidate, fallback, ai, aiStatus} = recommendation;
  const status = aiStatus === 'gemini' ? 'Gemini-selected route' : aiStatus === 'loading' ? 'Gemini is thinking' : aiStatus === 'fallback' ? 'Graph fallback' : localStorage.getItem(GEMINI_KEY) ? 'Gemini ready after rating' : 'Graph route · add Gemini key for semantic selection';
  host.innerHTML = `<div class="recommendation-card"><div><p class="eyebrow">KNOWLEDGE GRAPH ROUTE <span class="ai-route-status ${aiStatus}">${escapeHTML(status)}</span></p><h2>${escapeHTML(route)}</h2><p class="recommendation-copy">After <b>${escapeHTML(source.name)}</b> felt <b>${escapeHTML(feedbackLabel(feedback).toLowerCase())}</b>, go to:</p><button class="primary-button graph-next" data-recommendation="${candidate.id}">${escapeHTML(candidate.name)} <span>${escapeHTML(candidate.difficulty)} · ${escapeHTML(candidate.section)}</span></button><p class="ai-reason">${escapeHTML(ai || 'The local graph chose the closest available next step.')}</p></div><div class="alternate-route"><span>Other connected problems</span>${fallback.slice(1, 4).map(problem => `<button data-recommendation="${problem.id}">${escapeHTML(problem.name)}</button>`).join('')}</div></div>`;
  host.querySelectorAll('[data-recommendation]').forEach(button => button.addEventListener('click', () => { selectedId = button.dataset.recommendation; mode = 'all'; revealed = false; document.querySelectorAll('[data-mode]').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === 'all')); render(); $('#review-card').scrollIntoView({behavior: 'smooth', block: 'start'}); }));
}

function setRating(problem, rating) {
  const before = record(problem), days = interval(rating);
  state[problem.id] = {...before, interval: days, next: Date.now() + days * 86400000, reviews: (before.reviews || 0) + 1, [`${rating}Count`]: (before[`${rating}Count`] || 0) + 1, lastRating: rating, lastReviewed: Date.now()};
  save(STORE, state); const list = ordered(), index = list.findIndex(item => item.id === problem.id); selectedId = rapidMode ? list[(index + 1) % list.length]?.id : null; if (rapidMode) rapidReviewed++; revealed = false; recommendation = createRecommendation(problem, rating); render(); requestGeminiReason(recommendation);
}
function toggleBookmark(problem) { const r = record(problem); state[problem.id] = {...r, bookmarked: !r.bookmarked}; save(STORE, state); render(); }
function addTag(problem) { const tag = prompt('Add a personal tag (for example: revisit, interview, two pointers)'); if (!tag?.trim()) return; const r = record(problem), tags = [...new Set([...(r.tags || []), tag.trim().slice(0, 30)])]; state[problem.id] = {...r, tags}; save(STORE, state); renderCard(); }
function removeTag(problem, tag) { const r = record(problem); state[problem.id] = {...r, tags: (r.tags || []).filter(item => item !== tag)}; save(STORE, state); renderCard(); }
function renderDashboard() {
  const reviewed = Object.values(state).filter(r => r.reviews).length, dueCount = problems.filter(due).length, total = Object.values(state).reduce((n, r) => n + (r.reviews || 0), 0), solvedToday = Object.values(state).filter(r => r.lastReviewed >= startOfToday()).length, bookmarks = Object.values(state).filter(r => r.bookmarked).length;
  $('#due-count').textContent = dueCount;
  $('#dashboard').innerHTML = `<div class="stat stat-focus"><div class="stat-label">${rapidMode ? 'Rapid pass' : 'Today’s queue'}</div><div class="stat-value">${rapidMode ? `${rapidReviewed}` : dueCount}</div><div class="stat-note">${rapidMode ? 'reviewed this pass' : 'Ready when you are'}</div></div><div class="stat"><div class="stat-label">Started</div><div class="stat-value">${reviewed}<span> / ${problems.length}</span></div><div class="progress"><i style="width:${problems.length ? reviewed / problems.length * 100 : 0}%"></i></div></div><div class="stat"><div class="stat-label">Solved today</div><div class="stat-value">${solvedToday}</div><div class="stat-note">${total} review${total === 1 ? '' : 's'} overall</div></div><div class="stat"><div class="stat-label">Saved for later</div><div class="stat-value">${bookmarks}</div><div class="stat-note">Bookmarks</div></div>`;
}
function renderInsights() {
  const topics = [...new Set(problems.map(p => p.section))].sort().map(section => {
    const items = problems.filter(p => p.section === section), records = items.map(record);
    const solved = records.filter(r => r.reviews).length;
    const needsWork = records.filter(r => struggleCount(r) > 0).length;
    const intensity = solved ? Math.min(3, Math.ceil((needsWork / solved) * 3)) : 0;
    return {section, total: items.length, solved, needsWork, intensity};
  });
  const totalSolved = topics.reduce((sum, t) => sum + t.solved, 0), totalNeedsWork = topics.reduce((sum, t) => sum + t.needsWork, 0);
  $('#insights').innerHTML = `<div class="insights-heading"><div><p class="eyebrow">REVISION INSIGHTS</p><h2>Where to focus next</h2><p>Each tile shows problems started and problems where you were blank, only had a start, or almost solved. Darker tiles need more attention.</p></div><div class="insights-totals"><b>${totalSolved}</b><span>started</span><b>${totalNeedsWork}</b><span>need work</span></div></div><div class="heatmap">${topics.map(t => `<button class="heat-tile heat-${t.intensity}" data-focus-section="${escapeHTML(t.section)}" data-has-struggle="${t.needsWork > 0}"><b>${escapeHTML(t.section)}</b><strong>${t.solved}<span> / ${t.total}</span></strong><small>${t.needsWork ? `${t.needsWork} needs work` : t.solved ? 'on track' : 'not started'}</small></button>`).join('')}</div><div class="heat-legend"><span>Low focus</span><i class="heat-0"></i><i class="heat-1"></i><i class="heat-2"></i><i class="heat-3"></i><span>High focus</span></div>`;
  $('#insights').querySelectorAll('[data-focus-section]').forEach(button => button.addEventListener('click', () => { rapidMode = false; mode = 'all'; $('#section-filter').value = button.dataset.focusSection; $('#status-filter').value = button.dataset.hasStruggle === 'true' ? 'struggle' : ''; selectedId = null; revealed = false; document.querySelectorAll('[data-mode]').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === 'all')); document.querySelector('.controls').scrollIntoView({behavior: 'smooth', block: 'start'}); render(); }));
}
function reviewStatus(problem) { const r = record(problem); if (!r.reviews) return '<em class="status new">New</em>'; const when = new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric'}).format(new Date(r.lastReviewed || Date.now())); return `<em class="status ${r.lastRating || ''}">${feedbackLabel(r.lastRating)} · ${when}</em>`; }
function renderQueue() {
  const list = ordered(), p = current();
  $('#queue-panel').innerHTML = `<div class="queue-heading"><div><span class="queue-kicker">${rapidMode ? 'RAPID PASS' : 'PROBLEM LIBRARY'}</span><strong>${rapidMode ? `${rapidReviewed} / ${list.length} this pass` : `${list.length} matching problem${list.length === 1 ? '' : 's'}`}</strong><small>${rapidMode ? 'Rate it, then move on' : 'Choose any problem to study'}</small></div><button id="shuffle" class="icon-button" title="Choose a random problem">↻</button></div><div class="queue-list">${list.map((item, i) => `<button class="queue-item ${p?.id === item.id ? 'selected' : ''}" data-id="${item.id}"><span>${String(i + 1).padStart(3, '0')}</span><div><b>${escapeHTML(item.name)}</b>${reviewStatus(item)}</div><i class="dot ${item.difficulty.toLowerCase()}"></i></button>`).join('') || '<p class="queue-empty">No problems match these filters.</p>'}</div>`;
  $('#queue-panel').querySelectorAll('[data-id]').forEach(button => button.addEventListener('click', () => { selectedId = button.dataset.id; revealed = false; activeApproach = 0; render(); }));
  $('#shuffle')?.addEventListener('click', () => { const pick = list[Math.floor(Math.random() * list.length)]; if (pick) { selectedId = pick.id; revealed = false; render(); } });
}
function resourceLinks(p) { return [['Solve problem', p.practice], ['LeetCode', p.leetcode], ['Read article', p.article], ['Watch video', p.youtube]].filter(([, url]) => url).map(([name, url]) => `<a href="${escapeHTML(url)}" target="_blank" rel="noreferrer">${name} <span>↗</span></a>`).join(''); }
function studyContent(p) {
  const approach = p.approaches?.[rapidMode ? p.approaches.length - 1 : activeApproach];
  if (rapidMode) {
    const explanation = approach?.description || p.hint || 'Use the linked article to refresh the solution.';
    const concise = explanation.split(/\b(?:Solution|Complexity\s+Analy\w*)\b/i)[0].trim();
    const shortExplanation = concise.length > 650 ? `${concise.slice(0, 650).trim()}…` : concise;
    return `<div class="study-content rapid-study"><section class="content-section solution"><div class="section-label">KEY IDEA</div><div class="explanation">${plain(shortExplanation)}</div>${approach?.code ? `<details class="rapid-details"><summary>Open C++ code only if needed</summary><pre class="code-block"><code>${escapeHTML(approach.code)}</code></pre></details>` : ''}</section><div class="resource-links">${resourceLinks(p)}</div></div>`;
  }
  const approachTabs = p.approaches?.length > 1 ? `<div class="approach-tabs">${p.approaches.map((a, i) => `<button class="approach-tab ${i === activeApproach ? 'active' : ''}" data-approach="${i}">${escapeHTML(a.name || `Approach ${i + 1}`)}</button>`).join('')}</div>` : '';
  return `<div class="study-content">${p.constraints ? `<section class="content-section"><div class="section-label">CONSTRAINTS</div><div class="constraint-box">${plain(p.constraints)}</div></section>` : ''}<section class="content-section solution"><div class="section-label">SOLUTION WALKTHROUGH</div>${approachTabs}${approach ? `<div class="explanation">${plain(approach.description || p.hint || 'Study the linked article for the full explanation.')}</div>${approach.code ? `<div class="code-header"><span>C++</span><button id="copy-code" class="copy-button">Copy code</button></div><pre class="code-block"><code>${escapeHTML(approach.code)}</code></pre>` : ''}` : (p.hint ? `<div class="explanation">${plain(p.hint)}</div>` : '<p class="empty-copy">No walkthrough is available for this problem yet.</p>')}</section>${p.topics?.length ? `<div class="topic-list">${p.topics.map(t => `<span>${escapeHTML(t)}</span>`).join('')}</div>` : ''}<div class="resource-links">${resourceLinks(p)}</div></div>`;
}
function renderCard() {
  const p = current(), host = $('#review-card');
  if (!p) { host.replaceChildren($('#empty-template').content.cloneNode(true)); $('[data-show-all]')?.addEventListener('click', () => document.querySelector('[data-mode="all"]').click()); return; }
  const r = record(p), position = ordered().findIndex(item => item.id === p.id) + 1;
  const personalTags = (r.tags || []).map(tag => `<button class="personal-tag" data-remove-tag="${escapeHTML(tag)}">${escapeHTML(tag)} <span>×</span></button>`).join('');
  host.innerHTML = `<article class="card ${rapidMode ? 'rapid-card' : ''}"><div class="problem-bar"><div class="breadcrumbs">${escapeHTML(p.section)} <span>/</span> ${escapeHTML(p.subcategory)}</div><div class="problem-actions"><span class="badge ${p.difficulty.toLowerCase()}">${p.difficulty}</span><button id="bookmark" class="bookmark ${r.bookmarked ? 'on' : ''}" title="Bookmark problem">${r.bookmarked ? '★' : '☆'}</button></div></div><div class="review-step"><span>${rapidMode ? `RAPID PASS · ${rapidReviewed} COMPLETED` : `PROBLEM ${position} OF ${ordered().length}`}</span><div><i class="step active"></i><i class="step ${revealed ? 'active' : ''}"></i><i class="step"></i></div></div><h2 class="problem-title">${escapeHTML(p.name)}</h2><section class="question-section"><div class="section-label">THE PROBLEM</div><div class="question-copy">${plain(p.statement || 'Use the external problem link to view the original prompt.')}</div>${p.examples ? `<div class="visible-examples"><div class="section-label">EXAMPLES</div><pre class="example-block">${escapeHTML(p.examples)}</pre></div>` : ''}</section>${revealed ? studyContent(p) : `<div class="recall-stage"><div class="recall-icon">?</div><h3>${rapidMode ? 'What is the pattern?' : 'Take a moment before checking.'}</h3><p>${rapidMode ? 'Name the approach and complexity, then reveal the key idea. Keep moving.' : 'The question and examples are above. Try to state the core idea, data structure, time complexity, and edge cases before revealing the walkthrough and code.'}</p><button id="reveal" class="reveal-button"><span>Space</span> Reveal ${rapidMode ? 'key idea' : 'solution & code'}</button></div>`}<div class="tag-editor"><span>YOUR TAGS</span>${personalTags}<button id="add-tag" class="add-tag">+ Add tag</button></div><div class="card-footer"><div class="review-meta">${r.reviews ? `${r.reviews} review${r.reviews > 1 ? 's' : ''} · ${nextText(r.next)}` : 'New problem · not scheduled yet'}</div><div class="rating-buttons feedback-buttons"><button class="rate again" data-rate="blank"><b>Blank</b><small>3 days</small></button><button class="rate hard" data-rate="start"><b>Had a start</b><small>5 days</small></button><button class="rate almost" data-rate="almost"><b>Almost solved</b><small>7 days</small></button><button class="rate good" data-rate="easy"><b>Felt easy</b><small>10 days</small></button></div></div>${rapidMode ? '' : `<div class="notes"><label for="problem-note">Personal note <span>saved automatically</span></label><textarea id="problem-note" placeholder="Add your own recall cue, edge case, or mistake to avoid…">${escapeHTML(notes[p.id] || '')}</textarea></div>`}</article>`;
  $('#reveal')?.addEventListener('click', () => { revealed = true; renderCard(); });
  $('#bookmark').addEventListener('click', () => toggleBookmark(p));
  $('#add-tag').addEventListener('click', () => addTag(p));
  host.querySelectorAll('[data-remove-tag]').forEach(button => button.addEventListener('click', () => removeTag(p, button.dataset.removeTag)));
  host.querySelectorAll('[data-rate]').forEach(button => button.addEventListener('click', () => setRating(p, button.dataset.rate)));
  host.querySelectorAll('[data-approach]').forEach(button => button.addEventListener('click', () => { activeApproach = Number(button.dataset.approach); renderCard(); }));
  $('#problem-note')?.addEventListener('input', (event) => { notes[p.id] = event.target.value; save(NOTES, notes); });
  $('#copy-code')?.addEventListener('click', async () => { await navigator.clipboard.writeText(p.approaches[activeApproach].code); $('#copy-code').textContent = 'Copied!'; setTimeout(() => { const button = $('#copy-code'); if (button) button.textContent = 'Copy code'; }, 1400); });
}
function render() { renderDashboard(); renderInsights(); renderRecommendation(); renderQueue(); renderCard(); }
function setMode(value) { mode = value; if (value !== 'all') { rapidMode = false; $('#rapid-button').classList.remove('active'); $('#rapid-button').innerHTML = '⚡ Start rapid pass <span>all problems</span>'; } selectedId = null; revealed = false; document.querySelectorAll('[data-mode]').forEach(button => button.classList.toggle('active', button.dataset.mode === mode)); render(); }
function setup() {
  const sections = [...new Set(problems.map(p => p.section))].sort(); $('#section-filter').insertAdjacentHTML('beforeend', sections.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join(''));
  document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
  ['section-filter', 'difficulty-filter', 'status-filter', 'search'].forEach(id => $('#' + id).addEventListener(id === 'search' ? 'input' : 'change', () => { selectedId = null; revealed = false; render(); }));
  $('#reset-button').addEventListener('click', () => { if (confirm('Clear all saved review progress and bookmarks on this device?')) { state = {}; notes = {}; save(STORE, state); save(NOTES, notes); render(); } });
  $('#shortcuts-button').addEventListener('click', () => $('#shortcuts-dialog').showModal());
  $('#insights-button').addEventListener('click', () => $('#insights').scrollIntoView({behavior: 'smooth', block: 'start'}));
  $('#ai-setup-button').addEventListener('click', () => { $('#gemini-key').value = localStorage.getItem(GEMINI_KEY) || ''; const routes = Object.keys(semanticRoutes).length; $('#api-status').textContent = localStorage.getItem(GEMINI_KEY) ? `Gemini connected in this browser · ${routes} semantic route${routes === 1 ? '' : 's'} cached.` : 'No key saved. The site will use graph-only routes.'; $('#api-dialog').showModal(); });
  $('#save-gemini-key').addEventListener('click', () => { const key = $('#gemini-key').value.trim(); if (!key) { $('#api-status').textContent = 'Paste a Gemini API key first.'; return; } localStorage.setItem(GEMINI_KEY, key); $('#api-status').textContent = 'Saved only in this browser.'; setTimeout(() => $('#api-dialog').close(), 450); });
  $('#clear-gemini-key').addEventListener('click', () => { localStorage.removeItem(GEMINI_KEY); $('#gemini-key').value = ''; $('#api-status').textContent = 'Saved key removed.'; });
  $('#skip-gemini-key').addEventListener('click', () => $('#api-dialog').close());
  $('#rapid-button').addEventListener('click', () => { rapidMode = !rapidMode; rapidReviewed = 0; mode = 'all'; $('#section-filter').value = ''; $('#difficulty-filter').value = ''; $('#status-filter').value = ''; $('#search').value = ''; selectedId = ordered()[0]?.id; revealed = false; $('#rapid-button').classList.toggle('active', rapidMode); $('#rapid-button').innerHTML = rapidMode ? '✓ Rapid pass running <span>exit mode</span>' : '⚡ Start rapid pass <span>all problems</span>'; render(); });
  $('#shortcuts-dialog .dialog-close').addEventListener('click', () => $('#shortcuts-dialog').close());
  $('#api-dialog [data-close-api]').addEventListener('click', () => $('#api-dialog').close());
  document.addEventListener('keydown', event => { if (event.target.matches('input, textarea') || $('#shortcuts-dialog').open || $('#api-dialog').open) return; const p = current(); if (!p) return; if (event.code === 'Space') { event.preventDefault(); revealed = true; renderCard(); } if (event.key === '1') setRating(p, 'blank'); if (event.key === '2') setRating(p, 'start'); if (event.key === '3') setRating(p, 'almost'); if (event.key === '4') setRating(p, 'easy'); if (event.key.toLowerCase() === 'n') { const list = ordered(), index = list.findIndex(item => item.id === p.id); selectedId = list[(index + 1) % list.length]?.id; revealed = false; render(); } if (event.key.toLowerCase() === 'f') toggleBookmark(p); });
  $('#today').textContent = new Intl.DateTimeFormat(undefined, {weekday:'long', month:'short', day:'numeric'}).format(new Date()); buildGraph(); render(); if (!localStorage.getItem(GEMINI_KEY)) setTimeout(() => $('#api-dialog').showModal(), 350);
}
fetch('data/problems.json').then(r => r.ok ? r.json() : Promise.reject()).then(data => { problems = data; setup(); }).catch(() => { $('#review-card').innerHTML = '<div class="empty-state"><h2>Problem data could not be loaded.</h2><p>Run the data build step, then serve this folder with a local web server.</p></div>'; });
