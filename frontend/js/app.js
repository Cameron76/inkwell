import {
  STORAGE_KEY, PREFS_KEY, TODAY_STR, IMG, ACCENT_THEMES, LEGACY_THEME_MAP,
  PLATFORM_RULES, detectPlatform, DEFAULT_DATA, DEMO_ARTICLES
} from './config.js';
import { I18N } from './i18n.js';
import {
  calcNodeStats, syncParentCompletion, setSubtreeDone, findNodeById,
  deleteNodeById, setAllExpanded, collectAllNodes, parseIndentedTasks
} from './tree.js';
import { checkBackendHealth, fetchRemoteData, pushRemoteData, clipArticleViaBackend } from './api.js';

let db = loadDB();
 let prefs = loadPrefs();
 let ui = {
 activeTab: 'today', // 'today' | 'articles' | 'tasks'
 articleFilter: 'all',
 articleTag: 'all',
 articleSearch: '',
 clipperUrl: '',
 readerFontSize: 'base',
 clipperManualOpen: false,
 clipperLoading: false,
 compatMatrixOpen: false,
 taskFilter: 'all',
 taskSort: 'deadline',
 addingSubtaskFor: null,
 editingTaskId: null
 };

 function loadDB() {
 try {
 const raw = localStorage.getItem(STORAGE_KEY);
 if (raw) {
 const parsed = JSON.parse(raw);
 if (parsed && Array.isArray(parsed.articles) && Array.isArray(parsed.tasks)) return parsed;
 }
 } catch (e) { console.warn("[inkwell]", e?.message || e); }
 return JSON.parse(JSON.stringify(DEFAULT_DATA));
 }

 let backendOnline = false;
let syncTimer = null;
function saveDB() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch (e) { console.warn('[inkwell]', e?.message || e); }
  if (backendOnline) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      pushRemoteData(db).catch((err) => console.warn('[inkwell] remote sync skipped:', err?.message || err));
    }, 600);
  }
}

  function normalizeAccent(id) {
 const mapped = LEGACY_THEME_MAP[id] || id;
 return ACCENT_THEMES.some(th => th.id === mapped) ? mapped : 'oat';
 }

 function loadPrefs() {
 try {
 const raw = localStorage.getItem(PREFS_KEY);
 if (raw) {
 const p = JSON.parse(raw);
 return { lang: p.lang || 'zh-CN', mode: p.mode || 'light', accent: normalizeAccent(p.accent) };
 }
 } catch (e) { console.warn("[inkwell]", e?.message || e); }
 return { lang: 'zh-CN', mode: 'light', accent: 'oat' };
 }

 function savePrefs() {
 try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { console.warn("[inkwell]", e?.message || e); }
 }

 function applyAppearance() {
 const isDark = prefs.mode === 'dark';
 document.documentElement.classList.toggle('dark', isDark);
 document.documentElement.setAttribute('data-accent', normalizeAccent(prefs.accent));
 document.documentElement.lang = prefs.lang;
 document.querySelectorAll('.theme-icon-moon').forEach(el => el.classList.toggle('hidden', isDark));
 document.querySelectorAll('.theme-icon-sun').forEach(el => el.classList.toggle('hidden', !isDark));
 }

 function t(key) {
 const dict = I18N[prefs.lang] || I18N['zh-CN'];
 return dict[key] !== undefined ? dict[key] : (I18N['zh-CN'][key] || key);
 }

 function esc(str) {
 return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
 }

 function highlightText(text, query) {
 const safe = esc(text);
 if (!query || !query.trim()) return safe;
 const q = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
 return safe.replace(new RegExp(`(${q})`, 'gi'), '<mark class="hl">$1</mark>');
 }

 function uid(prefix) {
 return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
 }

 function showToast(message, type = 'default') {
 const root = document.getElementById('toast-root');
 const el = document.createElement('div');
 const cls = type === 'error' ? 'bg-red-600 text-white border border-red-700' : 'sh-card shadow-lg';
 el.className = `pointer-events-auto px-4 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2 fade-in ${cls}`;
 el.textContent = message;
 root.appendChild(el);
 setTimeout(() => {
 el.style.opacity = '0';
 el.style.transition = 'opacity 0.2s ease';
 setTimeout(() => el.remove(), 220);
 }, 2200);
 }

 // ================= RECURSIVE TASK TREE & LINK HELPERS =================
 function getLinkedTasksForArticle(articleId) {
 return collectAllNodes(db.tasks).filter(item => item.node.linkedArticleId === articleId);
 }

 function getTodayFocusItems() {
 return collectAllNodes(db.tasks).filter(item => {
 if (!item.isLeaf) return false;
 const n = item.node;
 const dueSoon = n.deadline && daysDiffFromToday(n.deadline) <= 3;
 return Boolean(n.focusToday || (!n.done && dueSoon));
 });
 }

 function daysDiffFromToday(dateStr) {
 if (!dateStr) return 999;
 return Math.round((new Date(dateStr + 'T00:00:00') - new Date(TODAY_STR + 'T00:00:00')) / 86400000);
 }

 function getDeadlineBadge(dateStr, completed) {
 if (completed) return { text: t('completed'), cls: 'sh-muted sh-text-muted' };
 if (!dateStr) return null;
 const diff = daysDiffFromToday(dateStr);
 if (diff < 0) return { text: t('overdue')(Math.abs(diff)), cls: 'bg-red-50 text-red-600 border border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900' };
 if (diff === 0) return { text: t('dueToday'), cls: 'sh-primary-bg' };
 if (diff <= 3) return { text: t('dueIn')(diff), cls: 'border sh-border font-medium' };
 return { text: t('dueIn')(diff), cls: 'sh-muted sh-text-muted' };
 }

 function extractMarkdownImages(md) {
 const urls = [];
 const re = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
 let m;
 while ((m = re.exec(String(md || ''))) !== null) {
 const u = m[1].trim();
 if (u && !urls.includes(u)) urls.push(u);
 }
 return urls;
 }

 function stripMarkdownForExcerpt(md) {
 return String(md || '').replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/^>\s*/gm, '').replace(/[#*`]/g, '').replace(/\s+/g, ' ').trim();
 }

 // ================= NAVIGATION & SHELL =================
 function renderShell() {
 const todayItems = getTodayFocusItems();
 const todayRemaining = todayItems.filter(x => !x.node.done).length;
 const navItems = [
 { id: 'today', label: t('navToday'), icon: 'crosshair', count: todayRemaining },
 { id: 'articles', label: t('navArticles'), icon: 'bookmark', count: db.articles.length },
 { id: 'tasks', label: t('navTasks'), icon: 'git-fork', count: db.tasks.filter(x => !calcNodeStats(x).completed).length }
 ];

 const navHtml = navItems.map(item => {
 const active = ui.activeTab === item.id;
 return `
 <button type="button" data-action="switch-tab" data-tab="${item.id}"
 class="w-full flex items-center justify-between px-2.5 h-8 rounded-md text-[13px] transition ${active ? 'sh-primary-soft font-medium' : 'sh-text-muted hover:sh-muted/50 /60 hover:sh-text-fg dark:'}">
 <span class="flex items-center gap-2.5">
 <i data-lucide="${item.icon}" class="w-4 h-4 ${active ? 'sh-primary-text' : 'sh-text-subtle'}"></i>
 <span>${item.label}</span>
 </span>
 ${item.count > 0 ? `<span class="text-[11px] font-mono tabular-nums opacity-70">${item.count}</span>` : ''}
 </button>
 `;
 }).join('');

 document.getElementById('desktop-nav-links').innerHTML = navHtml;
 document.getElementById('mobile-nav-links').innerHTML = navHtml;
 document.getElementById('brand-name').textContent = t('brand');
 document.getElementById('mobile-brand-title').textContent = t('brand');
 document.getElementById('sidebar-group-label').textContent = t('workspace');
 document.getElementById('sidebar-search-label').innerHTML = `<i data-lucide="search" class="w-3.5 h-3.5"></i> ${esc(t('globalSearch'))}`;
 document.getElementById('cmd-input').placeholder = t('cmdPlaceholder');

 // Footer controls: Language segmented toggle + Quick Color Swatches + Backup
 const footerHtml = `
 <div class="space-y-2">
 <div class="grid grid-cols-3 gap-1 p-0.5 rounded-md sh-muted border sh-border">
 ${[
 { id: 'zh-CN', label: '简' },
 { id: 'zh-TW', label: '繁' },
 { id: 'en', label: 'EN' }
 ].map(l => `
 <button type="button" data-action="set-lang" data-lang="${l.id}"
 class="h-6 rounded text-[11px] font-medium transition ${prefs.lang === l.id ? 'sh-pill-active' : 'sh-text-muted hover:opacity-80'}">${l.label}</button>
 `).join('')}
 </div>

 <div class="flex items-center justify-between px-1">
 <span class="text-[11px] sh-text-subtle">${esc(t('themeLabel'))}</span>
 <div class="flex items-center gap-1.5">
 ${ACCENT_THEMES.map(th => {
 const nameKey = prefs.lang === 'en' ? 'en' : prefs.lang === 'zh-TW' ? 'zhTW' : 'zhCN';
 const bg = prefs.mode === 'dark' ? th.darkBgSwatch : th.bgSwatch;
 return `
 <button type="button" data-action="set-accent" data-accent="${th.id}" title="${esc(th[nameKey])}"
 class="w-4 h-4 rounded-full transition flex items-center justify-center border sh-border ${prefs.accent === th.id ? 'ring-2 ring-offset-1 ring-current scale-110' : 'opacity-80 hover:opacity-100'}"
 style="background:linear-gradient(135deg, ${bg} 48%, ${th.swatch} 52%);color:${th.swatch}"></button>
 `;
 }).join('')}
 </div>
 </div>

 <button type="button" data-action="open-backup" class="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs sh-text-muted sh-hover-muted transition">
 <i data-lucide="hard-drive-download" class="w-3.5 h-3.5 sh-text-subtle"></i>
 <span>${esc(t('backup'))}</span>
 </button>
 </div>
 `;
 document.getElementById('desktop-footer-controls').innerHTML = footerHtml;
 document.getElementById('mobile-footer-controls').innerHTML = footerHtml;

 // Top Breadcrumb & Actions
 const activeNav = navItems.find(n => n.id === ui.activeTab) || navItems[0];
 const bc = document.getElementById('header-breadcrumb');
 const acts = document.getElementById('header-actions');
 if (bc) {
 bc.innerHTML = `
 <span class="sh-text-subtle text-xs">${esc(t('workspace'))}</span>
 <i data-lucide="chevron-right" class="w-3.5 h-3.5 sh-text-subtle "></i>
 <span class="font-medium text-xs">${esc(activeNav.label)}</span>
 `;
 }
 if (acts) {
 if (ui.activeTab === 'articles') {
 acts.innerHTML = `
 <button type="button" data-action="toggle-compat-matrix" class="h-8 px-3 rounded-md sh-btn-outline text-xs font-medium flex items-center gap-1.5">
 <i data-lucide="shield-check" class="w-3.5 h-3.5"></i> ${esc(t('platformCompat'))}
 </button>
 `;
 } else if (ui.activeTab === 'tasks') {
 acts.innerHTML = `
 <button type="button" data-action="expand-all-tasks" class="h-8 px-2.5 rounded-md sh-btn-outline text-xs">${esc(t('expandAll'))}</button>
 <button type="button" data-action="collapse-all-tasks" class="h-8 px-2.5 rounded-md sh-btn-outline text-xs">${esc(t('collapseAll'))}</button>
 <button type="button" data-action="open-task-modal" class="h-8 px-3 rounded-md sh-btn-primary text-xs font-medium flex items-center gap-1.5">
 <i data-lucide="plus" class="w-3.5 h-3.5"></i> ${esc(t('newRootTask'))}
 </button>
 `;
 } else {
 acts.innerHTML = `<span class="text-xs font-mono sh-text-subtle tabular-nums">${TODAY_STR}</span>`;
 }
 }
 }

 // ================= VIEW 1: TODAY FOCUS =================
 function renderTodayView() {
 const items = getTodayFocusItems();
 const pinned = items.filter(x => !x.node.done && x.node.focusToday);
 const dueSoonOnly = items.filter(x => !x.node.done && !x.node.focusToday);
 const doneToday = items.filter(x => x.node.done);
 const total = items.length;
 const pct = total ? Math.round((doneToday.length / total) * 100) : 0;

 const renderFocusRow = (item) => {
 const n = item.node;
 const dl = n.deadline ? getDeadlineBadge(n.deadline, n.done) : null;
 const art = n.linkedArticleId ? db.articles.find(a => a.id === n.linkedArticleId) : null;
 return `
 <div class="sh-card rounded-xl p-3.5 flex items-start justify-between gap-3 sh-border transition group">
 <div class="flex items-start gap-3 min-w-0 flex-1">
 <input type="checkbox" ${n.done ? 'checked' : ''} data-action="toggle-tree-node" data-id="${n.id}" class="mt-1 rounded w-4 h-4 shrink-0 cursor-pointer" />
 <div class="min-w-0 space-y-1">
 <div class="text-[11px] sh-text-subtle truncate">${esc(item.path.join(' / '))}</div>
 <div class="text-sm font-medium ${n.done ? 'line-through sh-text-subtle' : ''}">${esc(n.title)}</div>
 <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
 ${dl ? `<span class="text-[10px] px-1.5 py-0.5 rounded-md ${dl.cls}">${dl.text}</span>` : ''}
 ${art ? `
 <button type="button" data-action="open-article-reader" data-id="${art.id}" class="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md sh-primary-soft hover:opacity-80 transition max-w-xs truncate">
 <i data-lucide="file-text" class="w-3 h-3 shrink-0"></i>
 <span class="truncate">${esc(art.title)}</span>
 </button>
 ` : ''}
 </div>
 </div>
 </div>
 <div class="flex items-center gap-1 shrink-0">
 <button type="button" data-action="open-link-article-modal" data-id="${n.id}" class="h-7 w-7 rounded-md sh-hover-muted sh-text-subtle hover:sh-text-fg dark: flex items-center justify-center" title="${esc(t('linkArticle'))}">
 <i data-lucide="link-2" class="w-3.5 h-3.5"></i>
 </button>
 <button type="button" data-action="toggle-focus-today" data-id="${n.id}" class="h-7 w-7 rounded-md sh-hover-muted flex items-center justify-center ${n.focusToday ? 'sh-primary-text' : 'sh-text-subtle'}" title="${esc(n.focusToday ? t('removeFromToday') : t('pinToToday'))}">
 <i data-lucide="star" class="w-3.5 h-3.5 ${n.focusToday ? 'fill-current' : ''}"></i>
 </button>
 </div>
 </div>
 `;
 };

 return `
 <div class="space-y-6">
 <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
 <div>
 <h2 class="text-xl font-semibold tracking-tight">${esc(t('todayTitle'))}</h2>
 <p class="text-xs sh-text-muted mt-0.5">${esc(t('todaySub'))}</p>
 </div>
 <button type="button" data-action="switch-tab" data-tab="tasks" class="h-8 px-3 rounded-md sh-btn-outline text-xs font-medium flex items-center gap-1.5 self-start sm:self-auto">
 <i data-lucide="git-fork" class="w-3.5 h-3.5"></i> ${esc(t('goToTasks'))}
 </button>
 </div>

 <!-- Focus Progress Bar -->
 <div class="sh-card rounded-xl p-4 flex items-center gap-4">
 <div class="h-11 px-3.5 rounded-lg sh-primary-soft flex items-center justify-center font-mono font-semibold text-sm tabular-nums">${pct}%</div>
 <div class="flex-1 space-y-1.5">
 <div class="flex justify-between text-xs font-medium">
 <span>${TODAY_STR}</span>
 <span class="font-mono sh-text-muted tabular-nums">${doneToday.length} / ${total}</span>
 </div>
 <div class="h-2 rounded-full sh-muted overflow-hidden">
 <div class="h-full rounded-full sh-primary-bg transition-all duration-300" style="width:${pct}%"></div>
 </div>
 </div>
 </div>

 ${items.length === 0 ? `
 <div class="sh-card rounded-xl p-12 text-center space-y-3">
 <div class="text-xs sh-text-muted">${esc(t('todayEmpty'))}</div>
 <button type="button" data-action="switch-tab" data-tab="tasks" class="h-8 px-3.5 rounded-md sh-btn-primary text-xs font-medium">${esc(t('goToTasks'))}</button>
 </div>
 ` : `
 <div class="space-y-5">
 ${pinned.length ? `
 <div class="space-y-2.5">
 <div class="text-xs font-medium sh-text-muted flex items-center gap-1.5"><i data-lucide="star" class="w-3.5 h-3.5 sh-primary-text"></i> ${esc(t('todayFocusPinned'))} (${pinned.length})</div>
 <div class="space-y-2">${pinned.map(renderFocusRow).join('')}</div>
 </div>
 ` : ''}

 ${dueSoonOnly.length ? `
 <div class="space-y-2.5">
 <div class="text-xs font-medium sh-text-muted flex items-center gap-1.5"><i data-lucide="clock" class="w-3.5 h-3.5"></i> ${esc(t('todayDueSoon'))} (${dueSoonOnly.length})</div>
 <div class="space-y-2">${dueSoonOnly.map(renderFocusRow).join('')}</div>
 </div>
 ` : ''}

 ${doneToday.length ? `
 <div class="space-y-2.5 opacity-75">
 <div class="text-xs font-medium sh-text-subtle flex items-center gap-1.5"><i data-lucide="check-circle-2" class="w-3.5 h-3.5"></i> ${esc(t('todayCompleted'))} (${doneToday.length})</div>
 <div class="space-y-2">${doneToday.map(renderFocusRow).join('')}</div>
 </div>
 ` : ''}
 </div>
 `}
 </div>
 `;
 }

 // ================= VIEW 2: ARTICLES (CARDS + PLATFORM COMPAT + TASK LINKING) =================
 function renderArticles() {
 const allTags = Array.from(new Set(db.articles.flatMap(a => a.tags || [])));
 const filtered = db.articles.filter(a => {
 if (ui.articleFilter === 'starred' && !a.starred) return false;
 if (ui.articleFilter === 'unread' && !a.unread) return false;
 if (ui.articleTag !== 'all' && !(a.tags || []).includes(ui.articleTag)) return false;
 if (ui.articleSearch.trim()) {
 const q = ui.articleSearch.trim().toLowerCase();
 if (!(a.title + ' ' + a.content + ' ' + a.domain + ' ' + (a.platform || '')).toLowerCase().includes(q)) return false;
 }
 return true;
 });

 const detected = detectPlatform(ui.clipperUrl);

 return `
 <div class="space-y-5">
 <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div>
 <h2 class="text-xl font-semibold tracking-tight">${esc(t('articlesTitle'))}</h2>
 <p class="text-xs sh-text-muted mt-0.5">${esc(t('articlesSub'))}</p>
 </div>
 <button type="button" data-action="toggle-compat-matrix" class="lg:hidden h-8 px-3 rounded-md sh-btn-outline text-xs font-medium flex items-center gap-1.5 self-start">
 <i data-lucide="shield-check" class="w-3.5 h-3.5"></i> ${esc(t('platformCompat'))}
 </button>
 </div>

 <!-- Clipper -->
 <div class="sh-card rounded-xl p-4 space-y-3">
 <div class="flex flex-col sm:flex-row gap-2">
 <div class="relative flex-1">
 <i data-lucide="link" class="w-3.5 h-3.5 sh-text-subtle absolute left-3 top-1/2 -translate-y-1/2"></i>
 <input id="clipper-url-input" type="url" value="${esc(ui.clipperUrl)}" placeholder="${esc(t('clipPlaceholder'))}" class="w-full h-9 pl-8 pr-3 rounded-md sh-input text-xs" />
 </div>
 <button type="button" data-action="clip-url" ${ui.clipperLoading ? 'disabled' : ''} class="h-9 px-4 rounded-md sh-btn-primary text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-60">
 <i data-lucide="${ui.clipperLoading ? 'loader-2' : 'download-cloud'}" class="w-3.5 h-3.5 ${ui.clipperLoading ? 'animate-spin' : ''}"></i>
 <span>${esc(ui.clipperLoading ? t('clippingBtn') : t('clipBtn'))}</span>
 </button>
 <button type="button" data-action="toggle-manual-clip" class="h-9 px-3 rounded-md sh-btn-outline text-xs font-medium">${esc(t('manualImport'))}</button>
 </div>

 ${detected ? `
 <div class="p-3 rounded-lg sh-muted border sh-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs fade-in">
 <div class="space-y-0.5">
 <div class="flex items-center gap-2">
 <span class="font-semibold">${esc(detected.name)}</span>
 <span class="px-1.5 py-0.5 rounded text-[10px] font-medium ${detected.level === 'high' ? 'sh-primary-bg' : detected.level === 'medium' ? 'sh-card' : 'bg-red-50 text-red-600 border border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900'}">${esc(detected.levelText)}</span>
 </div>
 <div class="text-[11px] sh-text-muted">${esc(detected.crawlSupport)} · ${esc(detected.imageNote)}</div>
 </div>
 <span class="shrink-0 text-[11px] font-medium">${esc(detected.recommendation)}</span>
 </div>
 ` : `
 <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] sh-text-muted">
 <div class="flex flex-wrap items-center gap-1.5">
 <span>${esc(t('testPlatforms'))}</span>
 <button type="button" data-action="fill-demo-url" data-url="https://mp.weixin.qq.com/s/demo-knowledge-system" class="px-2 py-0.5 rounded-md sh-muted hover:sh-text-fg dark:">微信公众号</button>
 <button type="button" data-action="fill-demo-url" data-url="https://zhuanlan.zhihu.com/p/demo-reading-method" class="px-2 py-0.5 rounded-md sh-muted hover:sh-text-fg dark:">知乎专栏</button>
 <button type="button" data-action="fill-demo-url" data-url="https://www.xiaohongshu.com/explore/demo-desk-setup" class="px-2 py-0.5 rounded-md sh-muted hover:sh-text-fg dark:">小红书</button>
 <button type="button" data-action="fill-demo-url" data-url="https://sspai.com/post/demo-local-first" class="px-2 py-0.5 rounded-md sh-muted hover:sh-text-fg dark:">少数派</button>
 </div>
 <button type="button" data-action="toggle-compat-matrix" class="underline underline-offset-4 hover:sh-text-fg dark:">
 ${esc(ui.compatMatrixOpen ? t('hideMatrix') : t('viewMatrix'))}
 </button>
 </div>
 `}

 ${ui.clipperManualOpen ? `
 <div class="pt-3 border-t sh-border space-y-2.5 fade-in">
 <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
 <input id="manual-art-title" type="text" placeholder="Title *" class="h-9 px-3 rounded-md sh-input text-xs" />
 <input id="manual-art-img" type="url" placeholder="Cover Image URL (https://...)" class="h-9 px-3 rounded-md sh-input text-xs" />
 <input id="manual-art-tags" type="text" placeholder="Tags (comma separated)" class="h-9 px-3 rounded-md sh-input text-xs" />
 </div>
 <textarea id="manual-art-content" rows="4" placeholder="Paste article content (supports ![alt](img_url))..." class="w-full p-3 rounded-md sh-input text-xs"></textarea>
 <div class="flex justify-end gap-2">
 <button type="button" data-action="toggle-manual-clip" class="h-8 px-3 rounded-md sh-btn-outline text-xs">${esc(t('cancel'))}</button>
 <button type="button" data-action="save-manual-article" class="h-8 px-3.5 rounded-md sh-btn-primary text-xs font-medium">${esc(t('save'))}</button>
 </div>
 </div>
 ` : ''}
 </div>

 ${ui.compatMatrixOpen ? renderCompatibilityMatrix() : ''}

 <!-- Filter Bar -->
 <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div class="flex flex-wrap items-center gap-2">
 <div class="inline-flex rounded-lg sh-muted p-1 border sh-border">
 ${[{ id: 'all', label: t('filterAll') }, { id: 'starred', label: t('filterStarred') }, { id: 'unread', label: t('filterUnread') }].map(f => `
 <button type="button" data-action="set-article-filter" data-filter="${f.id}"
 class="h-7 px-2.5 rounded-md text-xs transition ${ui.articleFilter === f.id ? 'sh-pill-active font-medium' : 'sh-text-muted'}">${esc(f.label)}</button>
 `).join('')}
 </div>
 <div class="flex flex-wrap items-center gap-1">
 <button type="button" data-action="set-article-tag" data-tag="all" class="h-7 px-2 rounded-md text-xs ${ui.articleTag === 'all' ? 'sh-muted font-medium' : 'sh-text-muted'}">${esc(t('allTags'))}</button>
 ${allTags.slice(0, 6).map(tag => `
 <button type="button" data-action="set-article-tag" data-tag="${esc(tag)}" class="h-7 px-2 rounded-md text-xs ${ui.articleTag === tag ? 'sh-primary-bg font-medium' : 'sh-text-muted sh-hover-muted '}">#${esc(tag)}</button>
 `).join('')}
 </div>
 </div>
 <div class="relative w-full sm:w-56">
 <i data-lucide="search" class="w-3.5 h-3.5 sh-text-subtle absolute left-3 top-1/2 -translate-y-1/2"></i>
 <input id="article-search-input" type="text" value="${esc(ui.articleSearch)}" placeholder="${esc(t('searchArticles'))}" class="w-full h-9 pl-8 pr-3 rounded-md sh-input text-xs" />
 </div>
 </div>

 <!-- Card Grid -->
 ${filtered.length ? `
 <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
 ${filtered.map(a => {
 const imgs = Array.isArray(a.images) && a.images.length ? a.images : (a.coverImage ? [a.coverImage] : []);
 const cover = a.coverImage || imgs[0] || '';
 const excerpt = stripMarkdownForExcerpt(a.content).slice(0, 105);
 const linked = getLinkedTasksForArticle(a.id);
 return `
 <article class="sh-card rounded-xl overflow-hidden flex flex-col justify-between sh-border transition group">
 <div data-action="open-article-reader" data-id="${a.id}" class="cursor-pointer flex-1 flex flex-col">
 <div class="relative aspect-[16/9] sh-muted border-b sh-border overflow-hidden">
 ${cover ? `<img src="${esc(cover)}" alt="${esc(a.title)}" class="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300" />` : `<div class="w-full h-full flex items-center justify-center sh-text-subtle"><i data-lucide="file-text" class="w-8 h-8 opacity-40"></i></div>`}
 <div class="absolute top-2.5 left-2.5 flex items-center gap-1.5">
 <span class="px-2 py-0.5 rounded-md sh-header backdrop-blur text-[10px] font-medium border sh-border">${esc(a.platform || a.domain)}</span>
 ${a.unread ? `<span class="px-1.5 py-0.5 rounded-md sh-primary-bg text-[10px] font-medium">${esc(t('unreadBadge'))}</span>` : ''}
 </div>
 ${imgs.length > 0 ? `<span class="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur text-[10px] text-white font-mono flex items-center gap-1"><i data-lucide="image" class="w-3 h-3"></i> ${imgs.length} ${esc(t('imgCount'))}</span>` : ''}
 </div>
 <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
 <div class="space-y-1.5">
 <h3 class="font-semibold text-sm leading-snug tracking-tight line-clamp-2 group-hover:underline underline-offset-4">${highlightText(a.title, ui.articleSearch)}</h3>
 <p class="text-xs sh-text-muted leading-relaxed line-clamp-3">${highlightText(excerpt, ui.articleSearch)}</p>
 </div>
 <div class="flex flex-wrap items-center gap-1">
 ${linked.length ? `<span class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md sh-primary-soft font-medium"><i data-lucide="git-fork" class="w-2.5 h-2.5"></i> ${linked.length} ${esc(t('linkedTasksCount'))}</span>` : ''}
 ${(a.tags || []).slice(0, 3).map(tag => `<span class="text-[10px] px-1.5 py-0.5 rounded-md sh-muted sh-text-muted ">#${esc(tag)}</span>`).join('')}
 </div>
 </div>
 </div>
 <div class="px-4 py-2.5 border-t sh-border flex items-center justify-between text-[11px] sh-text-subtle">
 <span class="font-mono tabular-nums">${esc(a.savedAt)} · ${esc(a.readTime)}</span>
 <div class="flex items-center gap-0.5">
 <button type="button" data-action="open-send-to-task" data-id="${a.id}" class="h-7 w-7 rounded-md sh-hover-muted hover:sh-text-fg dark: flex items-center justify-center" title="${esc(t('sendToTask'))}">
 <i data-lucide="list-plus" class="w-3.5 h-3.5"></i>
 </button>
 <button type="button" data-action="toggle-article-star" data-id="${a.id}" class="h-7 w-7 rounded-md sh-hover-muted flex items-center justify-center ${a.starred ? 'sh-primary-text' : 'sh-text-subtle'}" title="${esc(t('filterStarred'))}">
 <i data-lucide="star" class="w-3.5 h-3.5 ${a.starred ? 'fill-current' : ''}"></i>
 </button>
 <button type="button" data-action="export-article-md" data-id="${a.id}" class="h-7 w-7 rounded-md sh-hover-muted flex items-center justify-center" title=".md">
 <i data-lucide="download" class="w-3.5 h-3.5"></i>
 </button>
 <button type="button" data-action="delete-article" data-id="${a.id}" class="h-7 w-7 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 flex items-center justify-center" title="Delete">
 <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
 </button>
 </div>
 </div>
 </article>
 `;
 }).join('')}
 </div>
 ` : `<div class="sh-card rounded-xl p-12 text-center text-xs sh-text-muted">${esc(t('noArticles'))}</div>`}
 </div>
 `;
 }

 function renderCompatibilityMatrix() {
 return `
 <div class="sh-card rounded-xl overflow-hidden fade-in">
 <div class="px-4 py-3 border-b sh-border flex items-center justify-between">
 <h3 class="text-sm font-semibold">${esc(t('matrixTitle'))}</h3>
 <button type="button" data-action="toggle-compat-matrix" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 <div class="overflow-x-auto">
 <table class="w-full text-left border-collapse text-xs">
 <thead>
 <tr class="border-b sh-border sh-muted sh-text-muted">
 <th class="py-2.5 px-4 font-medium">${esc(t('colPlatform'))}</th>
 <th class="py-2.5 px-3 font-medium">${esc(t('colLevel'))}</th>
 <th class="py-2.5 px-3 font-medium">${esc(t('colCrawl'))}</th>
 <th class="py-2.5 px-3 font-medium">${esc(t('colImage'))}</th>
 <th class="py-2.5 px-4 font-medium">${esc(t('colRec'))}</th>
 </tr>
 </thead>
 <tbody class="divide-y sh-border">
 ${PLATFORM_RULES.map(p => `
 <tr class="sh-hover-muted sh-hover-muted transition">
 <td class="py-2.5 px-4 font-medium whitespace-nowrap"><div>${esc(p.name)}</div><div class="text-[10px] font-mono sh-text-subtle">${esc(p.domain)}</div></td>
 <td class="py-2.5 px-3 whitespace-nowrap"><span class="px-2 py-0.5 rounded-md text-[10px] font-medium ${p.level === 'high' ? 'sh-primary-bg' : p.level === 'medium' ? 'border sh-border' : 'bg-red-50 text-red-600 border border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900'}">${esc(p.levelText)}</span></td>
 <td class="py-2.5 px-3 sh-text-muted max-w-xs">${esc(p.crawlSupport)}</td>
 <td class="py-2.5 px-3 sh-text-muted max-w-xs">${esc(p.imageNote)}</td>
 <td class="py-2.5 px-4 font-medium">${esc(p.recommendation)}</td>
 </tr>
 `).join('')}
 </tbody>
 </table>
 </div>
 </div>
 `;
 }

 function formatArticleBody(text, query) {
 return String(text || '').split(/\n\n+/).map(para => {
 const trimmed = para.trim();
 if (!trimmed) return '';
 const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
 if (imgMatch) return `<figure class="my-4"><img src="${esc(imgMatch[2])}" alt="${esc(imgMatch[1])}" /><figcaption class="text-[11px] sh-text-subtle text-center mt-1.5">${esc(imgMatch[1])}</figcaption></figure>`;
 if (trimmed.startsWith('>')) return `<blockquote>${highlightText(trimmed.replace(/^>\s*/, ''), query)}</blockquote>`;
 return `<p>${highlightText(trimmed, query).replace(/\n/g, '<br/>')}</p>`;
 }).join('');
 }

 function openArticleReaderModal(id) {
 const a = db.articles.find(x => x.id === id);
 if (!a) return;
 const imgs = Array.isArray(a.images) && a.images.length ? a.images : (a.coverImage ? [a.coverImage] : []);
 const linked = getLinkedTasksForArticle(a.id);
 const fontCls = ui.readerFontSize === 'sm' ? 'text-sm' : ui.readerFontSize === 'lg' ? 'text-base' : 'text-[15px]';
 openModal(`
 <div class="p-6 space-y-5">
 <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b sh-border">
 <div class="flex items-center gap-2 text-xs sh-text-muted">
 <span class="px-2 py-0.5 rounded-md sh-muted font-medium">${esc(a.platform || a.domain)}</span>
 <span class="font-mono tabular-nums">${esc(a.savedAt)}</span>
 </div>
 <div class="flex flex-wrap items-center gap-1">
 <button type="button" data-action="open-send-to-task" data-id="${a.id}" class="h-7 px-2.5 rounded-md sh-btn-primary text-xs font-medium flex items-center gap-1">
 <i data-lucide="list-plus" class="w-3 h-3"></i> ${esc(t('sendToTask'))}
 </button>
 <button type="button" data-action="cycle-reader-font" data-id="${a.id}" class="h-7 px-2 rounded-md sh-btn-outline text-xs">Aa</button>
 <button type="button" data-action="toggle-article-unread" data-id="${a.id}" class="h-7 px-2.5 rounded-md sh-btn-outline text-xs">${esc(a.unread ? t('markRead') : t('markUnread'))}</button>
 <button type="button" data-action="export-article-md" data-id="${a.id}" class="h-7 px-2.5 rounded-md sh-btn-outline text-xs flex items-center gap-1"><i data-lucide="download" class="w-3 h-3"></i> .md</button>
 <button type="button" data-action="close-modal" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 </div>

 <div class="space-y-2">
 <h3 class="text-xl font-semibold tracking-tight leading-snug">${esc(a.title)}</h3>
 <div class="flex flex-wrap items-center gap-1.5">
 ${(a.tags || []).map(tag => `<span class="text-[11px] px-2 py-0.5 rounded-md sh-muted sh-text-muted ">#${esc(tag)}</span>`).join('')}
 </div>
 </div>

 <!-- Bidirectional Linked Tasks Block -->
 <div class="p-3 rounded-lg sh-muted border sh-border space-y-2">
 <div class="flex items-center justify-between">
 <span class="text-[11px] font-medium sh-text-muted flex items-center gap-1.5"><i data-lucide="git-fork" class="w-3.5 h-3.5 sh-primary-text"></i> ${esc(t('linkedTasksHeader'))} (${linked.length})</span>
 <button type="button" data-action="open-send-to-task" data-id="${a.id}" class="text-[11px] sh-primary-text hover:underline">+ ${esc(t('sendToTask'))}</button>
 </div>
 ${linked.length ? `
 <div class="space-y-1">
 ${linked.map(item => `
 <button type="button" data-action="jump-task-node" data-id="${item.node.id}" class="w-full text-left px-2.5 py-1.5 rounded-md sh-card flex items-center justify-between gap-2 text-xs hover:opacity-90 transition">
 <span class="truncate ${item.node.done ? 'line-through sh-text-subtle' : ''}">${esc(item.node.title)}</span>
 <span class="text-[10px] sh-text-subtle shrink-0">${esc(item.path[0] || '')}</span>
 </button>
 `).join('')}
 </div>
 ` : `<div class="text-[11px] sh-text-subtle">${esc(t('noLinkedTasks'))}</div>`}
 </div>

 ${imgs.length > 0 ? `
 <div class="p-3 rounded-lg sh-muted space-y-2">
 <div class="text-[11px] font-medium sh-text-muted flex items-center gap-1.5"><i data-lucide="images" class="w-3.5 h-3.5"></i> ${esc(t('savedImages'))} (${imgs.length})</div>
 <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
 ${imgs.map(src => `<img src="${esc(src)}" alt="img" class="aspect-[16/10] w-full object-cover rounded-md border sh-border" />`).join('')}
 </div>
 </div>
 ` : ''}

 <div class="reader-prose sh-text-fg ${fontCls}">${formatArticleBody(a.content, '')}</div>

 <div class="pt-4 border-t sh-border space-y-2.5">
 <div class="text-xs font-medium sh-text-muted">${esc(t('highlights'))} (${(a.highlights || []).length})</div>
 ${(a.highlights || []).map((h, idx) => `
 <div class="p-3 rounded-lg sh-muted border-l-2 text-xs leading-relaxed flex items-start justify-between gap-2" style="border-left-color:var(--primary)">
 <span>${esc(h)}</span>
 <button type="button" data-action="remove-highlight" data-id="${a.id}" data-idx="${idx}" class="sh-text-subtle hover:text-red-600"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 `).join('')}
 <div class="flex gap-2">
 <input id="new-highlight-input" type="text" placeholder="${esc(t('addHighlightPlaceholder'))}" class="flex-1 h-8 px-3 rounded-md sh-input text-xs" />
 <button type="button" data-action="add-highlight" data-id="${a.id}" class="h-8 px-3 rounded-md sh-btn-primary text-xs font-medium">${esc(t('save'))}</button>
 </div>
 </div>
 </div>
 `);
 }

 // ================= VIEW 3: MULTI-LEVEL TASK TREE =================
 function renderTasks() {
 let totalLeaves = 0, doneLeaves = 0;
 db.tasks.forEach(root => {
 const st = calcNodeStats(root);
 totalLeaves += st.total; doneLeaves += st.done;
 });
 const overallPct = totalLeaves ? Math.round((doneLeaves / totalLeaves) * 100) : 0;

 let list = db.tasks.filter(root => {
 const st = calcNodeStats(root);
 if (ui.taskFilter === 'active') return !st.completed;
 if (ui.taskFilter === 'done') return st.completed;
 if (ui.taskFilter === 'soon') return !st.completed && daysDiffFromToday(root.deadline) <= 3;
 return true;
 });

 const prioRank = { high: 0, medium: 1, low: 2 };
 list.sort((a, b) => {
 if (ui.taskSort === 'priority') return (prioRank[a.priority] ?? 1) - (prioRank[b.priority] ?? 1);
 if (ui.taskSort === 'progress') return calcNodeStats(b).pct - calcNodeStats(a).pct;
 return (a.deadline || '9999').localeCompare(b.deadline || '9999');
 });

 const prioLabel = { high: t('prioHigh'), medium: t('prioMedium'), low: t('prioLow') };

 return `
 <div class="space-y-5">
 <div class="flex items-center justify-between gap-2">
 <div>
 <h2 class="text-xl font-semibold tracking-tight">${esc(t('tasksTitle'))}</h2>
 <p class="text-xs sh-text-muted mt-0.5">${esc(t('tasksSub'))}</p>
 </div>
 <button type="button" data-action="open-task-modal" class="lg:hidden h-8 px-3 rounded-md sh-btn-primary text-xs font-medium flex items-center gap-1 shrink-0">
 <i data-lucide="plus" class="w-3.5 h-3.5"></i> ${esc(t('newRootTask'))}
 </button>
 </div>

 <div class="sh-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <div class="flex items-center gap-3">
 <div class="h-10 px-3 rounded-lg sh-primary-soft flex items-center justify-center font-mono font-semibold text-sm tabular-nums">${overallPct}%</div>
 <div>
 <div class="text-xs font-medium">${esc(t('overallProgress'))}</div>
 <div class="text-[11px] sh-text-muted font-mono tabular-nums">${esc(t('leafProgressDesc')(doneLeaves, totalLeaves, db.tasks.length))}</div>
 </div>
 </div>
 <div class="flex flex-wrap items-center gap-2">
 <div class="inline-flex rounded-lg sh-muted p-1 border sh-border">
 ${[{ id: 'all', label: t('filterAll') }, { id: 'active', label: t('filterActive') }, { id: 'soon', label: t('filterSoon') }, { id: 'done', label: t('filterDone') }].map(f => `
 <button type="button" data-action="set-task-filter" data-filter="${f.id}"
 class="h-7 px-2.5 rounded-md text-xs transition ${ui.taskFilter === f.id ? 'sh-pill-active font-medium' : 'sh-text-muted'}">${esc(f.label)}</button>
 `).join('')}
 </div>
 <select id="task-sort-select" class="h-9 px-2.5 rounded-md sh-input text-xs">
 <option value="deadline" ${ui.taskSort === 'deadline' ? 'selected' : ''}>${esc(t('sortDeadline'))}</option>
 <option value="priority" ${ui.taskSort === 'priority' ? 'selected' : ''}>${esc(t('sortPriority'))}</option>
 <option value="progress" ${ui.taskSort === 'progress' ? 'selected' : ''}>${esc(t('sortProgress'))}</option>
 </select>
 </div>
 </div>

 <div class="space-y-4">
 ${list.length ? list.map(root => {
 const st = calcNodeStats(root);
 const dl = getDeadlineBadge(root.deadline, st.completed);
 const rootArt = root.linkedArticleId ? db.articles.find(a => a.id === root.linkedArticleId) : null;
 return `
 <section class="sh-card rounded-xl p-5 space-y-4 ${st.completed ? 'opacity-75' : ''}">
 <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
 <div class="flex items-start gap-2.5 min-w-0">
 <button type="button" data-action="toggle-expand" data-id="${root.id}" class="mt-0.5 h-6 w-6 rounded-md sh-hover-muted flex items-center justify-center sh-text-muted shrink-0">
 <i data-lucide="${root.expanded ? 'chevron-down' : 'chevron-right'}" class="w-4 h-4"></i>
 </button>
 <input type="checkbox" ${st.completed ? 'checked' : ''} data-action="toggle-tree-node" data-id="${root.id}" class="mt-1.5 rounded w-4 h-4 shrink-0 cursor-pointer" />
 <div class="min-w-0">
 <div class="flex flex-wrap items-center gap-1.5 mb-1">
 <span class="text-[10px] px-1.5 py-0.5 rounded-md border sh-border font-medium">${esc(prioLabel[root.priority] || prioLabel.medium)}</span>
 <span class="text-[10px] px-1.5 py-0.5 rounded-md sh-muted sh-text-muted">${esc(root.category || 'Project')}</span>
 ${dl ? `<span class="text-[10px] px-1.5 py-0.5 rounded-md ${dl.cls}">${dl.text}</span>` : ''}
 ${rootArt ? `<button type="button" data-action="open-article-reader" data-id="${rootArt.id}" class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md sh-primary-soft"><i data-lucide="file-text" class="w-2.5 h-2.5"></i> ${esc(rootArt.title.slice(0, 18))}</button>` : ''}
 </div>
 <h3 class="font-semibold text-base tracking-tight ${st.completed ? 'line-through sh-text-subtle' : ''}">${esc(root.title)}</h3>
 <div class="text-[11px] font-mono sh-text-subtle mt-0.5 tabular-nums">${esc(t('deadlineLabel'))}${esc(root.deadline || '-')}</div>
 </div>
 </div>
 <div class="flex items-center gap-1.5 shrink-0 pl-8 sm:pl-0">
 <button type="button" data-action="open-link-article-modal" data-id="${root.id}" class="h-7 px-2 rounded-md sh-btn-outline text-xs flex items-center gap-1" title="${esc(t('linkArticle'))}">
 <i data-lucide="link-2" class="w-3 h-3"></i>
 </button>
 <button type="button" data-action="open-add-subtask" data-id="${root.id}" class="h-7 px-2.5 rounded-md sh-btn-outline text-xs flex items-center gap-1">
 <i data-lucide="plus" class="w-3 h-3"></i> ${esc(t('addSubtask'))}
 </button>
 <button type="button" data-action="delete-tree-node" data-id="${root.id}" class="h-7 w-7 rounded-md sh-text-subtle hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 flex items-center justify-center">
 <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
 </button>
 </div>
 </div>

 <div class="pl-8 space-y-1.5">
 <div class="flex justify-between text-[11px] font-mono sh-text-muted tabular-nums">
 <span>${esc(t('recursiveProgress'))}</span>
 <span>${st.pct}% (${st.done}/${st.total})</span>
 </div>
 <div class="h-1.5 rounded-full sh-muted overflow-hidden">
 <div class="h-full rounded-full sh-primary-bg transition-all duration-300" style="width:${st.pct}%"></div>
 </div>
 </div>

 ${ui.addingSubtaskFor === root.id ? renderInlineSubtaskInput(root.id, 1) : ''}

 ${root.expanded && root.children && root.children.length ? `
 <div class="pl-4 sm:pl-7 space-y-1 border-l sh-border ml-3">
 ${root.children.map(ch => renderTaskNode(ch, 1)).join('')}
 </div>
 ` : ''}
 </section>
 `;
 }).join('') : `<div class="sh-card rounded-xl p-12 text-center text-xs sh-text-muted">${esc(t('noTasks'))}</div>`}
 </div>
 </div>
 `;
 }

 function renderTaskNode(node, depth) {
 const hasChildren = node.children && node.children.length > 0;
 const st = calcNodeStats(node);
 const dl = node.deadline ? getDeadlineBadge(node.deadline, st.completed) : null;
 const linkedArt = node.linkedArticleId ? db.articles.find(a => a.id === node.linkedArticleId) : null;

 return `
 <div class="space-y-1">
 <div class="group flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg sh-hover-muted/70 /50 transition">
 <div class="flex items-center gap-2 min-w-0 flex-1 flex-wrap sm:flex-nowrap">
 ${hasChildren ? `
 <button type="button" data-action="toggle-expand" data-id="${node.id}" class="h-5 w-5 rounded sh-hover-muted sh-hover-muted flex items-center justify-center sh-text-subtle shrink-0">
 <i data-lucide="${node.expanded ? 'chevron-down' : 'chevron-right'}" class="w-3.5 h-3.5"></i>
 </button>
 ` : `<span class="w-5 shrink-0 flex items-center justify-center sh-text-subtle ">·</span>`}

 <input type="checkbox" ${st.completed ? 'checked' : ''} data-action="toggle-tree-node" data-id="${node.id}" class="rounded w-3.5 h-3.5 shrink-0 cursor-pointer" />

 ${ui.editingTaskId === node.id ? `
 <div class="flex items-center gap-1.5 flex-1">
 <input id="edit-node-input-${node.id}" type="text" value="${esc(node.title)}" class="flex-1 h-7 px-2 rounded-md sh-input text-xs" />
 <button type="button" data-action="save-edit-node" data-id="${node.id}" class="h-7 px-2 rounded-md sh-btn-primary text-[11px]">${esc(t('save'))}</button>
 <button type="button" data-action="cancel-edit-node" class="h-7 px-2 rounded-md sh-btn-outline text-[11px]">${esc(t('cancel'))}</button>
 </div>
 ` : `
 <span class="text-xs sm:text-[13px] truncate ${st.completed ? 'line-through sh-text-subtle' : ''} ${hasChildren ? 'font-medium' : ''}">${esc(node.title)}</span>
 <span class="hidden md:inline-block text-[9px] font-mono px-1 rounded sh-muted sh-text-subtle shrink-0">L${depth + 1}</span>
 ${hasChildren ? `<span class="text-[10px] font-mono sh-text-subtle shrink-0 tabular-nums">${st.done}/${st.total} (${st.pct}%)</span>` : ''}
 ${dl ? `<span class="text-[10px] px-1.5 py-0.5 rounded-md shrink-0 ${dl.cls}">${dl.text}</span>` : ''}
 ${linkedArt ? `
 <button type="button" data-action="open-article-reader" data-id="${linkedArt.id}" class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md sh-primary-soft hover:opacity-80 transition shrink-0 max-w-[160px] truncate" title="${esc(linkedArt.title)}">
 <i data-lucide="file-text" class="w-2.5 h-2.5 shrink-0"></i>
 <span class="truncate">${esc(linkedArt.title)}</span>
 </button>
 ` : ''}
 `}
 </div>

 ${ui.editingTaskId !== node.id ? `
 <div class="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition shrink-0">
 ${!hasChildren ? `
 <button type="button" data-action="toggle-focus-today" data-id="${node.id}" class="h-6 w-6 rounded sh-hover-muted sh-hover-muted flex items-center justify-center ${node.focusToday ? 'sh-primary-text' : 'sh-text-subtle'}" title="${esc(node.focusToday ? t('removeFromToday') : t('pinToToday'))}">
 <i data-lucide="star" class="w-3 h-3 ${node.focusToday ? 'fill-current' : ''}"></i>
 </button>
 ` : ''}
 <button type="button" data-action="open-link-article-modal" data-id="${node.id}" class="h-6 w-6 rounded sh-hover-muted sh-hover-muted sh-text-subtle hover:sh-text-fg dark: flex items-center justify-center" title="${esc(t('linkArticle'))}">
 <i data-lucide="link-2" class="w-3 h-3"></i>
 </button>
 <button type="button" data-action="open-add-subtask" data-id="${node.id}" class="h-6 px-1.5 rounded sh-hover-muted sh-hover-muted text-[11px] sh-text-muted hover:sh-text-fg dark: flex items-center gap-0.5">
 <i data-lucide="plus" class="w-3 h-3"></i> ${esc(t('subItem'))}
 </button>
 <button type="button" data-action="start-edit-node" data-id="${node.id}" class="h-6 w-6 rounded sh-hover-muted sh-hover-muted sh-text-subtle flex items-center justify-center">
 <i data-lucide="pencil" class="w-3 h-3"></i>
 </button>
 <button type="button" data-action="delete-tree-node" data-id="${node.id}" class="h-6 w-6 rounded hover:bg-red-50 dark:hover:bg-red-950/40 sh-text-subtle hover:text-red-600 flex items-center justify-center">
 <i data-lucide="trash-2" class="w-3 h-3"></i>
 </button>
 </div>
 ` : ''}
 </div>

 ${ui.addingSubtaskFor === node.id ? renderInlineSubtaskInput(node.id, depth + 1) : ''}

 ${hasChildren && node.expanded ? `
 <div class="pl-4 sm:pl-6 ml-3.5 border-l sh-border space-y-1">
 ${node.children.map(ch => renderTaskNode(ch, depth + 1)).join('')}
 </div>
 ` : ''}
 </div>
 `;
 }

 function renderInlineSubtaskInput(parentId, depth) {
 return `
 <div class="ml-6 sm:ml-8 my-1.5 p-2.5 rounded-lg sh-muted border sh-border flex flex-wrap sm:flex-nowrap items-center gap-2 fade-in">
 <input id="inline-subtask-title-${parentId}" type="text" placeholder="L${depth + 1}..." class="flex-1 min-w-[160px] h-8 px-2.5 rounded-md sh-card text-xs focus:outline-none" />
 <input id="inline-subtask-date-${parentId}" type="date" class="h-8 px-2 rounded-md sh-card text-[11px] font-mono" />
 <button type="button" data-action="confirm-add-subtask" data-id="${parentId}" class="h-8 px-3 rounded-md sh-btn-primary text-xs font-medium">${esc(t('save'))}</button>
 <button type="button" data-action="cancel-add-subtask" class="h-8 px-2.5 rounded-md sh-btn-outline text-xs">${esc(t('cancel'))}</button>
 </div>
 `;
 }

 // ================= MODALS =================
 function openModal(html) {
 document.getElementById('modal-content').innerHTML = html;
 document.getElementById('modal-root').classList.remove('hidden');
 lucide.createIcons();
 }
 function closeModal() {
 document.getElementById('modal-root').classList.add('hidden');
 document.getElementById('modal-content').innerHTML = '';
 }

 function openSendToTaskModal(articleId) {
 const a = db.articles.find(x => x.id === articleId);
 if (!a) return;
 const allNodes = collectAllNodes(db.tasks);
 openModal(`
 <form id="send-to-task-form" class="p-6 space-y-4">
 <input type="hidden" name="articleId" value="${esc(a.id)}" />
 <div class="flex items-center justify-between pb-3 border-b sh-border">
 <h3 class="text-sm font-semibold">${esc(t('sendTaskModalTitle'))}</h3>
 <button type="button" data-action="close-modal" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 <div class="p-3 rounded-lg sh-muted text-xs flex items-center gap-2">
 <i data-lucide="file-text" class="w-4 h-4 sh-primary-text shrink-0"></i>
 <span class="truncate font-medium">${esc(a.title)}</span>
 </div>
 <div>
 <label class="block text-xs sh-text-muted mb-1">${esc(t('selectParentTask'))}</label>
 <select name="parentId" class="w-full h-9 px-2.5 rounded-md sh-input text-xs">
 ${allNodes.map(it => `<option value="${esc(it.node.id)}">${'— '.repeat(it.path.length)}${esc(it.node.title)}</option>`).join('')}
 </select>
 </div>
 <div>
 <label class="block text-xs sh-text-muted mb-1">${esc(t('newTaskTitleLabel'))}</label>
 <input name="title" required value="${esc('实践：' + a.title.slice(0, 32))}" class="w-full h-9 px-3 rounded-md sh-input text-xs" />
 </div>
 <div class="grid grid-cols-2 gap-3 items-center">
 <div>
 <label class="block text-xs sh-text-muted mb-1">${esc(t('optionalDeadline'))}</label>
 <input name="deadline" type="date" value="2026-12-30" class="w-full h-9 px-2.5 rounded-md sh-input text-xs font-mono" />
 </div>
 <label class="flex items-center gap-2 text-xs pt-5 cursor-pointer">
 <input type="checkbox" name="focusToday" checked class="rounded w-4 h-4" />
 <span>${esc(t('pinToToday'))}</span>
 </label>
 </div>
 <div class="flex justify-end gap-2 pt-2">
 <button type="button" data-action="close-modal" class="h-8 px-3.5 rounded-md sh-btn-outline text-xs">${esc(t('cancel'))}</button>
 <button type="submit" class="h-8 px-4 rounded-md sh-btn-primary text-xs font-medium">${esc(t('confirmCreate'))}</button>
 </div>
 </form>
 `);
 }

 function openLinkArticleModal(taskId) {
 const node = findNodeById(db.tasks, taskId);
 if (!node) return;
 openModal(`
 <div class="p-6 space-y-4">
 <div class="flex items-center justify-between pb-3 border-b sh-border">
 <h3 class="text-sm font-semibold">${esc(t('linkArticleModalTitle'))}</h3>
 <button type="button" data-action="close-modal" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 <div class="text-xs sh-text-muted truncate">${esc(node.title)}</div>
 <div class="space-y-1.5 max-h-72 overflow-y-auto custom-scroll">
 ${db.articles.map(a => {
 const isLinked = node.linkedArticleId === a.id;
 return `
 <button type="button" data-action="set-task-article-link" data-task-id="${node.id}" data-article-id="${isLinked ? '' : a.id}"
 class="w-full text-left p-3 rounded-lg border transition flex items-center justify-between gap-2 ${isLinked ? 'sh-primary-soft border-current' : 'sh-border sh-hover-muted sh-hover-muted'}">
 <div class="min-w-0">
 <div class="text-xs font-medium truncate">${esc(a.title)}</div>
 <div class="text-[11px] sh-text-subtle font-mono">${esc(a.platform || a.domain)} · ${esc(a.savedAt)}</div>
 </div>
 <span class="text-[11px] shrink-0 font-medium">${isLinked ? esc(t('unlinkArticle')) : esc(t('linkArticle'))}</span>
 </button>
 `;
 }).join('')}
 </div>
 </div>
 `);
 }

 function openThemeModal() {
 const nameKey = prefs.lang === 'en' ? 'en' : prefs.lang === 'zh-TW' ? 'zhTW' : 'zhCN';
 openModal(`
 <div class="p-6 space-y-5">
 <div class="flex items-center justify-between pb-3 border-b sh-border">
 <div>
 <h3 class="text-sm font-semibold">${esc(t('themeModalTitle'))}</h3>
 <p class="text-xs sh-text-muted mt-0.5">${esc(t('themeModalSub'))}</p>
 </div>
 <button type="button" data-action="close-modal" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>

 <div class="space-y-2">
 <div class="text-xs font-medium">${esc(t('appearanceMode'))}</div>
 <div class="grid grid-cols-2 gap-2.5">
 <button type="button" data-action="set-mode" data-mode="light" class="h-10 rounded-lg border flex items-center justify-center gap-2 text-xs font-medium ${prefs.mode === 'light' ? 'sh-primary-soft border-current' : 'sh-btn-outline'}">
 <i data-lucide="sun" class="w-4 h-4"></i> ${esc(t('modeLight'))}
 </button>
 <button type="button" data-action="set-mode" data-mode="dark" class="h-10 rounded-lg border flex items-center justify-center gap-2 text-xs font-medium ${prefs.mode === 'dark' ? 'sh-primary-soft border-current' : 'sh-btn-outline'}">
 <i data-lucide="moon" class="w-4 h-4"></i> ${esc(t('modeDark'))}
 </button>
 </div>
 </div>

 <div class="space-y-2">
 <div class="text-xs font-medium">${esc(t('accentColor'))}</div>
 <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
 ${ACCENT_THEMES.map(th => {
 const bg = prefs.mode === 'dark' ? th.darkBgSwatch : th.bgSwatch;
 return `
 <button type="button" data-action="set-accent" data-accent="${th.id}" class="h-11 px-3 rounded-lg border flex items-center gap-2.5 text-xs font-medium transition ${prefs.accent === th.id ? 'sh-primary-soft border-current' : 'sh-btn-outline'}">
 <span class="w-5 h-5 rounded-full shrink-0 border sh-border shadow-xs" style="background:linear-gradient(135deg, ${bg} 48%, ${th.swatch} 52%)"></span>
 <span>${esc(th[nameKey])}</span>
 </button>
 `;
 }).join('')}
 </div>
 </div>
 </div>
 `);
 }

 function openTaskModal() {
 openModal(`
 <form id="task-form" class="p-6 space-y-4">
 <div class="flex items-center justify-between pb-3 border-b sh-border">
 <h3 class="text-sm font-semibold">${esc(t('newRootTask'))}</h3>
 <button type="button" data-action="close-modal" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 <input name="title" required placeholder="Project / Root Task Title *" class="w-full h-9 px-3 rounded-md sh-input text-xs" />
 <div class="grid grid-cols-3 gap-2.5">
 <input name="deadline" type="date" required value="2027-01-10" class="h-9 px-2.5 rounded-md sh-input text-xs font-mono" />
 <select name="priority" class="h-9 px-2.5 rounded-md sh-input text-xs">
 <option value="high">${esc(t('prioHigh'))}</option>
 <option value="medium" selected>${esc(t('prioMedium'))}</option>
 <option value="low">${esc(t('prioLow'))}</option>
 </select>
 <input name="category" value="Project" class="h-9 px-2.5 rounded-md sh-input text-xs" />
 </div>
 <textarea name="steps" rows="5" required placeholder="Phase 1&#10; Subtask A&#10; Subtask B&#10;Phase 2" class="w-full p-3 rounded-md sh-input text-xs font-mono"></textarea>
 <div class="flex justify-end gap-2">
 <button type="button" data-action="close-modal" class="h-8 px-3.5 rounded-md sh-btn-outline text-xs">${esc(t('cancel'))}</button>
 <button type="submit" class="h-8 px-4 rounded-md sh-btn-primary text-xs font-medium">${esc(t('save'))}</button>
 </div>
 </form>
 `);
 }

 function openBackupModal() {
 openModal(`
 <div class="p-6 space-y-4">
 <div class="flex items-center justify-between pb-3 border-b sh-border">
 <h3 class="text-sm font-semibold">${esc(t('backupTitle'))}</h3>
 <button type="button" data-action="close-modal" class="h-7 w-7 rounded-md sh-btn-outline flex items-center justify-center"><i data-lucide="x" class="w-3.5 h-3.5"></i></button>
 </div>
 <p class="text-xs sh-text-muted leading-relaxed">${esc(t('backupSub'))}</p>
 <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <button type="button" data-action="export-json" class="p-4 rounded-lg sh-btn-outline text-left space-y-1">
 <div class="text-xs font-semibold flex items-center gap-1.5"><i data-lucide="download" class="w-3.5 h-3.5"></i> ${esc(t('exportJson'))}</div>
 </button>
 <label class="cursor-pointer p-4 rounded-lg sh-btn-outline text-left space-y-1 block">
 <div class="text-xs font-semibold flex items-center gap-1.5"><i data-lucide="upload" class="w-3.5 h-3.5"></i> ${esc(t('importJson'))}</div>
 <input type="file" id="import-json-file" accept=".json,application/json" class="hidden" />
 </label>
 </div>
 <div class="pt-3 border-t sh-border flex justify-end">
 <button type="button" data-action="reset-demo-data" class="h-7 px-3 rounded-md text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">${esc(t('resetDemo'))}</button>
 </div>
 </div>
 `);
 }

 // ================= CMD PALETTE =================
 function openCmd() {
 document.getElementById('cmd-root').classList.remove('hidden');
 const inp = document.getElementById('cmd-input');
 inp.value = ''; renderCmdResults(''); setTimeout(() => inp.focus(), 20);
 }
 function closeCmd() { document.getElementById('cmd-root').classList.add('hidden'); }

 function renderCmdResults(query) {
 const q = query.trim().toLowerCase();
 const items = [];
 db.articles.forEach(a => {
 if (!q || (a.title + a.content + (a.platform || '')).toLowerCase().includes(q)) {
 items.push({ type: t('navArticles'), title: a.title, sub: `${a.platform || a.domain} · ${a.savedAt}`, action: 'jump-article', id: a.id });
 }
 });
 collectAllNodes(db.tasks).forEach(it => {
 if (!q || it.node.title.toLowerCase().includes(q)) {
 items.push({ type: t('navTasks'), title: it.node.title, sub: it.path.join(' / ') || it.node.deadline || '', action: 'jump-task-node', id: it.node.id });
 }
 });
 const box = document.getElementById('cmd-results');
 if (!items.length) { box.innerHTML = `<div class="p-6 text-center text-xs sh-text-muted">No results</div>`; return; }
 box.innerHTML = items.slice(0, 12).map(it => `
 <button type="button" data-action="${it.action}" data-id="${it.id}" class="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-md sh-hover-muted text-left transition">
 <div class="min-w-0">
 <div class="text-xs font-medium truncate">${highlightText(it.title, query)}</div>
 <div class="text-[11px] sh-text-muted font-mono truncate">${esc(it.sub)}</div>
 </div>
 <span class="shrink-0 text-[10px] px-1.5 py-0.5 rounded sh-muted sh-text-muted">${esc(it.type)}</span>
 </button>
 `).join('');
 }

 // ================= WEB CLIPPER =================
 async function handleClipUrl() {
 const input = document.getElementById('clipper-url-input');
 const rawUrl = (input ? input.value : ui.clipperUrl).trim();
 if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) { showToast('Invalid https:// URL', 'error'); return; }
 if (DEMO_ARTICLES[rawUrl]) {
 const d = DEMO_ARTICLES[rawUrl];
 db.articles.unshift({ id: uid('a'), title: d.title, url: rawUrl, domain: d.domain, platform: d.platform, savedAt: TODAY_STR, readTime: '4 min', tags: d.tags, starred: false, unread: true, coverImage: d.coverImage, images: d.images, content: d.content, highlights: [] });
 ui.clipperUrl = ''; saveDB(); render(); showToast(`${d.platform} (${d.images.length} ${t('imgCount')})`); return;
 }
 const plat = detectPlatform(rawUrl);
 ui.clipperLoading = true; render();
 try {
 if (backendOnline) {
  try {
    const clipped = await clipArticleViaBackend(rawUrl);
    if (clipped) {
      db.articles.unshift(clipped);
      saveDB();
      ui.clipperLoading = false; ui.clipperUrl = '';
      showToast(`${clipped.platform} (${(clipped.images || []).length} ${t('imgCount')})`);
      render();
      return;
    }
  } catch (apiErr) {
    console.warn('[inkwell] backend clip fallback to jina:', apiErr?.message || apiErr);
  }
}
const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), 9000);
 const res = await fetch('https://r.jina.ai/' + rawUrl, { headers: { 'Accept': 'text/plain' }, signal: controller.signal });
 clearTimeout(timer);
 if (!res.ok) throw new Error('HTTP ' + res.status);
 const text = await res.text();
 const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
 const titleLine = lines.find(l => l.startsWith('Title:')) || lines[0] || rawUrl;
 const cleanTitle = titleLine.replace(/^Title:\s*/i, '').replace(/^#+\s*/, '').slice(0, 100);
 const bodyStart = text.indexOf('Markdown Content:');
 const bodyText = (bodyStart !== -1 ? text.slice(bodyStart + 17) : text).trim().slice(0, 7000);
 const crawledImages = extractMarkdownImages(bodyText).filter(u => /^https?:\/\//i.test(u));
 const domain = new URL(rawUrl).hostname.replace(/^www\./, '');
 db.articles.unshift({ id: uid('a'), title: cleanTitle || 'Untitled', url: rawUrl, domain, platform: plat ? plat.name : domain, savedAt: TODAY_STR, readTime: `${Math.max(1, Math.round(stripMarkdownForExcerpt(bodyText).length / 450))} min`, tags: [plat ? plat.name : 'Web'], starred: false, unread: true, coverImage: crawledImages[0] || '', images: crawledImages, content: bodyText, highlights: [] });
 ui.clipperUrl = ''; ui.clipperLoading = false; saveDB(); render(); showToast('Saved!');
 } catch (err) {
 ui.clipperLoading = false; ui.clipperManualOpen = true; render(); showToast('Opened manual import');
 }
 }

 function downloadFile(filename, content, mime) {
 const blob = new Blob([content], { type: mime });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
 setTimeout(() => URL.revokeObjectURL(url), 500);
 }

 // ================= RENDER LOOP =================
 function render() {
 applyAppearance();
 renderShell();
 const container = document.getElementById('view-container');
 if (ui.activeTab === 'today') container.innerHTML = renderTodayView();
 else if (ui.activeTab === 'articles') container.innerHTML = renderArticles();
 else container.innerHTML = renderTasks();
 bindInputs();
 lucide.createIcons();
 }

 function renderPreserveFocus(id, val) {
 render();
 const el = document.getElementById(id);
 if (el) { el.focus(); el.setSelectionRange(val.length, val.length); }
 }

 function bindInputs() {
 const clipInp = document.getElementById('clipper-url-input');
 if (clipInp) clipInp.addEventListener('input', (e) => { ui.clipperUrl = e.target.value; renderPreserveFocus('clipper-url-input', e.target.value); });
 const artSearch = document.getElementById('article-search-input');
 if (artSearch) artSearch.addEventListener('input', (e) => { ui.articleSearch = e.target.value; renderPreserveFocus('article-search-input', e.target.value); });
 const taskSort = document.getElementById('task-sort-select');
 if (taskSort) taskSort.addEventListener('change', (e) => { ui.taskSort = e.target.value; render(); });
 }

 // ================= EVENTS =================
 document.addEventListener('click', (e) => {
 const target = e.target.closest('[data-action]');
 if (!target) return;
 const action = target.dataset.action;

 if (action === 'switch-tab') { ui.activeTab = target.dataset.tab; ui.addingSubtaskFor = null; ui.editingTaskId = null; document.getElementById('mobile-nav-drawer').classList.add('hidden'); render(); }
 else if (action === 'set-lang') { prefs.lang = target.dataset.lang; savePrefs(); render(); }
 else if (action === 'set-accent') { prefs.accent = target.dataset.accent; savePrefs(); applyAppearance(); render(); if (!document.getElementById('modal-root').classList.contains('hidden')) openThemeModal(); }
 else if (action === 'set-mode') { prefs.mode = target.dataset.mode; savePrefs(); applyAppearance(); render(); openThemeModal(); }
 else if (action === 'toggle-theme') { prefs.mode = prefs.mode === 'dark' ? 'light' : 'dark'; savePrefs(); applyAppearance(); }
 else if (action === 'open-theme-modal') openThemeModal();
 else if (action === 'toggle-mobile-menu') document.getElementById('mobile-nav-drawer').classList.toggle('hidden');
 else if (action === 'close-mobile-menu') document.getElementById('mobile-nav-drawer').classList.add('hidden');
 else if (action === 'open-cmd') openCmd();
 else if (action === 'close-cmd') closeCmd();
 else if (action === 'close-modal') closeModal();
 else if (action === 'open-backup') { document.getElementById('mobile-nav-drawer').classList.add('hidden'); openBackupModal(); }
 else if (action === 'export-json') { downloadFile(`workspace-backup-${TODAY_STR}.json`, JSON.stringify(db, null, 2), 'application/json'); showToast('Exported JSON'); }
 else if (action === 'reset-demo-data') { db = JSON.parse(JSON.stringify(DEFAULT_DATA)); saveDB(); closeModal(); render(); showToast('Reset done'); }

 // Articles
 else if (action === 'toggle-compat-matrix') { ui.compatMatrixOpen = !ui.compatMatrixOpen; render(); }
 else if (action === 'clip-url') handleClipUrl();
 else if (action === 'fill-demo-url') { ui.clipperUrl = target.dataset.url; handleClipUrl(); }
 else if (action === 'toggle-manual-clip') { ui.clipperManualOpen = !ui.clipperManualOpen; render(); }
 else if (action === 'save-manual-article') {
 const title = (document.getElementById('manual-art-title')?.value || '').trim();
 const imgUrl = (document.getElementById('manual-art-img')?.value || '').trim();
 const content = (document.getElementById('manual-art-content')?.value || '').trim();
 const tags = (document.getElementById('manual-art-tags')?.value || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
 if (!title || !content) { showToast('Title & content required', 'error'); return; }
 const imgs = extractMarkdownImages(content);
 if (imgUrl && !imgs.includes(imgUrl)) imgs.unshift(imgUrl);
 db.articles.unshift({ id: uid('a'), title, url: ui.clipperUrl || 'local://manual', domain: 'Local', platform: 'Local', savedAt: TODAY_STR, readTime: `${Math.max(1, Math.round(content.length / 450))} min`, tags: tags.length ? tags : ['Manual'], starred: false, unread: true, coverImage: imgs[0] || '', images: imgs, content, highlights: [] });
 ui.clipperManualOpen = false; ui.clipperUrl = ''; saveDB(); render(); showToast('Saved!');
 } else if (action === 'set-article-filter') { ui.articleFilter = target.dataset.filter; render(); }
 else if (action === 'set-article-tag') { ui.articleTag = target.dataset.tag; render(); }
 else if (action === 'open-article-reader') openArticleReaderModal(target.dataset.id);
 else if (action === 'open-send-to-task') openSendToTaskModal(target.dataset.id);
 else if (action === 'cycle-reader-font') { ui.readerFontSize = ui.readerFontSize === 'sm' ? 'base' : ui.readerFontSize === 'base' ? 'lg' : 'sm'; openArticleReaderModal(target.dataset.id); }
 else if (action === 'toggle-article-star') { const a = db.articles.find(x => x.id === target.dataset.id); if (a) { a.starred = !a.starred; saveDB(); render(); } }
 else if (action === 'toggle-article-unread') { const a = db.articles.find(x => x.id === target.dataset.id); if (a) { a.unread = !a.unread; saveDB(); render(); openArticleReaderModal(a.id); } }
 else if (action === 'export-article-md') { const a = db.articles.find(x => x.id === target.dataset.id); if (a) { downloadFile(`${a.title.slice(0, 24)}.md`, `# ${a.title}\n\n${a.content}\n`, 'text/markdown;charset=utf-8'); showToast('Exported .md'); } }
 else if (action === 'delete-article') { db.articles = db.articles.filter(x => x.id !== target.dataset.id); saveDB(); closeModal(); render(); showToast('Deleted'); }
 else if (action === 'add-highlight') { const txt = (document.getElementById('new-highlight-input')?.value || '').trim(); const a = db.articles.find(x => x.id === target.dataset.id); if (a && txt) { if (!a.highlights) a.highlights = []; a.highlights.push(txt); saveDB(); openArticleReaderModal(a.id); } }
 else if (action === 'remove-highlight') { const a = db.articles.find(x => x.id === target.dataset.id); if (a && a.highlights) { a.highlights.splice(Number(target.dataset.idx), 1); saveDB(); openArticleReaderModal(a.id); } }

 // Tasks & Linking & Today Focus
 else if (action === 'set-task-filter') { ui.taskFilter = target.dataset.filter; render(); }
 else if (action === 'open-task-modal') openTaskModal();
 else if (action === 'expand-all-tasks') { setAllExpanded(db.tasks, true); saveDB(); render(); }
 else if (action === 'collapse-all-tasks') { setAllExpanded(db.tasks, false); saveDB(); render(); }
 else if (action === 'toggle-expand') { const n = findNodeById(db.tasks, target.dataset.id); if (n) { n.expanded = !n.expanded; saveDB(); render(); } }
 else if (action === 'toggle-focus-today') {
 const n = findNodeById(db.tasks, target.dataset.id);
 if (n) { n.focusToday = !n.focusToday; saveDB(); render(); showToast(n.focusToday ? t('pinToToday') : t('removeFromToday')); }
 } else if (action === 'open-link-article-modal') openLinkArticleModal(target.dataset.id);
 else if (action === 'set-task-article-link') {
 const n = findNodeById(db.tasks, target.dataset.taskId);
 if (n) { n.linkedArticleId = target.dataset.articleId || null; saveDB(); closeModal(); render(); showToast(n.linkedArticleId ? t('linkArticle') : t('unlinkArticle')); }
 } else if (action === 'open-add-subtask') {
 const n = findNodeById(db.tasks, target.dataset.id); if (n) n.expanded = true;
 ui.addingSubtaskFor = target.dataset.id; render();
 const inp = document.getElementById('inline-subtask-title-' + target.dataset.id); if (inp) inp.focus();
 } else if (action === 'cancel-add-subtask') { ui.addingSubtaskFor = null; render(); }
 else if (action === 'confirm-add-subtask') {
 const pid = target.dataset.id;
 const title = (document.getElementById('inline-subtask-title-' + pid)?.value || '').trim();
 const deadline = document.getElementById('inline-subtask-date-' + pid)?.value || '';
 const parent = findNodeById(db.tasks, pid);
 if (parent && title) {
 if (!parent.children) parent.children = [];
 parent.children.push({ id: uid('t'), title, deadline, done: false, focusToday: false, expanded: true, children: [] });
 parent.expanded = true; db.tasks.forEach(syncParentCompletion); ui.addingSubtaskFor = null; saveDB(); render();
 }
 } else if (action === 'start-edit-node') { ui.editingTaskId = target.dataset.id; render(); const inp = document.getElementById('edit-node-input-' + target.dataset.id); if (inp) inp.focus(); }
 else if (action === 'cancel-edit-node') { ui.editingTaskId = null; render(); }
 else if (action === 'save-edit-node') { const id = target.dataset.id; const val = (document.getElementById('edit-node-input-' + id)?.value || '').trim(); const n = findNodeById(db.tasks, id); if (n && val) { n.title = val; ui.editingTaskId = null; saveDB(); render(); } }
 else if (action === 'delete-tree-node') { deleteNodeById(db.tasks, target.dataset.id); db.tasks.forEach(syncParentCompletion); saveDB(); render(); }

 // Jumps
 else if (action === 'jump-article') { closeCmd(); ui.activeTab = 'articles'; render(); openArticleReaderModal(target.dataset.id); }
 else if (action === 'jump-task-node') { closeCmd(); closeModal(); ui.activeTab = 'tasks'; setAllExpanded(db.tasks, true); render(); }
 });

 document.addEventListener('change', (e) => {
 const target = e.target;
 if (target.dataset && target.dataset.action === 'toggle-tree-node') {
 const node = findNodeById(db.tasks, target.dataset.id);
 if (!node) return;
 const before = db.tasks.filter(x => calcNodeStats(x).completed).length;
 setSubtreeDone(node, target.checked);
 db.tasks.forEach(syncParentCompletion);
 const after = db.tasks.filter(x => calcNodeStats(x).completed).length;
 saveDB(); render();
 if (after > before && typeof confetti === 'function') confetti({ particleCount: 35, spread: 50, origin: { y: 0.7 } });
 } else if (target.id === 'import-json-file' && target.files && target.files[0]) {
 const reader = new FileReader();
 reader.onload = () => {
 try {
 const parsed = JSON.parse(reader.result);
 if (parsed && Array.isArray(parsed.articles) && Array.isArray(parsed.tasks)) { db = parsed; saveDB(); closeModal(); render(); showToast('Imported!'); }
 } catch (err) { showToast('Invalid JSON', 'error'); }
 };
 reader.readAsText(target.files[0]);
 }
 });

 document.addEventListener('submit', (e) => {
 if (e.target.id === 'task-form') {
 e.preventDefault();
 const fd = new FormData(e.target);
 db.tasks.unshift({ id: uid('t'), title: String(fd.get('title') || '').trim(), deadline: fd.get('deadline') || TODAY_STR, priority: fd.get('priority') || 'medium', category: String(fd.get('category') || 'Project').trim(), done: false, expanded: true, children: parseIndentedTasks(fd.get('steps')) });
 saveDB(); closeModal(); render();
 } else if (e.target.id === 'send-to-task-form') {
 e.preventDefault();
 const fd = new FormData(e.target);
 const parent = findNodeById(db.tasks, fd.get('parentId'));
 const title = String(fd.get('title') || '').trim();
 const articleId = fd.get('articleId');
 const deadline = fd.get('deadline') || '';
 const focusToday = fd.get('focusToday') === 'on';
 if (parent && title) {
 if (!parent.children) parent.children = [];
 parent.children.push({ id: uid('t'), title, deadline, done: false, focusToday, linkedArticleId: articleId, expanded: true, children: [] });
 parent.expanded = true;
 db.tasks.forEach(syncParentCompletion);
 saveDB(); closeModal(); render();
 showToast(t('confirmCreate'));
 }
 }
 });

 document.getElementById('cmd-input').addEventListener('input', (e) => renderCmdResults(e.target.value));
 document.addEventListener('keydown', (e) => {
 if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (document.getElementById('cmd-root').classList.contains('hidden')) openCmd(); else closeCmd(); }
 else if (e.key === 'Escape') { closeCmd(); closeModal(); }
 });

 render();

export async function initBackendSync() {
  backendOnline = await checkBackendHealth();
  if (!backendOnline) return;
  try {
    const remote = await fetchRemoteData();
    if (remote && (remote.articles?.length || remote.tasks?.length)) {
      db = remote;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch (e) { console.warn('[inkwell]', e?.message || e); }
      render();
    } else {
      await pushRemoteData(db);
    }
  } catch (err) {
    console.warn('[inkwell] backend hydration skipped:', err?.message || err);
  }
}
