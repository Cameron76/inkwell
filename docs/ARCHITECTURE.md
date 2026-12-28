# Inkwell KB Architecture & Code Audit

## Code Audit & Refactor Summary

| Check | Before | After |
|---|---|---|
| Hardcoded neutral colors (`zinc-*`) | 85+ instances bypassing Morandi palette | **0** (100% unified via semantic `.sh-text-fg` / `.sh-text-muted` / `.sh-text-subtle` / `.sh-hover-muted`) |
| Silent `catch {}` blocks | 4 | **0** (all logged with `console.warn`) |
| Frontend structure | Single 2,208-line HTML monolith | 6 focused ES modules: `config.js`, `i18n.js`, `tree.js`, `api.js`, `app.js`, `main.js` + `css/themes.css` |
| Backend integration | Disconnected | `app.js` auto-probes `/api/health`, hydrates/syncs `/api/data` (600ms debounce), and routes clipping through `/api/clip` first with schema parity |
| Image assets | Base64-inlined (435 KB HTML) | Optimized JPEG assets in `frontend/assets/images/` |
