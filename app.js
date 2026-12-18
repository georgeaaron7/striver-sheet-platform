const STORE = 'recall-a2z-progress-v1';
const NOTES = 'recall-a2z-notes-v1';
const GEMINI_KEY = 'recall-gemini-api-key-v1';
const SEMANTIC_ROUTES = 'recall-semantic-routes-v1';
const QUICK_CURSOR = 'recall-quick-read-cursor-v1';
const QUICK_ORDER = 'recall-quick-read-order-v1';
const READER_MODE = 'recall-reader-mode-v1';
const NOTE_TIMESTAMPS = 'recall-a2z-note-times-v1';
const CLEARED_AT = 'recall-a2z-cleared-at-v1';
const SYNCED_KEYS = new Set([STORE, NOTES, QUICK_ORDER]);
const reviewPlan = {blank: 3, start: 5, almost: 7, easy: 10, again: 3, hard: 5, good: 10};
let problems = [], graph = new Map(), state = load(STORE), notes = load(NOTES), semanticRoutes = load(SEMANTIC_ROUTES), mode = 'all', revealed = false, constraintsRevealed = false, selectedId = null, activeApproach = 0, rapidMode = false, rapidReviewed = 0, recommendation = null, readerMode = localStorage.getItem(READER_MODE) !== 'library', quickCursor = Number(localStorage.getItem(QUICK_CURSOR) || 0), quickOrder = load(QUICK_ORDER), swipeStart = null, quickFilter = {difficulty: '', section: '', tag: ''};
let insightsOpen = false;
const GOAL = 'recall-daily-goal';
const THEME = 'recall-dark';
const $ = (selector) => document.querySelector(selector);

function load(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } }
function save(key, value) { localStorage.setItem(key, JSON.stringify(value)); if (SYNCED_KEYS.has(key)) window.recallSync?.queue(); }
function record(problem) { return state[problem.id] || {}; }
function due(problem) { const next = record(problem).next; return Boolean(next && next <= Date.now()); }
function escapeHTML(value = '') { const node = document.createElement('div'); node.textContent = value; return node.innerHTML; }
function codeMarkup(value = '') {
  const source = String(value); let html = '', cursor = 0, index = 0;
  const appendPlain = end => { html += escapeHTML(source.slice(cursor, end)); };
  while (index < source.length) {
    const character = source[index], next = source[index + 1];
    if (character === 'R' && next === '"') {
      const opening = source.indexOf('(', index + 2);
      if (opening !== -1 && opening - index <= 18) {
        const delimiter = source.slice(index + 2, opening), closing = source.indexOf(`)${delimiter}"`, opening + 1);
        if (closing !== -1) { index = closing + delimiter.length + 2; continue; }
      }
    }
    if (character === '"' || character === "'") {
      const quote = character; index++;
      while (index < source.length) {
        if (source[index] === '\\') { index += 2; continue; }
        if (source[index++] === quote) break;
      }
      continue;
    }
    if (character === '/' && (next === '/' || next === '*')) {
      appendPlain(index);
      const end = next === '/'
        ? (source.indexOf('\n', index + 2) === -1 ? source.length : source.indexOf('\n', index + 2))
        : (source.indexOf('*/', index + 2) === -1 ? source.length : source.indexOf('*/', index + 2) + 2);
      html += `<span class="code-comment">${escapeHTML(source.slice(index, end))}</span>`;
      cursor = end; index = end; continue;
    }
    index++;
  }
  appendPlain(source.length); return html;
}
function plain(value = '') { return escapeHTML(value).replace(/\n/g, '<br>'); }
function studyText(value = '') {
  const headings = /^(Intuition|Approach|Algorithm|Steps|Dry Run|Complexity Analysis)$/i;
  return escapeHTML(value).split(/\n{2,}/).filter(Boolean).map(block => {
    const lines = block.split('\n').filter(Boolean), first = lines[0]?.trim();
    if (headings.test(first)) return `<div class="study-block"><h5>${first}</h5>${lines.length > 1 ? `<p>${lines.slice(1).join('<br>')}</p>` : ''}</div>`;
    return `<p>${lines.join('<br>')}</p>`;
  }).join('');
}
function complexityMarkup(approach) {
  if (!approach?.time && !approach?.space) return '';
  return `<div class="complexity-row">${approach.time ? `<div><span>Time</span><code>${escapeHTML(approach.time)}</code></div>` : ''}${approach.space ? `<div><span>Space</span><code>${escapeHTML(approach.space)}</code></div>` : ''}</div>`;
}
function interval(rating) { return reviewPlan[rating]; }
function struggleCount(r) { return (r.blankCount || 0) + (r.startCount || 0) + (r.almostCount || 0) + (r.hardCount || (r.lastRating === 'hard' ? 1 : 0)) + (r.againCount || (r.lastRating === 'again' ? 1 : 0)); }
function feedbackLabel(rating) { return ({blank:'Blank', start:'Had a start', almost:'Almost solved', easy:'Felt easy', again:'Again', hard:'Hard', good:'Good'})[rating] || 'Reviewed'; }
function nextText(time) { if (!time) return 'Not scheduled'; const days = Math.ceil((time - Date.now()) / 86400000); return days <= 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`; }
function resizeNote(textarea) { if (!textarea) return; const maxHeight = Number(textarea.dataset.maxHeight || 320); textarea.style.height = 'auto'; const nextHeight = Math.min(textarea.scrollHeight, maxHeight); textarea.style.height = `${nextHeight}px`; textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'; }
function startOfToday() { const today = new Date(); today.setHours(0, 0, 0, 0); return today.getTime(); }
function allFiltered() { const section = $('#section-filter').value, difficulty = $('#difficulty-filter').value, status = $('#status-filter').value, query = $('#search').value.trim().toLowerCase(); return problems.filter(p => { const r = record(p); const statusMatch = !status || (status === 'new' && !r.reviews) || (status === 'hard' && ['blank', 'start', 'again', 'hard'].includes(r.lastRating)) || (status === 'struggle' && struggleCount(r) > 0) || (status === 'bookmarked' && r.bookmarked) || (status === 'due' && due(p)); return (mode !== 'due' || due(p)) && (mode !== 'learned' || r.reviews) && (!section || p.section === section) && (!difficulty || p.difficulty === difficulty) && statusMatch && (!query || `${p.name} ${p.subcategory} ${p.section} ${(r.tags || []).join(' ')}`.toLowerCase().includes(query)); }); }
function ordered() { const list = allFiltered(); return rapidMode ? list.sort((a, b) => a.section.localeCompare(b.section) || a.name.localeCompare(b.name)) : list.sort((a, b) => (record(a).next || Infinity) - (record(b).next || Infinity) || a.name.localeCompare(b.name)); }
function current() { const list = ordered(); return list.find(p => p.id === selectedId) || list[0]; }
function shuffled(values) { const copy = [...values]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; }
function createQuickOrder() {
  const grouped = new Map();
  problems.forEach(problem => grouped.set(problem.section, [...(grouped.get(problem.section) || []), problem]));
  const pools = [...grouped].map(([section, items]) => ({section, items: shuffled(items)}));
  const order = []; let previousSection = '';
  while (pools.some(pool => pool.items.length)) {
    const available = pools.filter(pool => pool.items.length && (pool.section !== previousSection || pools.filter(item => item.items.length).length === 1));
    const pool = available[Math.floor(Math.random() * available.length)];
    const problem = pool.items.pop(); order.push(problem.id); previousSection = pool.section;
  }
  quickOrder = order; save(QUICK_ORDER, quickOrder); return order;
}
function quickSequence() {
  const byId = new Map(problems.map(problem => [problem.id, problem]));
  const valid = Array.isArray(quickOrder) && quickOrder.length === problems.length && quickOrder.every(id => byId.has(id)) && new Set(quickOrder).size === problems.length;
  if (!valid) { createQuickOrder(); quickCursor = 0; localStorage.setItem(QUICK_CURSOR, '0'); }
  return quickOrder.map(id => byId.get(id));
}
function quickFiltered() {
  const list = quickSequence();
  const {difficulty, section, tag} = quickFilter;
  if (!difficulty && !section && !tag) return list;
  return list.filter(p => {
    if (difficulty && p.difficulty !== difficulty) return false;
    if (section && p.section !== section) return false;
    if (tag) {
      const r = record(p);
      if (tag === 'untagged') { if (r.quickTag) return false; }
      else { if (r.quickTag !== tag) return false; }
    }
    return true;
  });
}
function quickProblem() { const list = quickFiltered(); if (!list.length) return null; quickCursor = Math.max(0, Math.min(quickCursor, list.length - 1)); return list[quickCursor]; }
function quickReadToday() { return problems.filter(problem => record(problem).lastQuickRead >= startOfToday()).length; }
function moveQuick(step, scheduleDays = null, tagName = null) {
  const list = quickFiltered(), problem = quickProblem(); if (!problem) return;
  const before = record(problem), now = Date.now();
  const tagUpdate = tagName ? {quickTag: tagName, quickTaggedAt: now} : {};
  state[problem.id] = {...before, quickReads: (before.quickReads || 0) + (step > 0 ? 1 : 0), lastQuickRead: step > 0 ? now : before.lastQuickRead, next: scheduleDays ? now + scheduleDays * 86400000 : before.next, ...tagUpdate, _updatedAt: now};
  save(STORE, state);
  const removed = step > 0 && !quickFiltered().includes(problem);
  if (step > 0 && quickCursor === list.length - 1) { if (list.length === problems.length) createQuickOrder(); quickCursor = 0; }
  else quickCursor = Math.max(0, Math.min(quickCursor + (removed ? 0 : step), list.length - 1));
  localStorage.setItem(QUICK_CURSOR, String(quickCursor)); render(); window.scrollTo(0, 0);
  window.recallSync?.markSettingsChanged();
}
function quickTagLabel(tag) { return ({soon: 'Soon', later: 'Later', comfortable: 'Comfortable'})[tag] || tag; }
function quickTagDays(tag) { return ({soon: 3, later: 7, comfortable: 10})[tag] || 0; }
function quickTagDueText(r) {
  if (!r.quickTaggedAt || !r.quickTag) return '';
  if (r.next) return nextText(r.next);
  const daysAgo = Math.floor((Date.now() - r.quickTaggedAt) / 86400000);
  const scheduleDays = quickTagDays(r.quickTag);
  const dueIn = scheduleDays - daysAgo;
  const agoText = daysAgo === 0 ? 'today' : daysAgo === 1 ? '1 day ago' : `${daysAgo} days ago`;
  const dueText = dueIn <= 0 ? 'due now' : dueIn === 1 ? 'due tomorrow' : `due in ${dueIn} days`;
  return `Tagged ${agoText} · ${dueText}`;
}
function renderQuickFilters(host) {
  const sections = [...new Set(problems.map(p => p.section))].sort();
  const filtersHTML = `<div class="quick-filters"><select id="qf-difficulty" aria-label="Filter quick read by difficulty"><option value="">Any difficulty</option><option value="Easy">Easy</option><option value="Medium">Medium</option><option value="Hard">Hard</option></select><select id="qf-section" aria-label="Filter quick read by topic"><option value="">All sections</option>${sections.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('')}</select><select id="qf-tag" aria-label="Filter quick read by tag"><option value="">Any tag status</option><option value="untagged">Untagged</option><option value="soon">Soon</option><option value="later">Later</option><option value="comfortable">Comfortable</option></select></div>`;
  return filtersHTML;
}
function renderQuickTagLists() {
  const tags = ['soon', 'later', 'comfortable'];
  const tagColors = {soon: 'orange', later: 'lav', comfortable: 'green'};
  const tagIntervals = {soon: '3 days', later: '7 days', comfortable: '10 days'};
  const groups = {};
  tags.forEach(t => { groups[t] = []; });
  problems.forEach(p => {
    const r = record(p);
    if (r.quickTag && groups[r.quickTag]) groups[r.quickTag].push({problem: p, record: r});
  });
  return `<aside class="quick-tag-lists"><h3>Review schedule</h3>${tags.map(tag => {
    const items = groups[tag].sort((a, b) => a.record.next - b.record.next);
    const color = tagColors[tag];
    return `<div class="tag-list-panel tag-${tag}"><div class="tag-list-header"><span class="tag-list-dot ${color}"></span><span class="tag-list-title">${quickTagLabel(tag)}</span><span class="tag-list-interval">${tagIntervals[tag]}</span><span class="tag-list-count">${items.length}</span></div>${items.length ? `<div class="tag-list-items">${items.map(({problem: p, record: r}) => `<button class="tag-list-item" data-jump-quick="${p.id}"><b>${escapeHTML(p.name)}</b><span class="tag-list-item-meta">${escapeHTML(p.section)} · <em class="${p.difficulty.toLowerCase()}">${p.difficulty}</em></span><small class="tag-list-item-due">${quickTagDueText(r)}</small></button>`).join('')}</div>` : ``}</div>`;
  }).join('')}</aside>`;
}
async function copySnippet(button, code) {
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Select code to copy manually';
  }
  setTimeout(() => { button.textContent = 'Copy code'; }, 2000);
}
function renderQuickReader() {
  const host = $('#quick-reader');
  if (!readerMode) { host.innerHTML = ''; return; }
  const list = quickFiltered(), problem = quickProblem();
  const filtersHTML = renderQuickFilters(host);
  const tagListsHTML = renderQuickTagLists();
  if (!problem) {
    host.innerHTML = `${filtersHTML}<div class="quick-reader-layout">${tagListsHTML}<div class="quick-reader-main"><div class="empty-state"><h2>No problems match these filters.</h2><p>Try changing the difficulty, section, or tag filter above.</p></div></div></div>`;
    wireQuickFilters(host);
    wireTagListJumps(host);
    return;
  }
  const approaches = problem.approaches?.length ? problem.approaches : [{name: 'Solution notes', description: problem.hint || 'No explanation is available yet.', code: ''}];
  const currentRecord = record(problem);
  const currentTagBadge = currentRecord.quickTag ? `<span class="reader-tag-badge tag-${currentRecord.quickTag}">${quickTagLabel(currentRecord.quickTag)}</span>` : '';
  host.innerHTML = `${filtersHTML}<div class="quick-reader-layout">${tagListsHTML}<div class="quick-reader-main"><article class="reader-card"><header class="reader-header"><div><p class="eyebrow">STRIVER A2Z ${currentTagBadge}</p><h2>${escapeHTML(problem.name)}</h2><p class="reader-meta">${escapeHTML(problem.section)} · ${escapeHTML(problem.subcategory)} · <span class="${problem.difficulty.toLowerCase()}">${problem.difficulty}</span></p></div><div class="reader-progress"><b>${quickCursor + 1}<span> / ${list.length}</span></b><button id="reader-save" class="text-button" aria-pressed="${!!currentRecord.bookmarked}">${currentRecord.bookmarked ? "★ Saved" : "☆ Save"}</button></div></header><section class="reader-statement"><h3>Problem</h3><div>${plain(problem.statement || 'Open the linked problem statement for details.')}</div></section>${problem.examples ? `<section class="reader-examples"><h3>Examples</h3><pre>${escapeHTML(problem.examples)}</pre></section>` : ''}${problem.constraints ? `<section class="reader-constraints"><h3>Constraints</h3><p>${plain(problem.constraints)}</p></section>` : ''}<section class="reader-approaches"><h3>Approaches</h3>${approaches.map((approach, index) => `<article class="reader-approach"><div class="approach-number">${index + 1}</div><div><h4>${escapeHTML(approach.name || `Approach ${index + 1}`)}</h4><div class="reader-explanation">${studyText(approach.description || 'See the linked article for the full explanation.')}</div>${complexityMarkup(approach)}${approach.code ? `<details class="snippet"><summary>View ${approach.language || "C++"}</summary><button class="copy-button" data-copy="${index}">Copy code</button><pre class="reader-code"><code>${codeMarkup(approach.code)}</code></pre></details>` : '<small class="no-code">Explanation only</small>'}</div></article>`).join('')}</section><div class="resource-links">${resourceLinks(problem, true)}</div><footer class="reader-footer"><div class="reader-actions"><button id="reader-previous" class="reader-nav" ${quickCursor === 0 ? 'disabled' : ''}>← Previous</button><button id="reader-next" class="reader-next">Read & next <span>→</span></button></div><div class="reader-schedule"><span>See it again?</span><button data-reader-days="3" data-reader-tag="soon" class="${currentRecord.quickTag === 'soon' ? 'active-tag' : ''}">Soon<br><small>3 days</small></button><button data-reader-days="7" data-reader-tag="later" class="${currentRecord.quickTag === 'later' ? 'active-tag' : ''}">Later<br><small>7 days</small></button><button data-reader-days="10" data-reader-tag="comfortable" class="${currentRecord.quickTag === 'comfortable' ? 'active-tag' : ''}">Comfortable<br><small>10 days</small></button></div></footer></article></div></div>`;
  host.querySelectorAll('[data-copy]').forEach(button => {
    button.onclick = () => copySnippet(button, approaches[button.dataset.copy].code);
  });
  $('#reader-save').addEventListener('click', event => {
    const bookmarked = !record(problem).bookmarked;
    state[problem.id] = {...record(problem), bookmarked, _updatedAt: Date.now()};
    save(STORE, state);
    event.currentTarget.setAttribute('aria-pressed', bookmarked);
    event.currentTarget.textContent = bookmarked ? '★ Saved' : '☆ Save';
  });
  $('#reader-previous').addEventListener('click', () => moveQuick(-1));
  $('#reader-next').addEventListener('click', () => moveQuick(1));
  host.querySelectorAll('[data-reader-days]').forEach(button => button.addEventListener('click', () => moveQuick(1, Number(button.dataset.readerDays), button.dataset.readerTag)));
  wireQuickFilters(host);
  wireTagListJumps(host);
  host.onpointerdown = event => {
    // Mouse drags are for selecting/copying text. Swipe navigation is touch-only.
    const interactive = event.target.closest('button, a, pre, code, input, textarea, select');
    swipeStart = event.pointerType === 'touch' && !interactive ? {x: event.clientX, y: event.clientY} : null;
  };
  host.onpointerup = event => {
    if (!swipeStart) return;
    const start = swipeStart; swipeStart = null;
    if (window.getSelection()?.toString().trim()) return;
    const deltaX = event.clientX - start.x, deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) > 70 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25) moveQuick(deltaX < 0 ? 1 : -1);
  };
  host.onpointercancel = () => { swipeStart = null; };
}
function wireQuickFilters(host) {
  const qfDiff = $('#qf-difficulty'), qfSec = $('#qf-section'), qfTag = $('#qf-tag');
  if (qfDiff) qfDiff.value = quickFilter.difficulty;
  if (qfSec) qfSec.value = quickFilter.section;
  if (qfTag) qfTag.value = quickFilter.tag;
  [qfDiff, qfSec, qfTag].forEach(el => {
    if (!el) return;
    el.addEventListener('change', () => {
      quickFilter.difficulty = $('#qf-difficulty')?.value || '';
      quickFilter.section = $('#qf-section')?.value || '';
      quickFilter.tag = $('#qf-tag')?.value || '';
      quickCursor = 0;
      localStorage.setItem(QUICK_CURSOR, '0');
      render();
    });
  });
}
function wireTagListJumps(host) {
  host.querySelectorAll('[data-jump-quick]').forEach(button => button.addEventListener('click', () => {
    const targetId = button.dataset.jumpQuick;
    const list = quickFiltered();
    const idx = list.findIndex(p => p.id === targetId);
    if (idx >= 0) {
      quickCursor = idx;
      localStorage.setItem(QUICK_CURSOR, String(quickCursor));
      render();
      host.querySelector('.reader-card')?.scrollIntoView({behavior: 'smooth', block: 'start'});
    } else {
      // Problem not in current filtered set — clear filters and jump
      quickFilter = {difficulty: '', section: '', tag: ''};
      const fullList = quickFiltered();
      const fullIdx = fullList.findIndex(p => p.id === targetId);
      if (fullIdx >= 0) {
        quickCursor = fullIdx;
        localStorage.setItem(QUICK_CURSOR, String(quickCursor));
      }
      render();
      host.querySelector('.reader-card')?.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  }));
}
function updateReaderVisibility() {
  document.body.classList.toggle('reader-mode', readerMode);
  $('#quick-reader').hidden = !readerMode;
  if (!readerMode) $('#quick-reader').replaceChildren();
  $('#quick-tab').setAttribute('aria-pressed', readerMode);
  $('#library-tab').setAttribute('aria-pressed', !readerMode);
  $('#insights-button').setAttribute('aria-expanded', insightsOpen);
  $('.session h1').textContent = readerMode ? 'Quick read' : 'Problem library';
  const goal = Number($('#goal').value);
  const count = quickReadToday();
  $('#today').innerHTML = readerMode
    ? `<span>${count} / ${goal} read today</span><progress max="${goal}" value="${count}"></progress>`
    : new Intl.DateTimeFormat(undefined, {weekday:'long', month:'short', day:'numeric'}).format(new Date());
  $('#insights').hidden = !insightsOpen;
  if (insightsOpen) renderInsights();
  ['dashboard', 'next-recommendation'].forEach(id => { $('#' + id).hidden = readerMode; });
  $('.controls').hidden = readerMode; $('.workspace').hidden = readerMode;
}

function difficultyValue(difficulty) { return ({Easy: 1, Medium: 2, Hard: 3})[difficulty] || 2; }
function sharedTopics(a, b) { return (a.topics || []).filter(tag => (b.topics || []).includes(tag)).length; }
function buildGraph() {
  graph = new Map(problems.map(problem => {
    const neighbors = problems.filter(candidate => candidate.id !== problem.id && candidate.name !== problem.name).map(candidate => ({candidate, score: (candidate.section === problem.section ? 16 : 0) + sharedTopics(problem, candidate) * 5 + (candidate.subcategory === problem.subcategory ? 4 : 0) - Math.abs(difficultyValue(problem.difficulty) - difficultyValue(candidate.difficulty)) * 2})).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name)).slice(0, 30);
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
  host.querySelectorAll('[data-recommendation]').forEach(button => button.addEventListener('click', () => { for (const id of ['section-filter', 'difficulty-filter', 'status-filter', 'search']) $('#' + id).value = '';
    selectedId = button.dataset.recommendation; mode = 'all'; revealed = false; document.querySelectorAll('[data-mode]').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === 'all')); render(); $('#review-card').scrollIntoView({behavior: 'smooth', block: 'start'}); }));
}

function setRating(problem, rating) {
  const queue = ordered();
  const index = queue.findIndex(item => item.id === problem.id);
  const before = record(problem), days = interval(rating), now = Date.now();
  state[problem.id] = {...before, interval: days, next: now + days * 86400000, reviews: (before.reviews || 0) + 1, [`${rating}Count`]: (before[`${rating}Count`] || 0) + 1, lastRating: rating, lastReviewed: now, _updatedAt: now};
  save(STORE, state);
  selectedId = queue[(index + 1) % queue.length]?.id;
  if (rapidMode) rapidReviewed++;
  revealed = false;
  constraintsRevealed = false;
  recommendation = createRecommendation(problem, rating);
  render();
  window.scrollTo(0, 0);
  requestGeminiReason(recommendation);
}
function toggleBookmark(problem) { const r = record(problem); state[problem.id] = {...r, bookmarked: !r.bookmarked, _updatedAt: Date.now()}; save(STORE, state); render(); }
function addTag(problem) { const tag = prompt('Add a personal tag (for example: revisit, interview, two pointers)'); if (!tag?.trim()) return; const r = record(problem), tags = [...new Set([...(r.tags || []), tag.trim().slice(0, 30)])]; state[problem.id] = {...r, tags, _updatedAt: Date.now()}; save(STORE, state); renderCard(); }
function removeTag(problem, tag) { const r = record(problem); state[problem.id] = {...r, tags: (r.tags || []).filter(item => item !== tag), _updatedAt: Date.now()}; save(STORE, state); renderCard(); }
function renderDashboard() {
  const records = problems.map(record), reviewed = records.filter(r => r.reviews).length, dueCount = problems.filter(due).length, total = records.reduce((n, r) => n + (r.reviews || 0), 0), solvedToday = records.filter(r => r.lastReviewed >= startOfToday()).length, bookmarks = records.filter(r => r.bookmarked).length;
  $('#due-count').textContent = dueCount;
  $('#dashboard').innerHTML = `<div class="stat stat-focus"><div class="stat-label">${rapidMode ? 'Rapid pass' : 'Due now'}</div><div class="stat-value">${rapidMode ? `${rapidReviewed}` : dueCount}</div><div class="stat-note">${rapidMode ? 'reviewed this pass' : 'Scheduled reviews'}</div></div><div class="stat"><div class="stat-label">Started</div><div class="stat-value">${reviewed}<span> / ${problems.length}</span></div><div class="progress"><i style="width:${problems.length ? reviewed / problems.length * 100 : 0}%"></i></div></div><div class="stat"><div class="stat-label">Reviewed today</div><div class="stat-value">${solvedToday}</div><div class="stat-note">${total} review${total === 1 ? '' : 's'} overall</div></div><div class="stat"><div class="stat-label">Saved for later</div><div class="stat-value">${bookmarks}</div><div class="stat-note">Bookmarks</div></div>`;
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
  $('#insights').querySelectorAll('[data-focus-section]').forEach(button => button.addEventListener('click', () => { insightsOpen = false; switchView(false); rapidMode = false; mode = 'all'; $('#difficulty-filter').value = $('#search').value = ''; $('#section-filter').value = button.dataset.focusSection; $('#status-filter').value = button.dataset.hasStruggle === 'true' ? 'struggle' : ''; selectedId = null; revealed = false; document.querySelectorAll('[data-mode]').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === 'all')); document.querySelector('.controls').scrollIntoView({behavior: 'smooth', block: 'start'}); render(); }));
}
function reviewStatus(problem) { const r = record(problem); if (!r.reviews && r.next) return `<em class="status">${nextText(r.next)}</em>`; if (!r.reviews) return '<em class="status new">New</em>'; const when = new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric'}).format(new Date(r.lastReviewed || Date.now())); return `<em class="status ${r.lastRating || ''}">${feedbackLabel(r.lastRating)} · ${when}</em>`; }
function renderQueue() {
  const list = ordered(), p = current();
  $('#queue-panel').innerHTML = `<div class="queue-heading"><div><span class="queue-kicker">${rapidMode ? 'RAPID PASS' : 'PROBLEM LIBRARY'}</span><strong>${rapidMode ? `${rapidReviewed} / ${list.length} this pass` : `${list.length} matching problem${list.length === 1 ? '' : 's'}`}</strong><small>${rapidMode ? 'Rate it, then move on' : 'Choose any problem to study'}</small></div><button id="shuffle" class="icon-button" title="Choose a random problem">↻</button></div><div class="queue-list">${list.map((item, i) => `<button class="queue-item ${p?.id === item.id ? 'selected' : ''}" data-id="${item.id}"><span>${String(i + 1).padStart(3, '0')}</span><div><b>${escapeHTML(item.name)}</b>${reviewStatus(item)}</div><i class="dot ${item.difficulty.toLowerCase()}"></i></button>`).join('') || '<p class="queue-empty">No problems match these filters.</p>'}</div>`;
  $('#queue-panel').querySelectorAll('[data-id]').forEach(button => button.addEventListener('click', () => { selectedId = button.dataset.id; revealed = false; activeApproach = 0; render(); }));
  $('#shuffle')?.addEventListener('click', () => { const pick = list[Math.floor(Math.random() * list.length)]; if (pick) { selectedId = pick.id; revealed = false; render(); } });
}
function resourceLinks(p, includeSupplementary = false) {
  return [['Solve problem', p.practice], ['LeetCode', p.leetcode], ...(includeSupplementary ? [['Read article', p.article], ['Watch video', p.youtube]] : [])].filter(([, url]) => url).map(([name, url]) => `<a href="${escapeHTML(url)}" target="_blank" rel="noreferrer">${name} <span>↗</span></a>`).join('');
}
function studyContent(p) {
  const approach = p.approaches?.[rapidMode ? p.approaches.length - 1 : activeApproach];
  if (rapidMode) {
    const explanation = approach?.description || p.hint || 'Use the linked article to refresh the solution.';
    const concise = explanation.split(/\b(?:Solution|Complexity\s+Analy\w*)\b/i)[0].trim();
    const shortExplanation = concise.length > 650 ? `${concise.slice(0, 650).trim()}…` : concise;
    return `<div class="study-content rapid-study">${constraintsRevealed && p.constraints ? `<section class="content-section"><div class="section-label">CONSTRAINTS</div><div class="constraint-box">${plain(p.constraints)}</div></section>` : ''}<section class="content-section solution"><div class="section-label">KEY IDEA</div><div class="explanation">${studyText(shortExplanation)}</div>${complexityMarkup(approach)}${approach?.code ? `<details class="rapid-details"><summary>View ${approach.language || "C++"}</summary><pre class="code-block"><code>${codeMarkup(approach.code)}</code></pre></details>` : ''}</section><div class="resource-links">${resourceLinks(p, revealed)}</div></div>`;
  }
  const approachTabs = p.approaches?.length > 1 ? `<div class="approach-tabs">${p.approaches.map((a, i) => `<button class="approach-tab ${i === activeApproach ? 'active' : ''}" data-approach="${i}">${escapeHTML(a.name || `Approach ${i + 1}`)}${a.code ? " · " + (a.language || "C++") : ""}</button>`).join('')}</div>` : '';
  return `<div class="study-content">${constraintsRevealed && p.constraints ? `<section class="content-section"><div class="section-label">CONSTRAINTS</div><div class="constraint-box">${plain(p.constraints)}</div></section>` : ''}<section class="content-section solution"><div class="section-label">SOLUTION WALKTHROUGH</div>${approachTabs}${approach ? `<div class="explanation">${studyText(approach.description || p.hint || 'Study the linked article for the full explanation.')}</div>${complexityMarkup(approach)}${approach.code ? `<div class="code-header"><span>${approach.language || "C++"}</span><button id="copy-code" class="copy-button">Copy code</button></div><pre class="code-block"><code>${codeMarkup(approach.code)}</code></pre>` : ''}` : (p.hint ? `<div class="explanation">${studyText(p.hint)}</div>` : '<p class="empty-copy">No walkthrough is available for this problem yet.</p>')}</section>${p.topics?.length ? `<div class="topic-list">${p.topics.map(t => `<span>${escapeHTML(t)}</span>`).join('')}</div>` : ''}<div class="resource-links">${resourceLinks(p, revealed)}</div></div>`;
}
function renderCard() {
  const p = current(), host = $('#review-card');
  if (!p && ['search','difficulty-filter','section-filter','status-filter'].some(id => $('#' + id).value)) {
    host.innerHTML = '<div class="empty-state"><h2>No matching problems</h2><button class="primary-button" id="clear-filters">Clear filters</button></div>';
    $('#clear-filters').onclick = () => {
      for (const id of ['search','difficulty-filter','section-filter','status-filter']) $('#' + id).value = '';
      setMode('all');
    };
    return;
  }
  if (!p) { host.replaceChildren($('#empty-template').content.cloneNode(true)); $('[data-show-all]')?.addEventListener('click', () => document.querySelector('[data-mode="all"]').click()); return; }
  if (host.dataset.problem !== p.id) {
    host.dataset.problem = p.id;
    activeApproach = 0;
    constraintsRevealed = false;
  }
  const r = record(p), position = ordered().findIndex(item => item.id === p.id) + 1;
  const personalTags = (r.tags || []).map(tag => `<button class="personal-tag" data-remove-tag="${escapeHTML(tag)}">${escapeHTML(tag)} <span>×</span></button>`).join('');
  const practiceLinks = resourceLinks(p);
  host.innerHTML = `<article class="card ${rapidMode ? 'rapid-card' : ''}"><div class="problem-bar"><div class="breadcrumbs">${escapeHTML(p.section)} <span>/</span> ${escapeHTML(p.subcategory)}</div><div class="problem-actions"><span class="badge ${p.difficulty.toLowerCase()}">${p.difficulty}</span><button id="bookmark" class="bookmark ${r.bookmarked ? 'on' : ''}" title="Bookmark problem">${r.bookmarked ? '★' : '☆'}</button></div></div><div class="review-step"><span>${rapidMode ? `RAPID PASS · ${rapidReviewed} COMPLETED` : `PROBLEM ${position} OF ${ordered().length}`}</span><div><i class="step active"></i><i class="step ${revealed ? 'active' : ''}"></i><i class="step"></i></div></div><h2 class="problem-title">${escapeHTML(p.name)}</h2><section class="question-section"><div class="section-label">THE PROBLEM</div><div class="question-copy">${plain(p.statement || 'Use the external problem link to view the original prompt.')}</div>${p.examples ? `<div class="visible-examples"><div class="section-label">EXAMPLES</div><pre class="example-block">${escapeHTML(p.examples)}</pre></div>` : ''}</section>${revealed ? studyContent(p) : `<div class="recall-stage"><div class="recall-icon">?</div><h3>${rapidMode ? 'What is the pattern?' : 'Take a moment before checking.'}</h3><p>${rapidMode ? 'Name the approach and complexity, then reveal the key idea. Keep moving.' : 'The question and examples are above. Try to state the core idea, data structure, time complexity, and edge cases before revealing the walkthrough and code.'}</p>${practiceLinks ? `<div class="practice-links">${practiceLinks}</div>` : ''}<div class="review-actions"><button id="reveal-constraints" class="reveal-constraints-button">${constraintsRevealed ? 'Constraints shown' : 'Reveal constraints'}</button><button id="reveal" class="reveal-button"><span>Space</span> Reveal ${rapidMode ? 'key idea' : 'solution & code'}</button></div>${constraintsRevealed && p.constraints ? `<section class="constraints-panel"><div class="section-label">CONSTRAINTS</div><div class="constraint-box">${plain(p.constraints)}</div></section>` : ''}</div>`}<div class="tag-editor"><span>YOUR TAGS</span>${personalTags}<button id="add-tag" class="add-tag">+ Add tag</button></div><div class="card-footer"><div class="review-meta">${r.reviews ? `${r.reviews} review${r.reviews > 1 ? 's' : ''} · ${nextText(r.next)}` : 'New problem · not scheduled yet'}</div><div class="rating-buttons feedback-buttons"><button class="rate again" data-rate="blank"><b>Blank</b><small>3 days</small></button><button class="rate hard" data-rate="start"><b>Had a start</b><small>5 days</small></button><button class="rate almost" data-rate="almost"><b>Almost solved</b><small>7 days</small></button><button class="rate good" data-rate="easy"><b>Felt easy</b><small>10 days</small></button></div></div>${rapidMode ? '' : `<div class="notes"><label for="problem-note">Personal note <span>saved automatically</span></label><textarea id="problem-note" placeholder="Add your own recall cue, edge case, or mistake to avoid…">${escapeHTML(notes[p.id] || '')}</textarea></div>`}</article>`;
  $('#reveal')?.addEventListener('click', () => { revealed = true; constraintsRevealed = true; renderCard(); });
  $('#reveal-constraints')?.addEventListener('click', () => { constraintsRevealed = true; renderCard(); });
  $('#bookmark').addEventListener('click', () => toggleBookmark(p));
  $('#add-tag').addEventListener('click', () => addTag(p));
  host.querySelectorAll('[data-remove-tag]').forEach(button => button.addEventListener('click', () => removeTag(p, button.dataset.removeTag)));
  host.querySelectorAll('[data-rate]').forEach(button => button.addEventListener('click', () => setRating(p, button.dataset.rate)));
  host.querySelectorAll('[data-approach]').forEach(button => button.addEventListener('click', () => { activeApproach = Number(button.dataset.approach); renderCard(); }));
  const noteField = $('#problem-note');
  if (noteField) { noteField.dataset.maxHeight = '320'; resizeNote(noteField); noteField.addEventListener('input', (event) => { notes[p.id] = event.target.value; window.recallSync?.markNoteChanged(p.id); save(NOTES, notes); resizeNote(event.target); }); }
  $('#copy-code')?.addEventListener('click', event => copySnippet(event.currentTarget, p.approaches[activeApproach].code));
}
function render() { updateReaderVisibility(); if (readerMode) { renderQuickReader(); return; } renderDashboard(); renderRecommendation(); renderQueue(); renderCard(); }
function setMode(value) { mode = value; if (value !== 'all') { rapidMode = false; $('#rapid-button')?.classList.remove('active'); if ($('#rapid-button')) $('#rapid-button').innerHTML = '⚡ Start rapid pass <span>all problems</span>'; } selectedId = null; revealed = false; constraintsRevealed = false; document.querySelectorAll('[data-mode]').forEach(button => button.classList.toggle('active', button.dataset.mode === mode)); render(); }
function switchView(reader) {
  readerMode = reader;
  localStorage.setItem(READER_MODE, readerMode ? 'reader' : 'library');
  window.recallSync?.markSettingsChanged();
  render();
  window.scrollTo(0, 0);
}
function setup() {
  $('#goal').max = problems.length;
  $('#goal').value = localStorage.getItem(GOAL) || 10;
  $('#goal').onchange = event => {
    const input = event.target;
    if (!input.value || !input.checkValidity()) {
      input.value = localStorage.getItem(GOAL) || 10;
      return;
    }
    localStorage.setItem(GOAL, input.value);
    updateReaderVisibility();
  };
  $('#dark').checked = localStorage.getItem(THEME) === 'true';
  document.body.classList.toggle('dark', $('#dark').checked);
  $('#dark').onchange = () => {
    document.body.classList.toggle('dark', $('#dark').checked);
    localStorage.setItem(THEME, $('#dark').checked);
  };
  $('#settings-button').onclick = () => $('#settings').showModal();
  $('#settings').addEventListener('click', event => {
    if (event.target.matches('.text-button')) $('#settings').close();
  });
  document.querySelectorAll('[data-mode]').forEach(tab => tab.classList.toggle('active', tab.dataset.mode === mode));
  const sections = [...new Set(problems.map(p => p.section))].sort(); $('#section-filter').insertAdjacentHTML('beforeend', sections.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join(''));
  document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
  ['section-filter', 'difficulty-filter', 'status-filter', 'search'].forEach(id => $('#' + id).addEventListener(id === 'search' ? 'input' : 'change', () => { selectedId = null; revealed = false; render(); }));
  $('#reset-button').addEventListener('click', () => { const target = window.recallSync?.isSignedIn() ? 'your synced account and this device' : 'this device'; if (confirm(`Clear all saved review progress, bookmarks, and notes from ${target}?`)) { state = {}; notes = {}; recommendation = null; quickCursor = 0; quickOrder = [];
    quickFilter = {difficulty:'', section:'', tag:''};
    localStorage.setItem(QUICK_CURSOR, '0');
    save(QUICK_ORDER, []);
    window.recallSync?.markSettingsChanged();
    localStorage.setItem(CLEARED_AT, String(Date.now())); localStorage.setItem(NOTE_TIMESTAMPS, '{}'); save(STORE, state); save(NOTES, notes); render(); } });
  $('#shortcuts-button').addEventListener('click', () => $('#shortcuts-dialog').showModal());
  $('#quick-tab').onclick = () => switchView(true);
  $('#library-tab').onclick = () => switchView(false);
  $('#insights-button').onclick = () => { insightsOpen = !insightsOpen; updateReaderVisibility(); };
  $('#ai-setup-button').addEventListener('click', () => { $('#gemini-key').value = localStorage.getItem(GEMINI_KEY) || ''; const routes = Object.keys(semanticRoutes).length; $('#api-status').textContent = localStorage.getItem(GEMINI_KEY) ? `Gemini connected in this browser · ${routes} semantic route${routes === 1 ? '' : 's'} cached.` : 'No key saved. The site will use graph-only routes.'; $('#api-dialog').showModal(); });
  $('#save-gemini-key').addEventListener('click', () => { const key = $('#gemini-key').value.trim(); if (!key) { $('#api-status').textContent = 'Paste a Gemini API key first.'; return; } localStorage.setItem(GEMINI_KEY, key); $('#api-status').textContent = 'Saved only in this browser.'; setTimeout(() => $('#api-dialog').close(), 450); });
  $('#clear-gemini-key').addEventListener('click', () => { localStorage.removeItem(GEMINI_KEY); $('#gemini-key').value = ''; $('#api-status').textContent = 'Saved key removed.'; });
  $('#skip-gemini-key').addEventListener('click', () => $('#api-dialog').close());
  $('#rapid-button')?.addEventListener('click', () => { rapidMode = !rapidMode; rapidReviewed = 0; mode = 'all'; $('#section-filter').value = ''; $('#difficulty-filter').value = ''; $('#status-filter').value = ''; $('#search').value = ''; selectedId = ordered()[0]?.id; revealed = false; $('#rapid-button').classList.toggle('active', rapidMode); $('#rapid-button').innerHTML = rapidMode ? '✓ Rapid pass running <span>exit mode</span>' : '⚡ Start rapid pass <span>all problems</span>'; render(); });
  $('#shortcuts-dialog .dialog-close').addEventListener('click', () => $('#shortcuts-dialog').close());
  $('#api-dialog [data-close-api]').addEventListener('click', () => $('#api-dialog').close());
  document.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.repeat ||
        event.target.closest?.('input, textarea, select') || $('dialog[open]')) return;
    if (readerMode) {
      if (event.key === 'ArrowRight') moveQuick(1);
      if (event.key === 'ArrowLeft' && quickCursor > 0) moveQuick(-1);
      return;
    }
    if (event.code === 'Space' && event.target.matches('button, summary')) return;
    const p = current(); if (!p) return; if (event.code === 'Space') { event.preventDefault(); revealed = true; constraintsRevealed = true; renderCard(); } if (event.key === '1') setRating(p, 'blank'); if (event.key === '2') setRating(p, 'start'); if (event.key === '3') setRating(p, 'almost'); if (event.key === '4') setRating(p, 'easy'); if (event.key.toLowerCase() === 'n') { const list = ordered(), index = list.findIndex(item => item.id === p.id); selectedId = list[(index + 1) % list.length]?.id; revealed = false; render(); } if (event.key.toLowerCase() === 'f') toggleBookmark(p); });
  buildGraph(); render();
  window.recallSync?.init({onDataChanged: () => { state = load(STORE); notes = load(NOTES); quickCursor = Number(localStorage.getItem(QUICK_CURSOR) || 0); quickOrder = load(QUICK_ORDER); readerMode = localStorage.getItem(READER_MODE) !== 'library'; render(); }});
}
fetch('data/problems.json?v=4').then(r => r.ok ? r.json() : Promise.reject()).then(data => { problems = data; setup(); }).catch(() => { $('#review-card').innerHTML = '<div class="empty-state"><h2>Problem data could not be loaded.</h2><p>Run the data build step, then serve this folder with a local web server.</p></div>'; });
