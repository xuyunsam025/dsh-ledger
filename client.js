/* global window */
// Browser half. DSH serves this as a lazy module factory, not as a page entry.
window.__ModuleLoader__.load({
  id: '@shediaoguodaxia/dsh-ledger',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    const NS = 'ledger'
    const PANEL_ID = 'ledger'
    const OPEN_KEY = 'dsh-ledger:open'
    const VIEW_KEY = 'dsh-ledger:view'

    // Page variables are derived from the active DSH aliases, never from a
    // second theme. Existing alias updates keep the paper and ink in sync.
    const CSS = `
.ldg-root {
  --ldg-paper: color-mix(in srgb, var(--dsw-alias-bg-base) 96%, var(--dsw-alias-state-warn-primary) 4%);
  --ldg-paper-deep: color-mix(in srgb, var(--dsw-alias-bg-base) 93%, var(--dsw-alias-state-warn-primary) 7%);
  --ldg-column: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, var(--ldg-paper) 12%);
  --ldg-ink: var(--dsw-alias-label-primary);
  --ldg-muted: var(--dsw-alias-label-secondary);
  --ldg-line: var(--dsw-alias-border-l2);
  --ldg-accent: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 54%, var(--dsw-alias-label-primary) 46%);
  --ldg-accent-soft: color-mix(in srgb, var(--ldg-accent) 14%, var(--ldg-paper));
  box-sizing: border-box; height: 100%; min-height: 0; overflow: auto; color: var(--ldg-ink);
  background-color: var(--ldg-paper);
  background-image: radial-gradient(ellipse at 12% 0%, color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent), transparent 49%);
  font-family: var(--dsw-font-family, inherit); font-size: 14px; line-height: 1.65;
  container-type: inline-size;
}
.ldg-root *, .ldg-root *::before, .ldg-root *::after { box-sizing: border-box; }
.ldg-root :focus-visible { outline: 2px solid var(--ldg-accent); outline-offset: 3px; }
.ldg-sheet { max-width: 1100px; margin: 0 auto; padding: 32px 38px 36px; }
.ldg-masthead { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding-bottom: 22px; border-bottom: 1px solid var(--ldg-line); }
.ldg-identity { display: flex; align-items: center; gap: 14px; }
.ldg-bookmark { color: var(--ldg-accent); display: grid; place-items: center; }
.ldg-eyebrow { margin: 0; letter-spacing: .18em; font-size: 11px; font-weight: 600; color: var(--ldg-muted); }
.ldg-wordmark { margin: 1px 0 0; font-family: "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); font-weight: 600; font-size: 28px; line-height: 1.25; letter-spacing: .11em; }
.ldg-motto { margin: 0; color: var(--ldg-muted); font-family: "Kaiti SC", "STKaiti", "KaiTi", var(--dsw-font-family, serif); font-size: 14px; }
.ldg-masthead-rule { display: flex; align-items: center; gap: 8px; color: var(--ldg-accent); }
.ldg-masthead-rule span { width: 5px; height: 5px; border-radius: 99px; background: currentColor; }
.ldg-nav-wrap { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 18px 0 10px; }
.ldg-nav { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.ldg-tab { position: relative; appearance: none; border: 0; background: transparent; color: var(--ldg-muted); padding: 10px 16px 12px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: baseline; gap: 7px; font: inherit; font-weight: 500; transition: background .16s, color .16s; }
.ldg-tab:hover { color: var(--ldg-ink); background: var(--ldg-paper-deep); }
.ldg-tab[aria-selected="true"] { color: var(--ldg-ink); font-weight: 650; }
.ldg-tab[aria-selected="true"]::after { content: ""; position: absolute; left: 16px; right: 16px; bottom: 3px; height: 2px; border-radius: 2px; background: var(--ldg-accent); }
.ldg-tab-number { color: var(--ldg-muted); font: 10px/1.4 ui-monospace, Consolas, monospace; letter-spacing: .04em; }
.ldg-tab[aria-selected="true"] .ldg-tab-number { color: var(--ldg-accent); }
.ldg-saved { display: inline-flex; align-items: center; gap: 6px; color: var(--ldg-muted); font-size: 12px; white-space: nowrap; }
.ldg-saved::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: var(--ldg-accent); }
.ldg-today { margin: 0; padding: 0 0 12px 16px; color: var(--ldg-muted); font-family: "Kaiti SC", "STKaiti", "KaiTi", var(--dsw-font-family, serif); font-size: 13px; }
.ldg-stage { padding-top: 21px; }
.ldg-fade { animation: ldg-paper-in .22s ease-out both; }
@keyframes ldg-paper-in { from { opacity: .45; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .ldg-fade { animation: none; } .ldg-tab { transition: none; } }
.ldg-intro { margin: 5px 0 22px; }
.ldg-kicker { margin: 0 0 5px; color: var(--ldg-accent); letter-spacing: .14em; font-size: 11px; font-weight: 650; }
.ldg-heading { margin: 0; font-family: "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); font-size: 32px; line-height: 1.35; font-weight: 600; letter-spacing: .035em; }
.ldg-lede { max-width: 560px; margin: 8px 0 0; color: var(--ldg-muted); font-size: 13px; }
.ldg-rule { width: 36px; height: 2px; background: var(--ldg-accent); border-radius: 2px; margin: 20px 0 17px; }
.ldg-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(245px, 360px); gap: 24px; align-items: start; }
.ldg-stack { display: grid; gap: 20px; min-width: 0; }
.ldg-card { position: relative; padding: 25px 27px; border: 1px solid var(--ldg-line); border-radius: 8px; background: var(--ldg-column); }
.ldg-card::before { content: ""; position: absolute; left: 0; top: 13px; bottom: 13px; width: 3px; background: var(--ldg-accent); opacity: .58; border-radius: 0 3px 3px 0; }
.ldg-empty { text-align: center; padding: 44px 32px 39px; background: var(--ldg-paper-deep); }
.ldg-empty::before { display: none; }
.ldg-empty-mark { display: grid; place-items: center; width: 58px; height: 58px; margin: 0 auto 14px; border: 1px dashed var(--ldg-accent); border-radius: 50%; color: var(--ldg-accent); }
.ldg-empty-title { margin: 0; font: 600 21px/1.4 "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); }
.ldg-empty-text { max-width: 420px; margin: 8px auto 0; color: var(--ldg-muted); font-size: 13px; }
.ldg-card-title { margin: 0; font: 600 19px/1.5 "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); letter-spacing: .04em; }
.ldg-card-sub { margin: 4px 0 0; color: var(--ldg-muted); font-size: 12.5px; }
.ldg-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 15px; margin-bottom: 16px; }
.ldg-card-tag { padding: 3px 9px; border: 1px solid var(--ldg-line); border-radius: 4px; color: var(--ldg-muted); font-size: 11px; white-space: nowrap; }
.ldg-cat-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.ldg-cat-title { margin: 0 0 10px; font-size: 12px; color: var(--ldg-muted); letter-spacing: .08em; display: flex; align-items: center; justify-content: space-between; }
.ldg-cat-title span { letter-spacing: 0; font-size: 11px; font-weight: 400; }
.ldg-cats { display: grid; grid-template-columns: repeat(auto-fit, minmax(94px, 1fr)); gap: 7px; list-style: none; padding: 0; margin: 0; }
.ldg-cats li { display: flex; align-items: center; gap: 7px; border: 1px solid var(--ldg-line); border-radius: 5px; padding: 6px 8px; background: var(--ldg-column); font-size: 12px; min-width: 0; }
.ldg-cat-dot { flex: none; display: grid; place-items: center; width: 23px; height: 23px; border-radius: 50%; background: var(--ldg-accent-soft); }
.ldg-cat-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ldg-loading { color: var(--ldg-muted); font-size: 12px; padding: 5px 0; }
.ldg-foot { margin-top: 26px; padding-top: 13px; border-top: 1px solid var(--ldg-line); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; color: var(--ldg-muted); font-size: 11.5px; }
.ldg-foot-note { display: inline-flex; gap: 7px; align-items: center; }
.ldg-foot-dot { display: inline-block; width: 4px; height: 4px; background: var(--ldg-accent); border-radius: 50%; }
.ldg-api-msg { color: var(--ldg-accent); margin: 14px 0 0; font-size: 12px; }
.ldg-form-card { padding-top: 24px; }
.ldg-type-switch { display: inline-flex; padding: 3px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper-deep); }
.ldg-type-btn { appearance: none; border: 0; background: transparent; color: var(--ldg-muted); padding: 5px 14px; border-radius: 5px; cursor: pointer; font: inherit; font-size: 13px; }
.ldg-type-btn[aria-pressed="true"] { background: var(--ldg-accent-soft); color: var(--ldg-ink); font-weight: 600; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ldg-accent) 35%, transparent); }
.ldg-amount-wrap { display: flex; align-items: baseline; gap: 9px; padding: 8px 14px 10px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper); }
.ldg-amount-wrap:focus-within { border-color: var(--ldg-accent); }
.ldg-currency { font: 600 24px/1.2 "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); color: var(--ldg-accent); }
.ldg-amount { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ldg-ink); font: 600 34px/1.25 ui-monospace, "SF Mono", Consolas, monospace; }
.ldg-amount::placeholder { color: color-mix(in srgb, var(--ldg-muted) 55%, transparent); }
.ldg-fieldset { border: 0; margin: 18px 0 0; padding: 0; }
.ldg-picker-legend { padding: 0; margin-bottom: 9px; font-size: 12px; color: var(--ldg-muted); letter-spacing: .06em; }
.ldg-pick-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(86px, 1fr)); gap: 8px; }
.ldg-pick { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 6px 8px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper); color: var(--ldg-ink); cursor: pointer; font: inherit; font-size: 12.5px; transition: border-color .15s, background .15s; }
.ldg-pick:hover { border-color: var(--ldg-accent); }
.ldg-pick[aria-pressed="true"] { border-color: var(--ldg-accent); background: var(--ldg-accent-soft); font-weight: 600; }
.ldg-pick[aria-pressed="true"]::after { content: ""; position: absolute; top: 5px; right: 5px; width: 5px; height: 5px; border-radius: 50%; background: var(--ldg-accent); }
.ldg-pick-dot { flex: none; width: 22px; height: 22px; border-radius: 50%; background: var(--ldg-pick-color); display: grid; place-items: center; }
.ldg-pick-dot { color: var(--ldg-paper); }
.ldg-quick-cat-add { margin-top: 10px; display: grid; gap: 8px; justify-items: start; }
.ldg-quick-cat-add .ldg-cat-form { width: 100%; }
.ldg-more { margin-top: 16px; border-top: 1px dashed var(--ldg-line); padding-top: 12px; }
.ldg-more-toggle { appearance: none; border: 0; background: transparent; color: var(--ldg-accent); padding: 2px 0; cursor: pointer; font: inherit; font-size: 12.5px; }
.ldg-more-toggle:hover { text-decoration: underline; }
.ldg-more-body { display: grid; grid-template-columns: minmax(190px, 230px) minmax(0, 1fr); gap: 14px; margin-top: 12px; }
.ldg-field { display: grid; gap: 5px; font-size: 12px; color: var(--ldg-muted); }
.ldg-input { width: 100%; padding: 8px 10px; border: 1px solid var(--ldg-line); border-radius: 6px; background: var(--ldg-paper); color: var(--ldg-ink); font: inherit; font-size: 13px; }
.ldg-input:focus-visible { border-color: var(--ldg-accent); }
.ldg-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.ldg-form-actions { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 18px; }
.ldg-submit { appearance: none; border: 0; border-radius: 6px; padding: 10px 28px; background: var(--ldg-accent); color: var(--dsw-alias-bg-base); font: inherit; font-weight: 600; cursor: pointer; }
.ldg-submit:hover:not(:disabled) { filter: brightness(1.06); }
.ldg-submit:disabled { opacity: .6; cursor: wait; }
.ldg-form-error { margin: 0; color: var(--dsw-alias-state-error-primary, #b3453c); font-size: 12.5px; }
.ldg-form-saved { margin: 0; color: var(--ldg-accent); font-size: 12.5px; }
.ldg-summary-figure { margin: 2px 0 4px; font: 600 34px/1.3 ui-monospace, "SF Mono", Consolas, monospace; color: var(--ldg-ink); }
.ldg-summary-meta { display: flex; gap: 16px; flex-wrap: wrap; color: var(--ldg-muted); font-size: 12px; }
.ldg-recent-list { list-style: none; padding: 0; margin: 0; }
.ldg-recent-item { display: flex; align-items: center; gap: 11px; padding: 10px 0; border-bottom: 1px dashed var(--ldg-line); }
.ldg-recent-item:last-child { border-bottom: 0; }
.ldg-recent-main { flex: 1; min-width: 0; }
.ldg-recent-title { display: flex; align-items: center; gap: 7px; font-size: 13px; }
.ldg-recent-note { color: var(--ldg-muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ldg-recent-time { color: var(--ldg-muted); font-size: 11.5px; font-family: ui-monospace, Consolas, monospace; }
.ldg-recent-amount { font: 600 14px/1.4 ui-monospace, Consolas, monospace; white-space: nowrap; }
.ldg-recent-amount.income { color: var(--ldg-accent); }
.ldg-details-head { flex-wrap: wrap; }
.ldg-month-nav { display: inline-flex; align-items: center; gap: 6px; }
.ldg-month-btn { appearance: none; width: 30px; height: 30px; padding: 0; border: 1px solid var(--ldg-line); border-radius: 6px; background: var(--ldg-paper); color: var(--ldg-ink); cursor: pointer; font: 600 18px/1 inherit; display: grid; place-items: center; }
.ldg-month-btn:hover:not(:disabled) { border-color: var(--ldg-accent); color: var(--ldg-accent); }
.ldg-month-btn:disabled { opacity: .4; cursor: default; }
.ldg-month-input { width: 148px; padding: 5px 8px; font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
.ldg-details-sums { display: flex; gap: 22px; flex-wrap: wrap; padding: 10px 0 15px; border-bottom: 1px dashed var(--ldg-line); font-size: 12.5px; color: var(--ldg-muted); }
.ldg-details-sums span { font-family: ui-monospace, Consolas, monospace; }
.ldg-filter-wrap { padding: 15px 0 18px; }
.ldg-filter-list { display: flex; flex-wrap: wrap; gap: 7px; }
.ldg-filter-groups { display: grid; gap: 10px; margin-top: 11px; padding-top: 11px; border-top: 1px dashed var(--ldg-line); }
.ldg-filter-group-label { display: block; margin-bottom: 6px; color: var(--ldg-muted); font-size: 11px; letter-spacing: .08em; }
.ldg-filter { appearance: none; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 5px; border: 1px solid var(--ldg-line); border-radius: 99px; background: var(--ldg-paper); color: var(--ldg-ink); cursor: pointer; font: inherit; font-size: 12px; }
.ldg-filter:hover { border-color: var(--ldg-accent); }
.ldg-filter[aria-pressed="true"] { border-color: var(--ldg-accent); background: var(--ldg-accent-soft); font-weight: 600; }
.ldg-detail-empty { text-align: center; padding: 28px 16px 22px; background: var(--ldg-paper-deep); border: 1px dashed var(--ldg-line); border-radius: 7px; }
.ldg-days { display: grid; gap: 20px; }
.ldg-day { border-top: 1px solid var(--ldg-line); padding-top: 12px; }
.ldg-day:first-child { border-top: 0; padding-top: 0; }
.ldg-day-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 8px; }
.ldg-day-title { margin: 0; font: 600 16px/1.4 "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); letter-spacing: .04em; }
.ldg-day-subtotals { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; font-family: ui-monospace, Consolas, monospace; color: var(--ldg-muted); }
.ldg-day-income { color: var(--ldg-accent); }
.ldg-row-actions { display: inline-flex; gap: 5px; margin-left: 10px; vertical-align: middle; }
.ldg-row-btn { appearance: none; border: 1px solid var(--ldg-line); border-radius: 5px; background: var(--ldg-paper); color: var(--ldg-muted); padding: 1px 7px; font: inherit; font-size: 11px; cursor: pointer; }
.ldg-row-btn:hover { border-color: var(--ldg-accent); color: var(--ldg-accent); }
.ldg-row-btn.danger:hover { border-color: var(--ldg-accent); color: var(--ldg-accent); }
.ldg-edit-panel { margin: 8px 0 10px; padding: 14px 16px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper-deep); }
.ldg-edit-type, .ldg-edit-cats { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 10px; }
.ldg-edit-cats { max-height: 128px; overflow: auto; }
.ldg-edit-btn { appearance: none; display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px 3px 5px; border: 1px solid var(--ldg-line); border-radius: 99px; background: var(--ldg-paper); color: var(--ldg-ink); font: inherit; font-size: 12px; cursor: pointer; }
.ldg-edit-btn[aria-pressed="true"] { border-color: var(--ldg-accent); background: var(--ldg-accent-soft); font-weight: 600; }
.ldg-edit-fields { display: grid; grid-template-columns: minmax(150px, 1fr) minmax(200px, 1.4fr); gap: 10px; margin-bottom: 10px; }
.ldg-edit-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.ldg-undo-bar { position: sticky; bottom: 12px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border: 1px solid var(--ldg-accent); border-radius: 8px; background: var(--ldg-paper-deep); box-shadow: 0 4px 16px rgba(0, 0, 0, .08); }
.ldg-undo-bar-note { color: var(--ldg-muted); font-size: 12px; }
.ldg-cat-manage { margin-top: 14px; }
.ldg-cat-entry { border-bottom: 1px dashed var(--ldg-line); }
.ldg-cat-entry:last-child { border-bottom: 0; }
.ldg-cat-row { border-bottom: 0; padding: 9px 0; }
.ldg-cat-row-name { flex: 1; min-width: 0; font-size: 13px; display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.ldg-cat-badge { padding: 1px 6px; border: 1px solid var(--ldg-line); border-radius: 99px; color: var(--ldg-muted); font-size: 10.5px; }
.ldg-cat-usage { color: var(--ldg-muted); font-size: 11.5px; }
.ldg-cat-form { margin: 4px 0 10px; padding: 12px 14px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper-deep); display: grid; gap: 10px; }
.ldg-cat-form-title { margin: 0; font-size: 12px; color: var(--ldg-muted); letter-spacing: .04em; }
.ldg-cat-picker-label { display: block; margin: 0 0 5px; font-size: 11.5px; color: var(--ldg-muted); }
.ldg-icon-picks, .ldg-color-picks { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ldg-icon-pick { appearance: none; padding: 2px; border: 2px solid transparent; border-radius: 50%; background: transparent; cursor: pointer; line-height: 0; }
.ldg-icon-pick[aria-pressed="true"] { border-color: var(--ldg-accent); }
.ldg-color-pick { appearance: none; width: 22px; height: 22px; padding: 0; border-radius: 50%; border: 2px solid transparent; background: var(--ldg-swatch); cursor: pointer; }
.ldg-color-pick[aria-pressed="true"] { border-color: var(--ldg-accent); box-shadow: inset 0 0 0 2px var(--ldg-paper); }
.ldg-color-custom { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--ldg-muted); }
.ldg-color-custom input[type="color"] { width: 34px; height: 24px; padding: 0; border: 1px solid var(--ldg-line); border-radius: 5px; background: var(--ldg-paper); cursor: pointer; }
.ldg-cat-form-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ldg-cat-confirm { margin: 4px 0 10px; padding: 10px 12px; border: 1px solid var(--ldg-accent); border-radius: 7px; background: var(--ldg-paper); display: grid; gap: 8px; font-size: 12.5px; }
.ldg-cat-confirm p { margin: 0; }
.ldg-cat-confirm-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.ldg-cat-add { margin-top: 12px; display: grid; gap: 8px; justify-items: start; }
.ldg-cat-notice { margin: 10px 0 0; }
.ldg-submit-small { padding: 7px 16px; font-size: 12.5px; }
.ldg-backup-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.ldg-backup-option { display: grid; gap: 6px; align-content: start; padding: 14px 16px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper); }
.ldg-backup-option-title { margin: 0; font: 600 14px/1.45 var(--dsw-font-family, inherit); letter-spacing: .02em; }
.ldg-backup-option-text { margin: 0; color: var(--ldg-muted); font-size: 12px; line-height: 1.6; }
.ldg-backup-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.ldg-backup-notices { display: grid; gap: 5px; margin-top: 12px; }
.ldg-restore { display: grid; gap: 8px; }
.ldg-file-label { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 12.5px; font-weight: 600; color: var(--ldg-ink); }
.ldg-file-input { max-width: 100%; font: inherit; font-size: 12px; color: var(--ldg-muted); }
.ldg-field-hint { margin: 0; color: var(--ldg-muted); font-size: 11.5px; }
.ldg-preview { display: grid; gap: 10px; margin-top: 4px; padding: 14px 16px; border: 1px solid var(--ldg-accent); border-radius: 7px; background: var(--ldg-paper); }
.ldg-preview-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.ldg-preview-title { margin: 0; font: 600 15px/1.45 "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); }
.ldg-preview-meta { margin: 0; color: var(--ldg-muted); font-size: 11.5px; overflow-wrap: anywhere; }
.ldg-preview-stats { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12.5px; }
.ldg-preview-stats [data-preview-total="expense"] { font-weight: 600; }
.ldg-preview-currency { margin: 0; color: var(--ldg-muted); font-size: 11.5px; }
.ldg-preview-label { display: block; margin-bottom: 5px; color: var(--ldg-muted); font-size: 11px; letter-spacing: .08em; }
.ldg-preview-cats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 10px 0; border-top: 1px dashed var(--ldg-line); border-bottom: 1px dashed var(--ldg-line); }
.ldg-preview-cat-list { display: flex; flex-wrap: wrap; gap: 5px 8px; list-style: none; margin: 0; padding: 0; font-size: 12px; }
.ldg-preview-cat-list li { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.ldg-preview-scroll { max-height: 250px; overflow: auto; padding-right: 4px; }
.ldg-preview-empty { margin: 0; color: var(--ldg-muted); font-size: 12.5px; }
.ldg-preview-warning { margin: 0; padding: 8px 10px; border-radius: 5px; background: var(--ldg-accent-soft); font-size: 12px; color: var(--ldg-ink); }
.ldg-preview-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ldg-snapshot-empty { margin: 0; padding: 16px 18px; border: 1px dashed var(--ldg-line); border-radius: 7px; background: var(--ldg-paper-deep); color: var(--ldg-muted); font-size: 12.5px; }
.ldg-snapshot-body { display: grid; gap: 6px; }
.ldg-snapshot-meta { margin: 0; font-size: 12.5px; color: var(--ldg-ink); }
.ldg-snapshot-meta + .ldg-snapshot-meta { color: var(--ldg-muted); font-size: 12px; }
.ldg-snapshot-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
.ldg-snapshot-body + .ldg-cat-confirm, .ldg-snapshot-body ~ .ldg-preview { margin-top: 10px; }
.ldg-stats-hero { display: grid; gap: 16px; }
.ldg-stats-hero .ldg-card-head { margin-bottom: 0; }
.ldg-stats-totals { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: 12px; }
.ldg-stats-total { display: grid; gap: 3px; min-width: 0; padding: 15px 17px 14px; border: 1px solid var(--ldg-line); border-radius: 7px; background: var(--ldg-paper); }
.ldg-stats-total[data-stats-total="expense"] { border-color: color-mix(in srgb, var(--ldg-accent) 45%, var(--ldg-line)); background: var(--ldg-accent-soft); }
.ldg-stats-total-label { color: var(--ldg-muted); font-size: 12px; letter-spacing: .04em; }
.ldg-stats-total[data-stats-total="expense"] .ldg-stats-total-label { color: var(--ldg-accent); font-weight: 600; }
.ldg-stats-total-figure { font: 600 34px/1.25 ui-monospace, "SF Mono", Consolas, monospace; letter-spacing: -.02em; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ldg-stats-total[data-stats-total="expense"] .ldg-stats-total-figure { font-size: 40px; }
.ldg-stats-total-meta { color: var(--ldg-muted); font-size: 12px; }
.ldg-stats-note { margin: 0; color: var(--ldg-muted); font-size: 12px; }
.ldg-stats-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.ldg-stats-toolbar-title { margin: 0; font: 600 15px/1.4 "Songti SC", "STSong", "SimSun", var(--dsw-font-family, serif); letter-spacing: .04em; }
.ldg-stats-charts { display: grid; gap: 20px; min-width: 0; }
.ldg-stats-grid { display: grid; grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr); gap: 20px; align-items: start; min-width: 0; }
.ldg-stats-grid .ldg-stats-card { min-width: 0; padding: 20px 20px 19px; }
.ldg-share-bar { display: flex; height: 18px; margin: 13px 0; border: 1px solid var(--ldg-line); border-radius: 99px; overflow: hidden; background: var(--ldg-paper-deep); }
.ldg-share-seg { flex: 0 1 0; min-width: 3px; box-shadow: inset -1px 0 0 var(--ldg-paper); }
.ldg-share-legend { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ldg-share-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; font-size: 12.5px; }
.ldg-share-name { display: inline-flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ldg-share-value { color: var(--ldg-muted); font: 11.5px/1.4 ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ldg-rank-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 11px; }
.ldg-rank-item { display: grid; grid-template-columns: 20px 20px minmax(0, 1fr) auto; align-items: center; gap: 8px; }
.ldg-rank-no { color: var(--ldg-muted); font: 600 11px/1 ui-monospace, Consolas, monospace; text-align: center; }
.ldg-rank-item:first-child .ldg-rank-no { color: var(--ldg-accent); }
.ldg-rank-main { min-width: 0; display: grid; gap: 5px; }
.ldg-rank-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; min-width: 0; }
.ldg-rank-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.ldg-rank-meta { flex: none; color: var(--ldg-muted); font: 11px/1.3 ui-monospace, Consolas, monospace; white-space: nowrap; }
.ldg-rank-track { height: 6px; border-radius: 99px; overflow: hidden; background: var(--ldg-paper-deep); }
.ldg-rank-fill { display: block; height: 100%; border-radius: 99px; opacity: .86; }
.ldg-rank-amount { font: 600 13px/1.4 ui-monospace, Consolas, monospace; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ldg-trend-chart { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; margin-top: 14px; }
.ldg-trend-scale { display: flex; flex-direction: column; justify-content: space-between; padding-bottom: 22px; color: var(--ldg-muted); font: 10px/1.2 ui-monospace, Consolas, monospace; text-align: right; white-space: nowrap; }
.ldg-trend-plot { display: grid; grid-template-columns: repeat(var(--ldg-trend-days, 31), minmax(0, 1fr)); gap: 2px; align-items: end; min-width: 0; }
.ldg-trend-col { display: grid; grid-template-rows: 142px 17px; gap: 4px; align-items: end; min-width: 0; }
.ldg-trend-slot { display: flex; align-items: flex-end; justify-content: center; height: 142px; border-bottom: 1px solid var(--ldg-line); background-image: linear-gradient(to top, color-mix(in srgb, var(--ldg-line) 55%, transparent) 1px, transparent 1px); background-size: 100% 50%; }
.ldg-trend-bar { display: block; width: min(100%, 16px); border-radius: 3px 3px 0 0; background: var(--ldg-accent); opacity: .78; }
.ldg-trend-col.peak .ldg-trend-bar { opacity: 1; background: var(--ldg-ink); }
.ldg-trend-day { min-height: 11px; color: var(--ldg-muted); font: 9.5px/1 ui-monospace, Consolas, monospace; text-align: center; white-space: nowrap; }
.ldg-trend-foot { display: flex; flex-wrap: wrap; gap: 5px 16px; margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--ldg-line); color: var(--ldg-muted); font-size: 11.5px; }
@media (max-width: 820px) {
  .ldg-sheet { padding: 22px 22px 28px; }
  .ldg-layout { grid-template-columns: 1fr; }
  .ldg-masthead-rule { display: none; }
  .ldg-heading { font-size: 27px; }
  .ldg-masthead { align-items: flex-start; flex-direction: column; gap: 10px; }
  .ldg-nav-wrap { align-items: flex-start; flex-direction: column; gap: 6px; }
  .ldg-saved { padding-left: 14px; }
  .ldg-today { padding-left: 0; }
  .ldg-backup-options { grid-template-columns: 1fr; }
  .ldg-preview-cats { grid-template-columns: 1fr; }
  .ldg-stats-totals, .ldg-stats-grid { grid-template-columns: 1fr; }
}
@media (max-width: 450px) {
  .ldg-sheet { padding: 18px 15px 24px; }
  .ldg-cat-columns { grid-template-columns: 1fr; }
  .ldg-more-body { grid-template-columns: 1fr; }
  .ldg-edit-fields { grid-template-columns: 1fr; }
  .ldg-tab { padding-left: 10px; padding-right: 10px; }
  .ldg-tab[aria-selected="true"]::after { left: 10px; right: 10px; }
  .ldg-empty { padding: 32px 16px; }
  .ldg-card { padding: 20px 18px; }
  .ldg-stats-total-figure { font-size: 30px; }
  .ldg-stats-total[data-stats-total="expense"] .ldg-stats-total-figure { font-size: 34px; }
}
@container (max-width: 660px) {
  .ldg-layout { grid-template-columns: 1fr; }
  .ldg-masthead-rule { display: none; }
  .ldg-more-body { grid-template-columns: 1fr; }
  .ldg-details-head { flex-direction: column; }
  .ldg-edit-fields { grid-template-columns: 1fr; }
  .ldg-stats-totals, .ldg-stats-grid { grid-template-columns: 1fr; }
}
@container (max-width: 480px) {
  .ldg-trend-col { grid-template-rows: 108px 17px; }
  .ldg-trend-slot { height: 108px; }
  .ldg-stats-grid .ldg-stats-card { padding: 18px 16px; }
  .ldg-stats-total-figure { font-size: 30px; }
  .ldg-stats-total[data-stats-total="expense"] .ldg-stats-total-figure { font-size: 34px; }
}
`

    const NAV = [
      { id: 'quick', glyph: 'pen' },
      { id: 'details', glyph: 'list' },
      { id: 'stats', glyph: 'bar' },
      { id: 'settings', glyph: 'gear' },
    ]

    // Raw lazy browser factories cannot bundle JSON imports, so the same
    // dictionary goes through ctx.locale here (including live switches).
    const zh = {
      sidebar: '账本', brand: '一页账', eyebrow: '我的小账本', motto: '把日子，一笔记在心里。', navLabel: '账本页面',
      'nav.quick.number': '01', 'nav.quick.label': '快记', 'nav.quick.hint': '记下一笔，安放今天的日常。',
      'nav.details.number': '02', 'nav.details.label': '明细', 'nav.details.hint': '往回翻，每一笔都有来处。',
      'nav.stats.number': '03', 'nav.stats.label': '统计', 'nav.stats.hint': '看见一个月的花费轮廓。',
      'nav.settings.number': '04', 'nav.settings.label': '设置', 'nav.settings.hint': '把分类和备份安顿好。',
      'empty.detailsTitle': '这个月的纸页还是空白', 'empty.detailsBody': '等第一笔账目记下后，就会在这里一页一页展开。',
      'empty.statsTitle': '还没有可供统计的账目', 'empty.statsBody': '记下第一笔后，花费的去处会慢慢显现出来。',
      'empty.settingsTitle': '这是一本全新的账本', 'empty.settingsBody': '先安顿好分类与备份，再慢慢把日子记下来。',
      'categories.title': '内置分类', 'categories.subtitle': '两套分类，各自独立；不落下每一笔去向。', 'categories.expense': '支出分类', 'categories.income': '收入分类',
      'categories.count': '{count} 个分类', 'categories.expenseCount': '支出 {count} 类', 'categories.incomeCount': '收入 {count} 类', 'categories.other': '保底 · 其他',
      'foot.onDevice': '只存在本机', 'foot.freshLedger': '空白账本', 'foot.ledgerReady': '已记 {count} 笔', 'loading': '正在翻开账本…', 'loadError': '没能读到本机账本。请稍后再试，或确认账本插件已启用。',
      'quick.title': '记一笔', 'quick.subtitle': '金额与分类填好，就能落笔。',
      'quick.expense': '支出', 'quick.income': '收入', 'quick.amountLabel': '金额', 'quick.categoryLabel': '选择分类',
      'quick.moreOpen': '收起时间与备注', 'quick.moreClosed': '时间 · 备注（选填）',
      'quick.timeLabel': '时间（不能晚于当前时刻）', 'quick.noteLabel': '备注（选填）', 'quick.notePlaceholder': '记下这一笔的来处',
      'quick.save': '记一笔', 'quick.saving': '正在保存…', 'quick.saved': '已记下这一笔，可以继续记下一笔。',
      'quick.amountRequired': '请输入金额。', 'quick.categoryRequired': '请选择一个分类。', 'quick.saveError': '保存失败，请稍后再试。',
      'quick.categoryAdded': '已新增分类「{name}」，并已为这一笔选中它。',
      'summary.title': '本月支出概要', 'summary.month': '{month} 年 {monthNum} 月', 'summary.count': '{count} 笔支出',
      'summary.income': '本月收入 ¥{amount}', 'summary.total': '共 {count} 笔账目',
      'recent.title': '最近几笔', 'recent.subtitle': '按时间倒序，刚记下的在最上面。',
      'recent.emptyTitle': '先不急着落笔', 'recent.emptyBody': '账本正空着。往后每一笔，都从自己认真记下的日常开始。', 'recent.emptyMeta': '空账本 · 还没有记下一笔',
      'details.monthLabel': '选择月份', 'details.prevMonth': '上一月', 'details.nextMonth': '下一月',
      'details.allCategories': '全部', 'details.filterLabel': '按分类筛选',
      'details.summaryExpense': '支出合计 ¥{amount}', 'details.summaryIncome': '收入合计 ¥{amount}',
      'details.expenseSubtotal': '支出 ¥{amount}', 'details.incomeSubtotal': '收入 ¥{amount}',
      'details.filteredEmptyTitle': '这个分类在这个月还没有账目', 'details.filteredEmptyBody': '换一个分类，或清除筛选看看整月的记录。',
      'details.loading': '正在翻开这一页…',
      'edit.open': '编辑', 'edit.delete': '删除', 'edit.cancel': '取消', 'edit.save': '保存修改', 'edit.saving': '保存中…',
      'edit.deleteConfirm': '已删除一笔，可在 5 秒内撤销', 'edit.undo': '撤销', 'edit.undoNote': '窗口过后将永久删除，不设回收站',
      'settings.title': '分类管理', 'settings.subtitle': '支出与收入两套分类彼此独立，各自维护名称、图标与颜色。',
      'settings.addOpen': '＋ 新增分类', 'settings.addClose': '收起',
      'settings.addTitle': '新增{type}分类', 'settings.editTitle': '编辑「{name}」',
      'settings.nameLabel': '分类名称（1–8 个字）', 'settings.namePlaceholder': '例如：咖啡',
      'settings.iconLabel': '图标', 'settings.colorLabel': '颜色', 'settings.customColor': '自定义颜色',
      'settings.add': '新增分类', 'settings.save': '保存分类', 'settings.saving': '保存中…',
      'settings.protected': '保底', 'settings.usage': '{count} 笔账目',
      'settings.added': '已新增分类「{name}」', 'settings.updated': '已保存分类「{name}」',
      'settings.deleteConfirm': '删除「{name}」后，{count} 笔旧账会归到同类型「其他」；账目本身保留，总数与总额不变。',
      'settings.deleteConfirmUnused': '删除「{name}」？这个分类下还没有账目，删除后不可恢复。',
      'settings.confirmDelete': '确认删除', 'settings.deleted': '已删除「{name}」，{count} 笔旧账已归到「其他」。',
      'settings.error': '操作失败，请重试。',
      'icon.bowl': '碗', 'icon.bus': '公交', 'icon.bag': '购物袋', 'icon.soap': '日用', 'icon.home': '房子',
      'icon.play': '娱乐', 'icon.cross': '医疗', 'icon.book': '书本', 'icon.gift': '礼物', 'icon.more': '省略号',
      'icon.briefcase': '公文包', 'icon.star': '星星', 'icon.pen': '笔', 'icon.leaf': '叶子',
      'backup.title': '备份与恢复', 'backup.subtitle': 'CSV 给人看，完整备份给恢复用；两份文件都只下载到这台电脑。',
      'backup.csvTitle': 'CSV 导出',
      'backup.csvText': 'UTF-8 带 BOM、逗号分隔；列为日期时间、类型、金额（元）、分类、备注，金额可直接在表格里求和，备注完整转义。',
      'backup.csvButton': '导出 CSV', 'backup.csvBusy': '正在导出…',
      'backup.backupTitle': '完整备份',
      'backup.backupText': '带格式标识与版本号的 JSON 文件，包含全部账目、两套分类（名称、图标、颜色、保底）与设置，可完整还原账本。',
      'backup.backupButton': '导出完整备份', 'backup.backupBusy': '正在导出…',
      'backup.exported': '已导出「{name}」。', 'backup.exportError': '导出失败，请稍后重试。',
      'backup.restoreTitle': '从完整备份恢复',
      'backup.restoreText': '选择备份文件后先显示完整预览；只有点击「覆盖现有账本」才会改动数据，不做合并。',
      'backup.chooseFile': '选择完整备份文件', 'backup.reading': '正在读取备份并生成预览…',
      'backup.fileHint': '只接受本账本导出的 .json 完整备份；格式或版本不兼容会被拒绝并说明原因。',
      'backup.previewTitle': '覆盖前确认：这份备份包含',
      'backup.previewFrom': '备份文件：{name}',
      'backup.exportedAt': '备份导出时间：{time}', 'backup.exportedAtUnknown': '备份导出时间：未记录',
      'backup.previewExpense': '支出合计 ¥{amount}（{count} 笔）',
      'backup.previewIncome': '收入合计 ¥{amount}（{count} 笔）',
      'backup.previewTotals': '共 {count} 笔账目：支出 {expense} 笔、收入 {income} 笔',
      'backup.currency': '设置：币种为人民币（CNY），仅支出与收入两类账目',
      'backup.previewEntries': '全部账目（{count} 笔，按时间从新到旧）',
      'backup.previewNoEntries': '这份备份里没有账目，覆盖后会得到一本空账本（两套分类仍按备份还原）。',
      'backup.previewWarning': '点击「覆盖现有账本」后，当前账本的全部账目与分类会被这份备份替换；覆盖前系统会自动把当前账本保存为最近一份快照，可稍后在设置页手动恢复。',
      'backup.confirmRestore': '覆盖现有账本', 'backup.restoring': '正在覆盖…',
      'backup.restored': '已用备份覆盖当前账本；覆盖前的账本已保存为覆盖前快照。',
      'backup.restoreError': '覆盖失败，请稍后重试。', 'backup.previewError': '这份文件不能作为完整备份导入。',
      'snapshot.title': '覆盖前快照',
      'snapshot.subtitle': '每次覆盖账本前自动保存当时账本，只保留最近一份；可在这里查看并手动恢复（恢复前也会先把当前账本存为新快照）。',
      'snapshot.empty': '还没有覆盖前快照。每次用完整备份覆盖账本时，系统会自动在这里留一份当时的账本。',
      'snapshot.savedAt': '保存时间：{time}',
      'snapshot.summary': '共 {count} 笔账目 · 支出 ¥{expense} · 收入 ¥{income}',
      'snapshot.view': '查看快照内容', 'snapshot.hide': '收起快照内容',
      'snapshot.noEntries': '这份快照里没有账目，只有两套分类。',
      'snapshot.restore': '恢复这份快照',
      'snapshot.confirmText': '恢复后，当前账本会被这份快照替换；替换前，当前账本会先自动保存为新的覆盖前快照（只保留这一份），所以之后还能再恢复回来。',
      'snapshot.confirm': '确认恢复快照', 'snapshot.restoring': '正在恢复…',
      'snapshot.restored': '已恢复到这份快照；恢复前的账本已成为新的覆盖前快照。',
      'snapshot.error': '恢复快照失败，请稍后重试。',
      'snapshot.loadError': '没能读到覆盖前快照；这不会挡住快记和明细。请稍后重试。',
      'stats.title': '月度统计',
      'date.monthDay': '{month}月{day}日',
      'stats.expenseTotalNow': '本月支出总额', 'stats.expenseTotal': '当月支出总额',
      'stats.incomeTotalNow': '本月收入合计', 'stats.incomeTotal': '当月收入合计',
      'stats.expenseMeta': '{count} 笔支出', 'stats.incomeMeta': '{count} 笔收入',
      'stats.separateNote': '支出与收入分开合计，不混成一个总数；下方图表一次只统计一种类型。',
      'stats.breakdown': '构成与趋势', 'stats.switchLabel': '选择图表统计的类型',
      'stats.viewExpense': '支出构成', 'stats.viewIncome': '收入构成',
      'stats.expenseWord': '支出', 'stats.incomeWord': '收入',
      'stats.loading': '正在计算这个月的统计…',
      'stats.loadErrorTitle': '统计暂时没有算出来', 'stats.loadError': '没能读到这个月的统计，请稍后再试。', 'stats.retry': '重试',
      'stats.shareTitle': '分类占比', 'stats.shareSubtitle': '按当月{type}金额计算，占比四舍五入到 0.01%。',
      'stats.rankTitle': '分类排行', 'stats.rankSubtitle': '按当月{type}金额从高到低排列。',
      'stats.rankMeta': '{count} 笔 · {share}',
      'stats.onlyExpense': '只统计支出', 'stats.onlyIncome': '只统计收入',
      'stats.trendTitle': '每日趋势', 'stats.trendSubtitle': '整月每天的{type}合计；柱高以当月最高一天为满格。',
      'stats.trendListLabel': '{month} 每日{type}趋势',
      'stats.trendPeak': '最高一天：{date} · ¥{amount}', 'stats.trendActive': '有{type}的日子：{count} 天',
      'stats.trendItemAria': '{date}：¥{amount}，{count}',
      'stats.entryCount': '{count} 笔',
      'stats.zeroExpenseTitle': '这个月没有支出', 'stats.zeroExpenseBody': '这个月的支出总额为 ¥0.00，没有需要画出的支出；可以切换到收入看看。',
      'stats.zeroIncomeTitle': '这个月没有收入', 'stats.zeroIncomeBody': '这个月的收入合计为 ¥0.00，没有需要画出的收入；可以切换到支出看看。',
    }
    const en = {
      sidebar: 'Ledger', brand: 'My little ledger', eyebrow: 'Personal notebook', motto: 'Keep a little of every day.', navLabel: 'Ledger pages',
      'nav.quick.number': '01', 'nav.quick.label': 'Quick note', 'nav.quick.hint': 'Set down a moment from today.',
      'nav.details.number': '02', 'nav.details.label': 'Entries', 'nav.details.hint': 'Look back; every amount has a place.',
      'nav.stats.number': '03', 'nav.stats.label': 'Insights', 'nav.stats.hint': 'See the shape of your month.',
      'nav.settings.number': '04', 'nav.settings.label': 'Settings', 'nav.settings.hint': 'Make categories and backups yours.',
      'empty.detailsTitle': "This month's pages are still blank", 'empty.detailsBody': 'Your first entry will unfold here, one day at a time.',
      'empty.statsTitle': 'Nothing to chart just yet', 'empty.statsBody': 'Once you record something, the shape of your spending will emerge.',
      'empty.settingsTitle': 'A brand-new ledger', 'empty.settingsBody': 'Make the categories and backups yours, then let ordinary days gather here.',
      'categories.title': 'Built-in categories', 'categories.subtitle': 'Two independent shelves, for what goes out and what comes in.', 'categories.expense': 'Expense', 'categories.income': 'Income',
      'categories.count': '{count} categories', 'categories.expenseCount': '{count} expense categories', 'categories.incomeCount': '{count} income categories', 'categories.other': 'protected',
      'foot.onDevice': 'Only on this device', 'foot.freshLedger': 'Blank ledger', 'foot.ledgerReady': '{count} entries recorded', 'loading': 'Opening your ledger…', 'loadError': 'The local ledger could not be read. Try again shortly or check that the Ledger plugin is enabled.',
      'quick.title': 'Quick note', 'quick.subtitle': 'An amount and a category are all you need.',
      'quick.expense': 'Expense', 'quick.income': 'Income', 'quick.amountLabel': 'Amount', 'quick.categoryLabel': 'Choose a category',
      'quick.moreOpen': 'Hide time & note', 'quick.moreClosed': 'Time · Note (optional)',
      'quick.timeLabel': 'Time (not in the future)', 'quick.noteLabel': 'Note (optional)', 'quick.notePlaceholder': 'What was this for?',
      'quick.save': 'Save entry', 'quick.saving': 'Saving…', 'quick.saved': 'Entry saved. Ready for the next one.',
      'quick.amountRequired': 'Please enter an amount.', 'quick.categoryRequired': 'Please choose a category.', 'quick.saveError': 'Could not save the entry. Please try again.',
      'quick.categoryAdded': 'Added “{name}” and selected it for this entry.',
      'summary.title': 'This month’s expenses', 'summary.month': '{month} / {monthNum}', 'summary.count': '{count} expenses',
      'summary.income': 'Income this month ¥{amount}', 'summary.total': '{count} entries in all',
      'recent.title': 'Recent entries', 'recent.subtitle': 'Newest first, just as you recorded them.',
      'recent.emptyTitle': 'A fresh page, patiently waiting', 'recent.emptyBody': 'Your ledger is empty for now. Each entry you choose to keep will make it your own.', 'recent.emptyMeta': 'Empty ledger · no entries yet',
      'details.monthLabel': 'Choose month', 'details.prevMonth': 'Previous month', 'details.nextMonth': 'Next month',
      'details.allCategories': 'All', 'details.filterLabel': 'Filter by category',
      'details.summaryExpense': 'Expenses ¥{amount}', 'details.summaryIncome': 'Income ¥{amount}',
      'details.expenseSubtotal': 'Expenses ¥{amount}', 'details.incomeSubtotal': 'Income ¥{amount}',
      'details.filteredEmptyTitle': 'No entries for this category this month', 'details.filteredEmptyBody': 'Pick another category or clear the filter to see the whole month.',
      'details.loading': 'Turning the page…',
      'edit.open': 'Edit', 'edit.delete': 'Delete', 'edit.cancel': 'Cancel', 'edit.save': 'Save changes', 'edit.saving': 'Saving…',
      'edit.deleteConfirm': 'Entry deleted — undo within 5 seconds', 'edit.undo': 'Undo', 'edit.undoNote': 'After the window it is permanently deleted',
      'settings.title': 'Categories', 'settings.subtitle': 'Expense and income are independent sets, each with its own names, icons and colours.',
      'settings.addOpen': '＋ New category', 'settings.addClose': 'Close',
      'settings.addTitle': 'New {type} category', 'settings.editTitle': 'Edit “{name}”',
      'settings.nameLabel': 'Category name (1–8 characters)', 'settings.namePlaceholder': 'e.g. Coffee',
      'settings.iconLabel': 'Icon', 'settings.colorLabel': 'Colour', 'settings.customColor': 'Custom colour',
      'settings.add': 'Add category', 'settings.save': 'Save category', 'settings.saving': 'Saving…',
      'settings.protected': 'Protected', 'settings.usage': '{count} entries',
      'settings.added': 'Added “{name}”', 'settings.updated': 'Saved “{name}”',
      'settings.deleteConfirm': 'Deleting “{name}” moves {count} old entries to “Other” of the same type. Every entry, count and total stays intact.',
      'settings.deleteConfirmUnused': 'Delete “{name}”? It has no entries yet, and deletion cannot be undone.',
      'settings.confirmDelete': 'Delete category', 'settings.deleted': 'Deleted “{name}”; {count} old entries moved to “Other”.',
      'settings.error': 'Could not complete that change. Please try again.',
      'icon.bowl': 'Bowl', 'icon.bus': 'Bus', 'icon.bag': 'Shopping bag', 'icon.soap': 'Daily care', 'icon.home': 'Home',
      'icon.play': 'Leisure', 'icon.cross': 'Health', 'icon.book': 'Book', 'icon.gift': 'Gift', 'icon.more': 'More',
      'icon.briefcase': 'Briefcase', 'icon.star': 'Star', 'icon.pen': 'Pen', 'icon.leaf': 'Leaf',
      'backup.title': 'Backup & restore', 'backup.subtitle': 'CSV is for reading in a spreadsheet; the complete backup is for restoring. Both files are downloaded only to this computer.',
      'backup.csvTitle': 'CSV export',
      'backup.csvText': 'UTF-8 with BOM, comma separated. Columns: date & time, type, amount (yuan), category, note. Amounts are plain numbers ready to sum and notes are fully escaped.',
      'backup.csvButton': 'Export CSV', 'backup.csvBusy': 'Exporting…',
      'backup.backupTitle': 'Complete backup',
      'backup.backupText': 'A JSON file with a format marker and version, holding every entry, both category sets (name, icon, colour, protected flag) and settings. It can restore the whole ledger.',
      'backup.backupButton': 'Export complete backup', 'backup.backupBusy': 'Exporting…',
      'backup.exported': 'Exported “{name}”.', 'backup.exportError': 'The export failed. Please try again later.',
      'backup.restoreTitle': 'Restore from a complete backup',
      'backup.restoreText': 'Choosing a backup shows a full preview first. Nothing changes until you press “Overwrite current ledger”; nothing is merged.',
      'backup.chooseFile': 'Choose a complete backup file', 'backup.reading': 'Reading the backup and building a preview…',
      'backup.fileHint': 'Only .json backups exported from this ledger are accepted; an incompatible format or version is refused with a reason.',
      'backup.previewTitle': 'Confirm before overwriting — this backup contains',
      'backup.previewFrom': 'Backup file: {name}',
      'backup.exportedAt': 'Exported at: {time}', 'backup.exportedAtUnknown': 'Exported at: not recorded',
      'backup.previewExpense': 'Expense total ¥{amount} ({count} entries)',
      'backup.previewIncome': 'Income total ¥{amount} ({count} entries)',
      'backup.previewTotals': '{count} entries in all: {expense} expense, {income} income',
      'backup.currency': 'Settings: currency CNY; entries are expense or income only',
      'backup.previewEntries': 'All entries ({count}, newest first)',
      'backup.previewNoEntries': 'This backup holds no entries; overwriting gives you an empty ledger (both category sets are restored from the backup).',
      'backup.previewWarning': 'Pressing “Overwrite current ledger” replaces every entry and category in the current ledger with this backup. Before overwriting, the current ledger is saved automatically as the latest snapshot, which you can restore by hand from Settings.',
      'backup.confirmRestore': 'Overwrite current ledger', 'backup.restoring': 'Overwriting…',
      'backup.restored': 'The backup now replaces the current ledger; the ledger it replaced was saved as the pre-overwrite snapshot.',
      'backup.restoreError': 'The overwrite failed. Please try again later.', 'backup.previewError': 'This file cannot be imported as a complete backup.',
      'snapshot.title': 'Pre-overwrite snapshot',
      'snapshot.subtitle': 'Before any overwrite — a backup restore or a snapshot restore — the ledger being replaced is saved here automatically. Only the most recent one is kept; view it and restore it by hand.',
      'snapshot.empty': 'No pre-overwrite snapshot yet. The first time a complete backup overwrites the ledger, the ledger it replaced will be kept here automatically.',
      'snapshot.savedAt': 'Saved at: {time}',
      'snapshot.summary': '{count} entries · Expense ¥{expense} · Income ¥{income}',
      'snapshot.view': 'View snapshot', 'snapshot.hide': 'Hide snapshot',
      'snapshot.noEntries': 'This snapshot holds no entries, only both category sets.',
      'snapshot.restore': 'Restore this snapshot',
      'snapshot.confirmText': 'Restoring replaces the current ledger with this snapshot. Before replacing, the current ledger is saved as the new pre-overwrite snapshot (only one is kept), so you can restore it back afterwards.',
      'snapshot.confirm': 'Restore snapshot', 'snapshot.restoring': 'Restoring…',
      'snapshot.restored': 'The snapshot has been restored; the ledger it replaced is now the latest pre-overwrite snapshot.',
      'snapshot.error': 'Restoring the snapshot failed. Please try again later.',
      'snapshot.loadError': 'The pre-overwrite snapshot could not be read; quick entry and details still work. Please try again later.',
      'stats.title': 'Monthly statistics',
      'date.monthDay': '{month}/{day}',
      'stats.expenseTotalNow': 'Expenses this month', 'stats.expenseTotal': 'Expenses in the selected month',
      'stats.incomeTotalNow': 'Income this month', 'stats.incomeTotal': 'Income in the selected month',
      'stats.expenseMeta': '{count} expenses', 'stats.incomeMeta': '{count} income entries',
      'stats.separateNote': 'Expenses and income are totalled separately and never added together; the charts below show one type at a time.',
      'stats.breakdown': 'Composition & trend', 'stats.switchLabel': 'Choose which type the charts show',
      'stats.viewExpense': 'Expense breakdown', 'stats.viewIncome': 'Income breakdown',
      'stats.expenseWord': 'expense', 'stats.incomeWord': 'income',
      'stats.loading': 'Calculating this month’s statistics…',
      'stats.loadErrorTitle': 'The statistics could not be loaded', 'stats.loadError': 'Could not read this month’s statistics. Please try again shortly.', 'stats.retry': 'Try again',
      'stats.shareTitle': 'Category share', 'stats.shareSubtitle': 'Share of this month’s {type} by amount, rounded to 0.01%.',
      'stats.rankTitle': 'Category ranking', 'stats.rankSubtitle': 'Ranked from highest to lowest {type} amount this month.',
      'stats.rankMeta': '{count} entries · {share}',
      'stats.onlyExpense': 'Expenses only', 'stats.onlyIncome': 'Income only',
      'stats.trendTitle': 'Daily trend', 'stats.trendSubtitle': 'Each day’s {type} total for the month; bars are scaled to the highest day.',
      'stats.trendListLabel': 'Daily {type} trend for {month}',
      'stats.trendPeak': 'Highest day: {date} · ¥{amount}', 'stats.trendActive': 'Days with {type}: {count}',
      'stats.trendItemAria': '{date}: ¥{amount}, {count}',
      'stats.entryCount': '{count} entries',
      'stats.zeroExpenseTitle': 'No expenses this month', 'stats.zeroExpenseBody': 'Expenses for this month total ¥0.00, so there is nothing to plot; switch to income to see its charts.',
      'stats.zeroIncomeTitle': 'No income this month', 'stats.zeroIncomeBody': 'Income for this month totals ¥0.00, so there is nothing to plot; switch to expenses to see their charts.',
    }

    function Glyph({ name, size = 20 }) {
      const paths = {
        pen: 'M4 20l4.2-1 12-12-3.2-3.2-12 12L4 20ZM15.4 5.4l3.2 3.2M4 20l1.3-4',
        list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
        bar: 'M4 20h16M6 20v-6M12 20V5M18 20v-9',
        gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.5 1.5M16.9 16.9l1.5 1.5M5.6 18.4l1.5-1.5M16.9 7.1l1.5-1.5',
        bowl: 'M4 11h16a8 8 0 0 1-16 0ZM3 11h18M8 7c0-1 .5-2 1-2.5M12 7c0-1 .5-2 1-2.5M16 7c0-1 .5-2 1-2.5',
        bus: 'M5 6h14v10H5zM5 10h14M7 16v2M17 16v2M8 13h.01M16 13h.01',
        bag: 'M6 8h12l1 12H5L6 8ZM9 8V6a3 3 0 0 1 6 0v2',
        soap: 'M6 9h12l1 11H5L6 9ZM9 9V7a3 3 0 0 1 6 0M9 14h6',
        home: 'M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6',
        play: 'M4 5h16v14H4zM10 9l5 3-5 3V9Z',
        cross: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5V4Z',
        book: 'M5 4h14v16H5zM9 4v16M8 8h.01M8 12h.01',
        gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-4-6-1 0 1 2 1 6 1Zm0 0c2-4 6-4 6-1 0 1-2 1-6 1Z',
        more: 'M6 12h.01M12 12h.01M18 12h.01',
        briefcase: 'M4 8h16v12H4zM9 8V6h6v2M4 13h16',
        star: 'M12 3l2.7 5.7 6.3.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.3-.9L12 3Z',
        leaf: 'M20 4C10 4 5 9 5 16c0 2 1 4 3 4 7 0 12-5 12-16ZM5 20c3-5 7-8 12-11',
      }
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, (paths[name] || paths.list).split('M').filter(Boolean).map((d, i) => h('path', { key: i, d: 'M' + d })))
    }

    function LedgerIcon({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5v-17ZM5 19A2.5 2.5 0 0 1 7.5 16.5H19', stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M9.5 7.5h5M9.5 11h3.5', stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round' }))
    }

    /** The sidebar owns the row; this is only its inherited-color notebook glyph. */
    function PanelEntry({ size = 18 }) {
      return h('span', { style: { display: 'inline-flex', alignItems: 'center', color: 'var(--dsw-alias-label-secondary)' } },
        h(LedgerIcon, { size }))
    }

    function todayLabel(now) {
      try { return new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', weekday: 'long' }).format(now) }
      catch { return '' }
    }

    const pad2 = value => String(value).padStart(2, '0')
    function formatLocalMinute(date) {
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }
    /** Exact integer-cent formatting; never goes through floating-point rounding. */
    function formatYuan(cents) {
      const whole = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
      return `${whole}.${pad2(cents % 100)}`
    }
    /** Domain shares arrive as integer hundredths of a percent; format without re-rounding. */
    function formatShare(shareBps) {
      return `${(shareBps / 100).toFixed(2)}%`
    }
    /** Stored minutes are literal local calendar values; format them without Date parsing. */
    function formatEntryTime(stamp) {
      const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(stamp)
      if (!parts) return stamp
      const [, year, month, day, hour, minute] = parts
      return `${Number(month)}月${Number(day)}日 ${hour}:${minute}`
    }
    function formatMonthLabel(month, t) {
      const [year, num] = month.split('-')
      return t('summary.month', { month: year, monthNum: String(Number(num)) })
    }
    function formatDayLabel(date, t) {
      const [, month, day] = date.split('-')
      return t('date.monthDay', { month: Number(month), day: Number(day) })
    }
    /** ISO instants from the Host (export/snapshot times) shown in the local calendar. */
    function formatSavedTime(iso) {
      if (!iso) return ''
      const date = new Date(iso)
      return Number.isNaN(date.getTime()) ? iso : formatLocalMinute(date).replace('T', ' ')
    }
    /** POST JSON to an authenticated ledger route; the Host's message is the reason shown to the user. */
    async function postJson(url, payload, fallback) {
      const response = await fetch(url, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(payload),
      })
      let data = null
      try { data = await response.json() } catch { /* keep the fallback when the body is not JSON */ }
      if (!response.ok || !data?.ok) throw new Error(data?.message || fallback)
      return data
    }
    /** Read one authenticated JSON resource, abort stale responses and expose a retry. */
    function useLedgerJson(url, revision) {
      const [data, setData] = useState(null)
      const [failed, setFailed] = useState(false)
      const [attempt, setAttempt] = useState(0)
      useEffect(() => {
        const controller = new AbortController()
        let live = true
        setData(null)
        setFailed(false)
        fetch(url, {
          credentials: 'same-origin', headers: { accept: 'application/json' }, signal: controller.signal,
        })
          .then(async response => {
            const body = await response.json()
            if (!response.ok || !body.ok) throw new Error(body.message || 'ledger unavailable')
            return body
          })
          .then(body => { if (live) setData(body) })
          .catch(error => { if (live && error.name !== 'AbortError') setFailed(true) })
        return () => { live = false; controller.abort() }
      }, [url, revision, attempt])
      return { data, failed, retry: () => setAttempt(value => value + 1) }
    }
    function shiftMonth(month, delta) {
      const [year, num] = month.split('-').map(Number)
      const shifted = new Date(year, num - 1 + delta, 1)
      return `${shifted.getFullYear()}-${pad2(shifted.getMonth() + 1)}`
    }
    const firstCategoryId = (book, type) => (book?.categories ?? []).find(category => category.type === type)?.id ?? ''
    const ICON_CHOICES = ['bowl', 'bus', 'bag', 'soap', 'home', 'play', 'cross', 'book', 'gift', 'more', 'briefcase', 'star', 'pen', 'leaf']
    const COLOR_CHOICES = ['#b97453', '#728b95', '#ae786e', '#7d9273', '#94806e', '#a17d97', '#bb736f', '#69858e', '#b67e65', '#8c8378', '#728c72', '#aa8a5d', '#748a9b', '#b57565', '#778c73']

    /** Add or edit one 分类 (name, icon, colour); embedded mode avoids nesting forms inside Quick Entry. */
    function CategoryForm({ mode, type, initial, onCancel, onSubmit, saving, error, t, embedded = false }) {
      const [name, setName] = useState(initial?.name ?? '')
      const [icon, setIcon] = useState(initial?.icon ?? 'leaf')
      const [color, setColor] = useState(initial?.color ?? '#b97453')
      const trigger = () => { if (!saving) onSubmit({ name, icon, color }) }
      return h(embedded ? 'div' : 'form', {
        className: 'ldg-cat-form', 'data-category-form': mode,
        ...(embedded
          ? {
              role: 'group',
              onKeyDown: event => {
                if (event.key !== 'Enter' || event.target.tagName !== 'INPUT') return
                event.preventDefault()
                trigger()
              },
            }
          : { noValidate: true, onSubmit: event => { event.preventDefault(); trigger() } }),
        'aria-label': mode === 'add' ? t('settings.addTitle', { type: t(`quick.${type}`) }) : t('settings.editTitle', { name: initial?.name ?? '' }),
      },
      h('p', { className: 'ldg-cat-form-title' },
        mode === 'add' ? t('settings.addTitle', { type: t(`quick.${type}`) }) : t('settings.editTitle', { name: initial?.name ?? '' })),
      h('label', { className: 'ldg-field' }, t('settings.nameLabel'),
        h('input', {
          className: 'ldg-input', name: 'name', type: 'text', autoComplete: 'off',
          placeholder: t('settings.namePlaceholder'), value: name, onChange: event => setName(event.target.value),
        })),
      h('div', {},
        h('span', { className: 'ldg-cat-picker-label' }, t('settings.iconLabel')),
        h('div', { className: 'ldg-icon-picks', role: 'group', 'aria-label': t('settings.iconLabel') },
          ICON_CHOICES.map(key => h('button', {
            key, type: 'button', className: 'ldg-icon-pick', 'aria-label': t(`icon.${key}`),
            'aria-pressed': icon === key, 'data-icon': key, onClick: () => setIcon(key),
          }, h(CategoryDot, { category: { color, icon: key }, size: 24 }))))),
      h('div', {},
        h('span', { className: 'ldg-cat-picker-label' }, t('settings.colorLabel')),
        h('div', { className: 'ldg-color-picks', role: 'group', 'aria-label': t('settings.colorLabel') },
          COLOR_CHOICES.map(swatch => h('button', {
            key: swatch, type: 'button', className: 'ldg-color-pick', 'aria-label': `${t('settings.colorLabel')} ${swatch}`,
            'aria-pressed': color.toLowerCase() === swatch, 'data-color': swatch,
            style: { '--ldg-swatch': swatch }, onClick: () => setColor(swatch),
          })),
          h('label', { className: 'ldg-color-custom' }, t('settings.customColor'),
            h('input', {
              type: 'color', 'aria-label': t('settings.customColor'), value: color,
              onChange: event => setColor(event.target.value),
            })))),
      error && h('p', { className: 'ldg-form-error', role: 'alert' }, error),
      h('div', { className: 'ldg-cat-form-actions' },
        h('button', {
          className: 'ldg-submit', type: embedded ? 'button' : 'submit', disabled: saving,
          ...(embedded ? { onClick: trigger } : {}),
        },
          t(saving ? 'settings.saving' : mode === 'add' ? 'settings.add' : 'settings.save')),
        h('button', { className: 'ldg-row-btn', type: 'button', onClick: onCancel }, t('edit.cancel'))))
    }

    /** Settings: manage the independent 支出 / 收入 分类 sets and confirm migrations. */
    function SettingsView({ book, snapshot, snapshotFailed, onSnapshotRetry, onChanged, onLedgerReplaced, t }) {
      const [type, setType] = useState('expense')
      const [adding, setAdding] = useState(false)
      const [editingId, setEditingId] = useState('')
      const [confirmingId, setConfirmingId] = useState('')
      const [saving, setSaving] = useState(false)
      const [addError, setAddError] = useState('')
      const [editError, setEditError] = useState('')
      const [deleteError, setDeleteError] = useState('')
      const [notice, setNotice] = useState('')

      const request = payload => postJson('/api/ledger/category', payload, t('settings.error'))
      const resetCategoryDrafts = () => {
        setAdding(false)
        setEditingId('')
        setConfirmingId('')
        setAddError('')
        setEditError('')
        setDeleteError('')
        setNotice('')
      }
      const categories = (book?.categories ?? []).filter(category => category.type === type)
      const switchType = (kind) => {
        if (kind === type) return
        setType(kind)
        resetCategoryDrafts()
      }
      const submitAdd = async (fields) => {
        if (saving) return
        setSaving(true)
        setAddError('')
        try {
          const data = await request({ action: 'add', type, ...fields })
          onChanged(data)
          setAdding(false)
          setNotice(t('settings.added', { name: data.category.name }))
        } catch (cause) { setAddError(cause.message || t('settings.error')) }
        finally { setSaving(false) }
      }
      const submitEdit = async (id, fields) => {
        if (saving) return
        setSaving(true)
        setEditError('')
        try {
          const data = await request({ action: 'update', id, ...fields })
          onChanged(data)
          setEditingId('')
          setNotice(t('settings.updated', { name: data.category.name }))
        } catch (cause) { setEditError(cause.message || t('settings.error')) }
        finally { setSaving(false) }
      }
      const submitDelete = async (category) => {
        if (saving) return
        setSaving(true)
        setDeleteError('')
        try {
          const data = await request({ action: 'delete', id: category.id })
          onChanged(data)
          setConfirmingId('')
          setEditingId('')
          setNotice(t('settings.deleted', { name: category.name, count: data.migratedCount }))
        } catch (cause) { setDeleteError(cause.message || t('settings.error')) }
        finally { setSaving(false) }
      }
      // A backup overwrite or snapshot restore replaces the book this page edits;
      // drop any half-open 分类 form so it never points at vanished categories.
      const replaceLedger = (result) => {
        resetCategoryDrafts()
        onLedgerReplaced(result)
      }

      return h('section', {
        className: 'ldg-stack', role: 'tabpanel', 'data-ledger-view': 'settings',
        id: 'ledger-panel-settings', 'aria-labelledby': 'ledger-tab-settings',
      },
      h('section', { className: 'ldg-card', 'data-category-manager': '', 'aria-labelledby': 'ledger-settings-title' },
        h('div', { className: 'ldg-card-head' },
          h('div', {},
            h('h2', { id: 'ledger-settings-title', className: 'ldg-card-title' }, t('settings.title')),
            h('p', { className: 'ldg-card-sub' }, t('settings.subtitle'))),
          book && h('span', { className: 'ldg-card-tag' }, t('categories.count', { count: book.categories.length }))),
        h('div', { className: 'ldg-type-switch', role: 'group', 'aria-label': t('settings.title') },
          ['expense', 'income'].map(kind => h('button', {
            key: kind, type: 'button', className: 'ldg-type-btn', 'aria-pressed': type === kind,
            'data-cat-type': kind, onClick: () => switchType(kind),
          }, t(`quick.${kind}`)))),
        h('div', { className: 'ldg-cat-manage' },
          h('ul', { className: 'ldg-recent-list', 'data-category-list': type }, categories.map(category => {
            const usage = (book?.entries ?? []).filter(entry => entry.categoryId === category.id).length
            const isEditing = editingId === category.id
            return h('li', { key: category.id, className: 'ldg-cat-entry', 'data-manage-category': category.name, 'data-category-id': category.id },
              h('div', { className: 'ldg-recent-item ldg-cat-row' },
                h(CategoryDot, { category, size: 24 }),
                h('div', { className: 'ldg-cat-row-name' },
                  h('span', {}, category.name),
                  category.system && h('span', { className: 'ldg-cat-badge' }, t('settings.protected')),
                  h('span', { className: 'ldg-cat-usage' }, t('settings.usage', { count: usage }))),
                !category.system && h('span', { className: 'ldg-row-actions' },
                  h('button', {
                    type: 'button', className: 'ldg-row-btn', 'aria-expanded': isEditing, 'data-cat-edit': category.id,
                    onClick: () => { setEditingId(isEditing ? '' : category.id); setEditError(''); setConfirmingId(''); setAdding(false) },
                  }, t('edit.open')),
                  h('button', {
                    type: 'button', className: 'ldg-row-btn danger', 'data-cat-delete': category.id,
                    onClick: () => { setConfirmingId(confirmingId === category.id ? '' : category.id); setDeleteError(''); setEditingId(''); setAdding(false) },
                  }, t('edit.delete')),
                  h('span', { className: 'ldg-sr-only' }, category.name))),
              isEditing && h(CategoryForm, {
                mode: 'edit', type, initial: category, saving, error: editError,
                onCancel: () => { setEditingId(''); setEditError('') },
                onSubmit: fields => submitEdit(category.id, fields), t,
              }),
              confirmingId === category.id && h('div', { className: 'ldg-cat-confirm', 'data-cat-confirm': category.id },
                h('p', {}, usage > 0
                  ? t('settings.deleteConfirm', { name: category.name, count: usage })
                  : t('settings.deleteConfirmUnused', { name: category.name })),
                h('div', { className: 'ldg-cat-confirm-actions' },
                  h('button', { type: 'button', className: 'ldg-row-btn danger', 'data-cat-confirm-yes': '', disabled: saving, onClick: () => submitDelete(category) }, t('settings.confirmDelete')),
                  h('button', { type: 'button', className: 'ldg-row-btn', onClick: () => { setConfirmingId(''); setDeleteError('') } }, t('edit.cancel'))),
                deleteError && h('p', { className: 'ldg-form-error', role: 'alert' }, deleteError)))
          }))),
        h('div', { className: 'ldg-cat-add' },
          h('button', {
            type: 'button', className: 'ldg-row-btn', 'aria-expanded': adding, 'data-cat-add-toggle': '',
            onClick: () => { setAdding(!adding); setAddError(''); setEditingId(''); setConfirmingId('') },
          }, t(adding ? 'settings.addClose' : 'settings.addOpen')),
          adding && h(CategoryForm, {
            mode: 'add', type, initial: null, saving, error: addError,
            onCancel: () => { setAdding(false); setAddError('') }, onSubmit: submitAdd, t,
          })),
        notice && h('p', { className: 'ldg-form-saved ldg-cat-notice', role: 'status' }, notice)),
      h(BackupExportCard, { t }),
      h(BackupRestoreCard, { onLedgerReplaced: replaceLedger, t }),
      h(SnapshotCard, { snapshot, failed: snapshotFailed, onRetry: onSnapshotRetry, onLedgerReplaced: replaceLedger, t }))
    }

    /** Read-only description of a backup or snapshot: totals, both 分类 sets and every 账目. */
    function BookPreview({ preview, t, emptyText }) {
      return h('div', { className: 'ldg-preview-body' },
        h('div', { className: 'ldg-preview-stats' },
          h('span', { 'data-preview-total': 'expense' }, t('backup.previewExpense', { amount: formatYuan(preview.expenseCents), count: preview.expenseCount })),
          h('span', { 'data-preview-total': 'income' }, t('backup.previewIncome', { amount: formatYuan(preview.incomeCents), count: preview.incomeCount })),
          h('span', { 'data-preview-total': 'entries' }, t('backup.previewTotals', { count: preview.entryCount, expense: preview.expenseCount, income: preview.incomeCount }))),
        h('p', { className: 'ldg-preview-currency' }, t('backup.currency')),
        h('div', { className: 'ldg-preview-cats' }, ['expense', 'income'].map(kind => h('div', { key: kind, 'data-preview-categories': kind },
          h('span', { className: 'ldg-preview-label' }, t(`categories.${kind}`)),
          h('ul', { className: 'ldg-preview-cat-list' }, (preview.categories?.[kind] ?? []).map(category => h('li', {
            key: category.id, 'data-preview-category': category.name,
          }, h(CategoryDot, { category, size: 18 }), h('span', {}, category.name))))))),
        h('div', {},
          h('span', { className: 'ldg-preview-label' }, t('backup.previewEntries', { count: preview.entryCount })),
          preview.entryCount === 0
            ? h('p', { className: 'ldg-preview-empty' }, emptyText || t('backup.previewNoEntries'))
            : h('div', { className: 'ldg-preview-scroll', 'data-preview-entries': '' },
              h('ul', { className: 'ldg-recent-list' }, preview.entries.map(entry => h(EntryRow, {
                key: entry.id, entry, timeText: entry.occurredAt.replace('T', ' '),
              }))))))
    }

    /** Settings → 备份与恢复: CSV and complete-backup downloads. */
    function BackupExportCard({ t }) {
      const [exporting, setExporting] = useState('')
      const [exportNotice, setExportNotice] = useState('')
      const [exportError, setExportError] = useState('')

      const download = async (kind) => {
        if (exporting) return
        setExporting(kind)
        setExportError('')
        setExportNotice('')
        try {
          const response = await fetch(kind === 'csv' ? '/api/ledger/export/csv' : '/api/ledger/export/backup', {
            credentials: 'same-origin', headers: { accept: kind === 'csv' ? 'text/csv' : 'application/json' },
          })
          if (!response.ok) {
            let message = ''
            try { const data = await response.json(); message = data.message || '' } catch { /* not a JSON error */ }
            throw new Error(message || t('backup.exportError'))
          }
          const disposition = response.headers.get('content-disposition') || ''
          const fromHeader = /filename="([^"]+)"/.exec(disposition)
          const filename = fromHeader ? fromHeader[1] : kind === 'csv' ? 'ledger.csv' : 'ledger-backup.json'
          const href = URL.createObjectURL(await response.blob())
          const anchor = document.createElement('a')
          anchor.href = href
          anchor.download = filename
          anchor.style.display = 'none'
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          setTimeout(() => URL.revokeObjectURL(href), 1000)
          setExportNotice(t('backup.exported', { name: filename }))
        } catch (cause) {
          setExportError(cause.message || t('backup.exportError'))
        } finally {
          setExporting('')
        }
      }

      return h('section', { className: 'ldg-card', 'data-backup-section': '', 'aria-labelledby': 'ledger-backup-title' },
        h('div', { className: 'ldg-card-head' },
          h('div', {},
            h('h2', { id: 'ledger-backup-title', className: 'ldg-card-title' }, t('backup.title')),
            h('p', { className: 'ldg-card-sub' }, t('backup.subtitle')))),
        h('div', { className: 'ldg-backup-options' },
          [['csv', 'backup.csvTitle', 'backup.csvText', 'backup.csvButton', 'backup.csvBusy'],
            ['backup', 'backup.backupTitle', 'backup.backupText', 'backup.backupButton', 'backup.backupBusy']].map(([kind, title, text, idle, busy]) =>
            h('div', { key: kind, className: 'ldg-backup-option', 'data-export-option': kind },
              h('h3', { className: 'ldg-backup-option-title' }, t(title)),
              h('p', { className: 'ldg-backup-option-text' }, t(text)),
              h('div', { className: 'ldg-backup-actions' },
                h('button', {
                  type: 'button', className: 'ldg-submit ldg-submit-small', 'data-export': kind,
                  disabled: exporting !== '', onClick: () => download(kind),
                }, t(exporting === kind ? busy : idle)))))),
        (exportNotice || exportError) && h('div', { className: 'ldg-backup-notices' },
          exportNotice && h('p', { className: 'ldg-form-saved', role: 'status', 'data-backup-status': '' }, exportNotice),
          exportError && h('p', { className: 'ldg-form-error', role: 'alert', 'data-export-error': '' }, exportError)))
    }

    /** Settings → 从完整备份恢复: choose a file, show a full preview, overwrite only on confirmation. */
    function BackupRestoreCard({ onLedgerReplaced, t }) {
      const [pending, setPending] = useState(null)
      const [previewLoading, setPreviewLoading] = useState(false)
      const [previewError, setPreviewError] = useState('')
      const [applying, setApplying] = useState(false)
      const [applyError, setApplyError] = useState('')
      const [restoreNotice, setRestoreNotice] = useState('')

      const chooseFile = async (event) => {
        const input = event.target
        const file = input.files && input.files[0]
        if (!file) return
        setPending(null)
        setPreviewError('')
        setApplyError('')
        setRestoreNotice('')
        setPreviewLoading(true)
        try {
          const text = await file.text()
          const data = await postJson('/api/ledger/restore/preview', { text }, t('backup.previewError'))
          setPending({ name: file.name, text, preview: data.preview })
        } catch (cause) {
          setPreviewError(cause.message || t('backup.previewError'))
        } finally {
          input.value = ''
          setPreviewLoading(false)
        }
      }

      const cancelPreview = () => {
        if (applying) return
        setPending(null)
        setPreviewError('')
        setApplyError('')
      }

      const confirmRestore = async () => {
        if (!pending || applying) return
        setApplying(true)
        setApplyError('')
        setRestoreNotice('')
        try {
          const data = await postJson('/api/ledger/restore/apply', { text: pending.text }, t('backup.restoreError'))
          onLedgerReplaced(data)
          setPending(null)
          setRestoreNotice(t('backup.restored'))
        } catch (cause) {
          setApplyError(cause.message || t('backup.restoreError'))
        } finally {
          setApplying(false)
        }
      }

      return h('section', { className: 'ldg-card', 'data-restore-section': '', 'aria-labelledby': 'ledger-restore-title' },
        h('div', { className: 'ldg-card-head' },
          h('div', {},
            h('h2', { id: 'ledger-restore-title', className: 'ldg-card-title' }, t('backup.restoreTitle')),
            h('p', { className: 'ldg-card-sub' }, t('backup.restoreText')))),
        restoreNotice && h('p', { className: 'ldg-form-saved', role: 'status', 'data-restore-status': '' }, restoreNotice),
        h('div', { className: 'ldg-restore' },
          h('label', { className: 'ldg-file-label' }, t('backup.chooseFile'),
            h('input', {
              type: 'file', className: 'ldg-file-input', accept: '.json,application/json',
              'data-restore-file': '', onChange: chooseFile,
            })),
          h('p', { className: 'ldg-field-hint' }, t('backup.fileHint')),
          previewLoading && h('p', { className: 'ldg-loading', role: 'status' }, t('backup.reading')),
          previewError && h('p', { className: 'ldg-form-error', role: 'alert', 'data-restore-error': '' }, previewError),
          pending && h('div', { className: 'ldg-preview', 'data-restore-preview': '' },
            h('div', { className: 'ldg-preview-head' },
              h('h3', { className: 'ldg-preview-title' }, t('backup.previewTitle')),
              h('span', { className: 'ldg-card-tag' }, pending.name)),
            h('p', { className: 'ldg-preview-meta' }, pending.preview.exportedAt
              ? t('backup.exportedAt', { time: formatSavedTime(pending.preview.exportedAt) })
              : t('backup.exportedAtUnknown')),
            h(BookPreview, { preview: pending.preview, t }),
            h('p', { className: 'ldg-preview-warning' }, t('backup.previewWarning')),
            applyError && h('p', { className: 'ldg-form-error', role: 'alert', 'data-restore-apply-error': '' }, applyError),
            h('div', { className: 'ldg-preview-actions' },
              h('button', {
                type: 'button', className: 'ldg-submit', 'data-restore-confirm': '', disabled: applying,
                onClick: confirmRestore,
              }, t(applying ? 'backup.restoring' : 'backup.confirmRestore')),
              h('button', {
                type: 'button', className: 'ldg-row-btn', 'data-restore-cancel': '', disabled: applying,
                onClick: cancelPreview,
              }, t('edit.cancel'))))))
    }

    /** Settings → 覆盖前快照: view the last pre-overwrite book and swap back to it. */
    function SnapshotCard({ snapshot, failed, onRetry, onLedgerReplaced, t }) {
      const [open, setOpen] = useState(false)
      const [confirming, setConfirming] = useState(false)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')

      // A new snapshot (after any overwrite) supersedes an old confirmation or error.
      useEffect(() => {
        setConfirming(false)
        setError('')
      }, [snapshot?.savedAt])

      const restore = async () => {
        if (!snapshot || busy) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const data = await postJson('/api/ledger/snapshot/restore', {}, t('snapshot.error'))
          onLedgerReplaced(data)
          setNotice(t('snapshot.restored'))
        } catch (cause) {
          setError(cause.message || t('snapshot.error'))
        } finally {
          setBusy(false)
        }
      }

      return h('section', { className: 'ldg-card', 'data-snapshot-section': '', 'aria-labelledby': 'ledger-snapshot-title' },
        h('div', { className: 'ldg-card-head' },
          h('div', {},
            h('h2', { id: 'ledger-snapshot-title', className: 'ldg-card-title' }, t('snapshot.title')),
            h('p', { className: 'ldg-card-sub' }, t('snapshot.subtitle')))),
        failed
          ? h('div', { className: 'ldg-cat-confirm', 'data-snapshot-load-error': '' },
            h('p', { className: 'ldg-form-error', role: 'alert' }, t('snapshot.loadError')),
            h('button', {
              type: 'button', className: 'ldg-row-btn', 'data-snapshot-retry': '',
              onClick: () => { setError(''); setNotice(''); onRetry() },
            }, t('stats.retry')))
          : !snapshot
          ? h('p', { className: 'ldg-snapshot-empty', 'data-snapshot-empty': '' }, t('snapshot.empty'))
          : h(React.Fragment, null,
            h('div', { className: 'ldg-snapshot-body', 'data-snapshot-info': '' },
              h('p', { className: 'ldg-snapshot-meta' }, t('snapshot.savedAt', { time: formatSavedTime(snapshot.savedAt) })),
              h('p', { className: 'ldg-snapshot-meta' }, t('snapshot.summary', {
                count: snapshot.entryCount, expense: formatYuan(snapshot.expenseCents), income: formatYuan(snapshot.incomeCents),
              })),
              h('div', { className: 'ldg-snapshot-actions' },
                h('button', {
                  type: 'button', className: 'ldg-row-btn', 'data-snapshot-view': '', 'aria-expanded': open,
                  onClick: () => setOpen(!open),
                }, t(open ? 'snapshot.hide' : 'snapshot.view')),
                !confirming && h('button', {
                  type: 'button', className: 'ldg-row-btn danger', 'data-snapshot-restore': '',
                  onClick: () => { setConfirming(true); setError(''); setNotice('') },
                }, t('snapshot.restore')))),
            open && h('div', { className: 'ldg-preview', 'data-snapshot-preview': '' },
              h(BookPreview, { preview: snapshot, t, emptyText: t('snapshot.noEntries') })),
            confirming && h('div', { className: 'ldg-cat-confirm', 'data-snapshot-confirm': '' },
              h('p', {}, t('snapshot.confirmText')),
              h('div', { className: 'ldg-cat-confirm-actions' },
                h('button', {
                  type: 'button', className: 'ldg-submit ldg-submit-small', 'data-snapshot-confirm-yes': '',
                  disabled: busy, onClick: restore,
                }, t(busy ? 'snapshot.restoring' : 'snapshot.confirm')),
                h('button', {
                  type: 'button', className: 'ldg-row-btn', 'data-snapshot-confirm-cancel': '', disabled: busy,
                  onClick: () => { setConfirming(false); setError('') },
                }, t('edit.cancel')))),
            error && h('p', { className: 'ldg-form-error', role: 'alert', 'data-snapshot-error': '' }, error),
            notice && h('p', { className: 'ldg-form-saved', role: 'status', 'data-snapshot-status': '' }, notice)))
    }

    function EntryRow({ entry, timeText = entry.occurredAt.slice(11, 16), actions, onOpen }) {
      return h('li', {
        className: 'ldg-recent-item', 'data-entry-id': entry.id, 'data-category-id': entry.categoryId,
        ...(onOpen ? { onClick: onOpen } : {}),
      },
      h(CategoryDot, { category: { color: entry.categoryColor, icon: entry.categoryIcon }, size: 22 }),
      h('div', { className: 'ldg-recent-main' },
        h('div', { className: 'ldg-recent-title' },
          h('span', {}, entry.categoryName),
          entry.note && h('span', { className: 'ldg-recent-note' }, entry.note),
          actions && h('span', { className: 'ldg-row-actions' }, actions)),
        h('div', { className: 'ldg-recent-time' }, timeText)),
      h('span', { className: `ldg-recent-amount ${entry.type}` },
        `${entry.type === 'income' ? '+' : '−'}¥${formatYuan(entry.amountCents)}`))
    }

    /** Shared month picker for 明细 and 统计; a future month is never accepted. */
    function MonthSwitcher({ month, currentMonth, onChange, t }) {
      const [draft, setDraft] = useState(month)
      useEffect(() => { setDraft(month) }, [month])
      const valid = /^[0-9]{4}-(0[1-9]|1[0-2])$/
      return h('div', { className: 'ldg-month-nav' },
        h('button', {
          type: 'button', className: 'ldg-month-btn', 'aria-label': t('details.prevMonth'),
          onClick: () => onChange(shiftMonth(month, -1)),
        }, '‹'),
        h('input', {
          className: 'ldg-input ldg-month-input', type: 'month', 'aria-label': t('details.monthLabel'),
          max: currentMonth, value: draft,
          onChange: event => {
            const value = event.target.value
            if (valid.test(value) && value > currentMonth) {
              setDraft(month)
              return
            }
            setDraft(value)
            if (valid.test(value)) onChange(value)
          },
          onBlur: () => { if (!valid.test(draft)) setDraft(month) },
        }),
        h('button', {
          type: 'button', className: 'ldg-month-btn', 'aria-label': t('details.nextMonth'),
          disabled: month >= currentMonth, onClick: () => onChange(shiftMonth(month, 1)),
        }, '›'))
    }

    const statsKindCopy = (type, t) => ({
      word: t(type === 'expense' ? 'stats.expenseWord' : 'stats.incomeWord'),
      tag: t(type === 'expense' ? 'stats.onlyExpense' : 'stats.onlyIncome'),
    })

    function StatsCardHeader({ title, subtitle, tag }) {
      return h('div', { className: 'ldg-card-head' },
        h('div', {},
          h('h3', { className: 'ldg-card-title' }, title),
          h('p', { className: 'ldg-card-sub' }, subtitle)),
        h('span', { className: 'ldg-card-tag' }, tag))
    }

    function CategoryShareCard({ stats, t }) {
      const { word, tag } = statsKindCopy(stats.type, t)
      return h('section', { className: 'ldg-card ldg-stats-card', 'data-stats-share': '' },
        h(StatsCardHeader, {
          title: t('stats.shareTitle'),
          subtitle: t('stats.shareSubtitle', { type: word }),
          tag,
        }),
        h('div', { className: 'ldg-share-bar', 'aria-hidden': true },
          stats.categories.map(category => h('span', {
            key: category.categoryId, className: 'ldg-share-seg', 'data-share-segment': category.categoryId,
            style: { flexGrow: category.amountCents, backgroundColor: category.color },
          }))),
        h('ul', { className: 'ldg-share-legend' },
          stats.categories.map(category => h('li', {
            key: category.categoryId, className: 'ldg-share-item',
            'data-share-category': category.categoryId, 'data-share-cents': category.amountCents,
            'data-share-bps': category.shareBps,
          },
          h('span', { className: 'ldg-share-name' },
            h(CategoryDot, { category, size: 18 }), h('span', {}, category.name)),
          h('span', { className: 'ldg-share-value' }, `${formatShare(category.shareBps)} · ¥${formatYuan(category.amountCents)}`)))))
    }

    function CategoryRankingCard({ stats, t }) {
      const { word, tag } = statsKindCopy(stats.type, t)
      const maxCents = stats.categories[0]?.amountCents || 1
      return h('section', { className: 'ldg-card ldg-stats-card', 'data-stats-ranking': '' },
        h(StatsCardHeader, {
          title: t('stats.rankTitle'),
          subtitle: t('stats.rankSubtitle', { type: word }),
          tag,
        }),
        h('ol', { className: 'ldg-rank-list' }, stats.categories.map((category, index) => h('li', {
          key: category.categoryId, className: 'ldg-rank-item', 'data-rank-category': category.categoryId,
          'data-rank-cents': category.amountCents,
        },
        h('span', { className: 'ldg-rank-no', 'aria-hidden': true }, String(index + 1).padStart(2, '0')),
        h(CategoryDot, { category, size: 20 }),
        h('div', { className: 'ldg-rank-main' },
          h('div', { className: 'ldg-rank-line' },
            h('span', { className: 'ldg-rank-name' }, category.name),
            h('span', { className: 'ldg-rank-meta' }, t('stats.rankMeta', { count: category.count, share: formatShare(category.shareBps) }))),
          h('div', { className: 'ldg-rank-track', 'aria-hidden': true },
            h('span', {
              className: 'ldg-rank-fill',
              style: { width: `${category.amountCents / maxCents * 100}%`, backgroundColor: category.color },
            }))),
        h('span', { className: 'ldg-rank-amount' }, `¥${formatYuan(category.amountCents)}`)))))
    }

    function DailyTrendCard({ stats, t }) {
      const { word, tag } = statsKindCopy(stats.type, t)
      const maxCents = Math.max(1, ...stats.daily.map(day => day.amountCents))
      const peak = stats.daily.find(day => day.amountCents === maxCents)
      const activeDays = stats.daily.filter(day => day.amountCents > 0).length
      return h('section', { className: 'ldg-card ldg-stats-card', 'data-stats-trend': '' },
        h(StatsCardHeader, {
          title: t('stats.trendTitle'),
          subtitle: t('stats.trendSubtitle', { type: word }),
          tag,
        }),
        h('div', { className: 'ldg-trend-chart' },
          h('div', { className: 'ldg-trend-scale', 'aria-hidden': true },
            h('span', {}, `¥${formatYuan(maxCents)}`),
            h('span', {}, `¥${formatYuan(Math.round(maxCents / 2))}`),
            h('span', {}, '¥0.00')),
          h('div', {
            className: 'ldg-trend-plot', role: 'list',
            'aria-label': t('stats.trendListLabel', { month: formatMonthLabel(stats.month, t), type: word }),
            style: { '--ldg-trend-days': stats.daily.length },
          }, stats.daily.map(day => {
            const showLabel = day.day === 1 || day.day % 5 === 0 || day.day === stats.daily.length
            const height = day.amountCents === 0 ? 0 : Math.max(3, Math.round(day.amountCents / maxCents * 100))
            return h('div', {
              key: day.date, className: `ldg-trend-col${day.amountCents === maxCents && maxCents > 0 ? ' peak' : ''}`,
              'data-trend-date': day.date, 'data-trend-cents': day.amountCents,
              role: 'listitem',
              'aria-label': t('stats.trendItemAria', {
                date: formatDayLabel(day.date, t),
                amount: formatYuan(day.amountCents),
                count: t('stats.entryCount', { count: day.count }),
              }),
            },
            h('div', { className: 'ldg-trend-slot', 'aria-hidden': true },
              day.amountCents > 0 && h('span', { className: 'ldg-trend-bar', style: { height: `${height}%` } })),
            h('span', { className: 'ldg-trend-day', 'aria-hidden': true }, showLabel ? String(day.day) : ''))
          }))),
        h('div', { className: 'ldg-trend-foot' },
          peak && h('span', { 'data-stats-peak': '' },
            t('stats.trendPeak', { date: formatDayLabel(peak.date, t), amount: formatYuan(peak.amountCents) })),
          h('span', {}, t('stats.trendActive', { type: word, count: activeDays }))))
    }

    /** 统计 reads exact per-type monthly statistics from the Host domain service. */
    function StatsView({ revision, t }) {
      const currentMonth = formatLocalMinute(new Date()).slice(0, 7)
      const [month, setMonth] = useState(currentMonth)
      const [type, setType] = useState('expense')
      const query = new URLSearchParams({ month, type })
      const { data: stats, failed, retry } = useLedgerJson(`/api/ledger/stats?${query}`, revision)
      const data = stats && stats.month === month && stats.type === type ? stats : null
      const isCurrentMonth = month === currentMonth
      let body
      if (failed) {
        body = h('section', { className: 'ldg-card ldg-detail-empty ldg-fade', 'data-stats-error': '' },
          h('div', { className: 'ldg-empty-mark' }, h(Glyph, { name: 'bar', size: 26 })),
          h('h3', { className: 'ldg-empty-title' }, t('stats.loadErrorTitle')),
          h('p', { className: 'ldg-empty-text' }, t('stats.loadError')),
          h('button', {
            type: 'button', className: 'ldg-submit ldg-submit-small',
            onClick: retry,
          }, t('stats.retry')))
      } else if (!data) {
        body = h('section', { className: 'ldg-card', 'data-stats-loading': '' },
          h('p', { className: 'ldg-loading', role: 'status' }, t('stats.loading')))
      } else if (data.entryCount === 0) {
        body = h('section', { className: 'ldg-card ldg-detail-empty ldg-fade', 'data-stats-empty': 'month' },
          h('div', { className: 'ldg-empty-mark' }, h(Glyph, { name: 'bar', size: 26 })),
          h('h3', { className: 'ldg-empty-title' }, t('empty.statsTitle')),
          h('p', { className: 'ldg-empty-text' }, t('empty.statsBody')))
      } else if (data.totalCents === 0) {
        const expenseEmpty = data.type === 'expense'
        body = h('section', { className: 'ldg-card ldg-detail-empty ldg-fade', 'data-stats-empty': 'type' },
          h('div', { className: 'ldg-empty-mark' }, h(Glyph, { name: 'bar', size: 26 })),
          h('h3', { className: 'ldg-empty-title' }, t(expenseEmpty ? 'stats.zeroExpenseTitle' : 'stats.zeroIncomeTitle')),
          h('p', { className: 'ldg-empty-text' }, t(expenseEmpty ? 'stats.zeroExpenseBody' : 'stats.zeroIncomeBody')))
      } else {
        body = h('div', { className: 'ldg-stats-charts', 'data-stats-charts': '', 'data-stats-type': data.type },
          h('div', { className: 'ldg-stats-grid' },
            h(CategoryShareCard, { stats: data, t }),
            h(CategoryRankingCard, { stats: data, t })),
          h(DailyTrendCard, { stats: data, t }))
      }
      const totals = [
        {
          type: 'expense', amount: data?.expenseCents, count: data?.expenseCount,
          label: isCurrentMonth ? 'stats.expenseTotalNow' : 'stats.expenseTotal',
          meta: 'stats.expenseMeta',
        },
        {
          type: 'income', amount: data?.incomeCents, count: data?.incomeCount,
          label: isCurrentMonth ? 'stats.incomeTotalNow' : 'stats.incomeTotal',
          meta: 'stats.incomeMeta',
        },
      ]

      return h('section', {
        className: 'ldg-stack', role: 'tabpanel', 'data-ledger-view': 'stats',
        id: 'ledger-panel-stats', 'aria-labelledby': 'ledger-tab-stats',
      },
      h('section', { className: 'ldg-card ldg-stats-hero', 'aria-labelledby': 'ledger-stats-title' },
        h('div', { className: 'ldg-card-head ldg-details-head' },
          h('div', {},
            h('h2', { id: 'ledger-stats-title', className: 'ldg-card-title' }, t('stats.title')),
            h('p', { className: 'ldg-card-sub' }, formatMonthLabel(month, t))),
          h(MonthSwitcher, { month, currentMonth, onChange: setMonth, t })),
        h('div', { className: 'ldg-stats-totals' },
          totals.map(item => h('div', {
            key: item.type, className: 'ldg-stats-total', 'data-stats-total': item.type,
          },
          h('span', { className: 'ldg-stats-total-label' }, t(item.label)),
          h('strong', { className: 'ldg-stats-total-figure', 'data-stats-figure': item.type },
            data ? `¥${formatYuan(item.amount)}` : '—'),
          h('span', { className: 'ldg-stats-total-meta', 'data-stats-count': item.type },
            data ? t(item.meta, { count: item.count }) : '')))),
        h('p', { className: 'ldg-stats-note' }, t('stats.separateNote'))),
      h('div', { className: 'ldg-stats-toolbar' },
        h('p', { className: 'ldg-stats-toolbar-title' }, t('stats.breakdown')),
        h('div', { className: 'ldg-type-switch', role: 'group', 'aria-label': t('stats.switchLabel') },
          ['expense', 'income'].map(kind => h('button', {
            key: kind, type: 'button', className: 'ldg-type-btn', 'data-stats-kind': kind,
            'aria-pressed': type === kind, onClick: () => setType(kind),
          }, t(kind === 'expense' ? 'stats.viewExpense' : 'stats.viewIncome'))))),
      body)
    }

    function CategoryDot({ category, size }) {
      return h('span', {
        className: 'ldg-pick-dot', 'aria-hidden': true,
        style: { '--ldg-pick-color': category?.color ?? '#8c8378', width: size, height: size },
      }, h(Glyph, { name: category?.icon ?? 'more', size: Math.round(size * 0.62) }))
    }

    function QuickView({ book, summary, t, onSaved, onCategoryChanged }) {
      const [type, setType] = useState('expense')
      const [amount, setAmount] = useState('')
      const [categoryId, setCategoryId] = useState(() => firstCategoryId(book, 'expense'))
      const [detailsOpen, setDetailsOpen] = useState(false)
      const [occurredAt, setOccurredAt] = useState(() => formatLocalMinute(new Date()))
      const [timeEdited, setTimeEdited] = useState(false)
      const [note, setNote] = useState('')
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [saved, setSaved] = useState('')
      const [addingCategory, setAddingCategory] = useState(false)
      const [categorySaving, setCategorySaving] = useState(false)
      const [categoryError, setCategoryError] = useState('')
      const [categoryNotice, setCategoryNotice] = useState('')

      const categories = (book?.categories ?? []).filter(category => category.type === type)
      const selectedCategory = categories.find(category => category.id === categoryId)
      const effectiveCategoryId = selectedCategory ? categoryId : categories[0]?.id ?? ''

      const switchType = (next) => {
        if (next === type) return
        setType(next)
        setCategoryId(firstCategoryId(book, next))
        setError('')
        setAddingCategory(false)
        setCategoryError('')
        setCategoryNotice('')
      }

      // Add a category without leaving Quick Entry. The saved category is
      // selected immediately so the user can record this entry right away.
      const submitCategory = async (fields) => {
        if (categorySaving) return
        setCategorySaving(true)
        setCategoryError('')
        setCategoryNotice('')
        try {
          const data = await postJson('/api/ledger/category', { action: 'add', type, ...fields }, t('settings.error'))
          await onCategoryChanged(data)
          setCategoryId(data.category.id)
          setAddingCategory(false)
          setCategoryNotice(t('quick.categoryAdded', { name: data.category.name }))
        } catch (cause) {
          setCategoryError(cause.message || t('settings.error'))
        } finally {
          setCategorySaving(false)
        }
      }

      const submit = async (event) => {
        event.preventDefault()
        if (saving) return
        setError('')
        setSaved('')
        const trimmed = amount.trim()
        if (!trimmed) { setError(t('quick.amountRequired')); return }
        if (!effectiveCategoryId) { setError(t('quick.categoryRequired')); return }
        setSaving(true)
        try {
          const response = await fetch('/api/ledger/entries', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({
              type, amount: trimmed, categoryId: effectiveCategoryId,
              occurredAt: timeEdited && occurredAt ? occurredAt : formatLocalMinute(new Date()),
              note,
            }),
          })
          const data = await response.json()
          if (!response.ok || !data.ok) throw new Error(data.message || t('quick.saveError'))
          onSaved(data)
          setAmount('')
          setType('expense')
          setCategoryId(firstCategoryId(book, 'expense'))
          setNote('')
          setOccurredAt(formatLocalMinute(new Date()))
          setTimeEdited(false)
          setDetailsOpen(false)
          setSaved(t('quick.saved'))
        } catch (cause) {
          setError(cause.message || t('quick.saveError'))
        } finally {
          setSaving(false)
        }
      }

      const currentMonth = summary?.month ?? formatLocalMinute(new Date()).slice(0, 7)
      const recent = summary?.recentEntries ?? []
      const empty = !book || book.entries.length === 0

      return h('section', {
        className: 'ldg-stack', role: 'tabpanel', 'data-ledger-view': 'quick',
        id: 'ledger-panel-quick', 'aria-labelledby': 'ledger-tab-quick',
      },
      h('section', { className: 'ldg-card ldg-form-card' },
        h('div', { className: 'ldg-card-head ldg-form-head' },
          h('div', {},
            h('h2', { className: 'ldg-card-title' }, t('quick.title')),
            h('p', { className: 'ldg-card-sub' }, t('quick.subtitle'))),
          h('div', { className: 'ldg-type-switch', role: 'group', 'aria-label': t('quick.title') },
            ['expense', 'income'].map(kind => h('button', {
              key: kind, type: 'button', className: 'ldg-type-btn',
              'aria-pressed': type === kind, onClick: () => switchType(kind),
            }, t(`quick.${kind}`))))),
        h('form', { noValidate: true, onSubmit: submit },
          h('label', { className: 'ldg-amount-wrap' },
            h('span', { className: 'ldg-currency', 'aria-hidden': true }, '¥'),
            h('span', { className: 'ldg-sr-only' }, t('quick.amountLabel')),
            h('input', {
              className: 'ldg-amount', name: 'amount', type: 'text', inputMode: 'decimal',
              autoComplete: 'off', placeholder: '0.00', 'aria-label': t('quick.amountLabel'),
              value: amount, onChange: event => setAmount(event.target.value),
            })),
          h('fieldset', { className: 'ldg-fieldset' },
            h('legend', { className: 'ldg-picker-legend' }, t('quick.categoryLabel')),
            h('div', { className: 'ldg-pick-grid' }, categories.map(category => h('button', {
              key: category.id, type: 'button', className: 'ldg-pick',
              'aria-pressed': effectiveCategoryId === category.id,
              onClick: () => { setCategoryId(category.id); setError('') },
            },
            h(CategoryDot, { category, size: 22 }),
            h('span', { className: 'ldg-cat-name' }, category.name)))),
            h('div', { className: 'ldg-quick-cat-add' },
              h('button', {
                type: 'button', className: 'ldg-row-btn', 'aria-expanded': addingCategory,
                'aria-controls': 'ledger-quick-category-form', 'data-quick-cat-add-toggle': '',
                onClick: () => {
                  setAddingCategory(!addingCategory)
                  setCategoryError('')
                  setCategoryNotice('')
                },
              }, t(addingCategory ? 'settings.addClose' : 'settings.addOpen')),
              addingCategory && h('div', { id: 'ledger-quick-category-form', 'data-quick-cat-form-wrap': '' },
                h(CategoryForm, {
                  mode: 'add', type, initial: null, saving: categorySaving, error: categoryError, embedded: true,
                  onCancel: () => { setAddingCategory(false); setCategoryError('') },
                  onSubmit: submitCategory, t,
                })),
              categoryNotice && h('p', { className: 'ldg-form-saved', role: 'status', 'data-quick-cat-notice': '' }, categoryNotice))),
          h('div', { className: 'ldg-more' },
            h('button', {
              type: 'button', className: 'ldg-more-toggle', 'aria-expanded': detailsOpen,
              'aria-controls': 'ledger-quick-details',
              onClick: () => {
                if (!detailsOpen && !timeEdited) setOccurredAt(formatLocalMinute(new Date()))
                setDetailsOpen(!detailsOpen)
              },
            }, t(detailsOpen ? 'quick.moreOpen' : 'quick.moreClosed')),
            detailsOpen && h('div', { id: 'ledger-quick-details', className: 'ldg-more-body' },
              h('label', { className: 'ldg-field' }, t('quick.timeLabel'),
                h('input', {
                  className: 'ldg-input', name: 'occurredAt', type: 'datetime-local',
                  value: occurredAt,
                  onChange: event => { setOccurredAt(event.target.value); setTimeEdited(true) },
                })),
              h('label', { className: 'ldg-field' }, t('quick.noteLabel'),
                h('input', {
                  className: 'ldg-input', name: 'note', type: 'text', placeholder: t('quick.notePlaceholder'),
                  value: note, onChange: event => setNote(event.target.value),
                })))),
          h('div', { className: 'ldg-form-actions' },
            h('button', { className: 'ldg-submit', type: 'submit', disabled: saving || !book },
              t(saving ? 'quick.saving' : 'quick.save')),
            error && h('p', { className: 'ldg-form-error', role: 'alert' }, error),
            saved && h('p', { className: 'ldg-form-saved', role: 'status' }, saved)))),
      h('section', { className: 'ldg-card', 'aria-labelledby': 'ledger-summary-title' },
        h('div', { className: 'ldg-card-head' },
          h('div', {},
            h('h2', { id: 'ledger-summary-title', className: 'ldg-card-title' }, t('summary.title')),
            h('p', { className: 'ldg-card-sub' }, formatMonthLabel(currentMonth, t))),
          h('span', { className: 'ldg-card-tag' }, t('summary.count', { count: summary?.expenseCount ?? 0 }))),
        h('div', { className: 'ldg-summary-figure' }, `¥${formatYuan(summary?.expenseCents ?? 0)}`),
        h('div', { className: 'ldg-summary-meta' },
          h('span', {}, t('summary.income', { amount: formatYuan(summary?.incomeCents ?? 0) })),
          h('span', {}, t('summary.total', { count: summary?.entryCount ?? 0 })))),
      empty
        ? h('section', { className: 'ldg-card ldg-empty' },
          h('div', { className: 'ldg-empty-mark' }, h(Glyph, { name: 'pen', size: 26 })),
          h('h3', { className: 'ldg-empty-title' }, t('recent.emptyTitle')),
          h('p', { className: 'ldg-empty-text' }, t('recent.emptyBody')),
          h('p', { className: 'ldg-card-sub' }, t('recent.emptyMeta')))
        : h('section', { className: 'ldg-card', 'aria-labelledby': 'ledger-recent-title' },
          h('div', { className: 'ldg-card-head' },
            h('div', {},
              h('h2', { id: 'ledger-recent-title', className: 'ldg-card-title' }, t('recent.title')),
              h('p', { className: 'ldg-card-sub' }, t('recent.subtitle'))),
            h('span', { className: 'ldg-card-tag' }, t('summary.total', { count: summary?.entryCount ?? 0 }))),
          h('ul', { className: 'ldg-recent-list' }, recent.map(entry =>
            h(EntryRow, { key: entry.id, entry, timeText: formatEntryTime(entry.occurredAt) })))))
    }

    function Categories({ book, failed, t }) {
      return h('section', { className: 'ldg-card', 'aria-labelledby': 'ledger-categories-title' },
        h('div', { className: 'ldg-card-head' },
          h('div', {},
            h('h2', { id: 'ledger-categories-title', className: 'ldg-card-title' }, t('categories.title')),
            h('p', { className: 'ldg-card-sub' }, t('categories.subtitle'))),
          book && h('span', { className: 'ldg-card-tag' }, t('categories.count', { count: book.categories.length }))),
        h('div', { className: 'ldg-cat-columns' }, ['expense', 'income'].map(kind => {
          const items = (book?.categories ?? []).filter(category => category.type === kind)
          return h('section', { key: kind, 'aria-label': t(`categories.${kind}`), 'data-category-kind': kind },
            h('h3', { className: 'ldg-cat-title' }, t(`categories.${kind}`), h('span', {}, t(`categories.${kind}Count`, { count: items.length }))),
            h('ul', { className: 'ldg-cats' }, items.map(category => h('li', {
              key: category.id, 'data-category': category.name, title: category.system ? t('categories.other') : category.name,
            },
            h(CategoryDot, { category, size: 23 }),
            h('span', { className: 'ldg-cat-name' }, category.name)))))
        })),
        !book && !failed && h('p', { className: 'ldg-loading', role: 'status' }, t('loading')))
    }

    /** Edit one 账目 in place, reusing all Host validation rules. */
    function EditForm({ entry, book, onCancel, onSaved, t }) {
      const [type, setType] = useState(entry.type)
      const [amount, setAmount] = useState(String(entry.amountCents / 100))
      const [categoryId, setCategoryId] = useState(entry.categoryId)
      const [occurredAt, setOccurredAt] = useState(entry.occurredAt)
      const [note, setNote] = useState(entry.note)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')

      useEffect(() => {
        setType(entry.type)
        setAmount(String(entry.amountCents / 100))
        setCategoryId(entry.categoryId)
        setOccurredAt(entry.occurredAt)
        setNote(entry.note)
      }, [entry.id])

      const categories = (book?.categories ?? []).filter(category => category.type === type)
      const submit = async (event) => {
        event.preventDefault()
        setError('')
        if (saving) return
        setSaving(true)
        try {
          const response = await fetch('/api/ledger/entry/update', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ id: entry.id, type, amount, categoryId, occurredAt, note }),
          })
          const data = await response.json()
          if (!response.ok || !data.ok) throw new Error(data.message || t('quick.saveError'))
          onSaved(data)
        } catch (cause) {
          setError(cause.message || t('quick.saveError'))
        } finally {
          setSaving(false)
        }
      }

      return h('form', {
        className: 'ldg-edit-panel', 'data-edit-form': '', onSubmit: submit,
        'aria-label': t('edit.open'),
      },
      h('div', { className: 'ldg-edit-type', role: 'group', 'aria-label': t('quick.categoryLabel') },
        ['expense', 'income'].map(kind => h('button', {
          key: kind, type: 'button', className: 'ldg-type-btn', 'aria-pressed': type === kind,
          onClick: () => {
            setType(kind)
            setCategoryId(firstCategoryId(book, kind))
          },
        }, t(`quick.${kind}`)))),
      h('div', { className: 'ldg-edit-cats', role: 'group', 'aria-label': t('quick.categoryLabel') },
        categories.map(category => h('button', {
          key: category.id, type: 'button', className: 'ldg-edit-btn', 'aria-pressed': categoryId === category.id,
          onClick: () => setCategoryId(category.id),
        }, h(CategoryDot, { category, size: 16 }), h('span', {}, category.name)))),
      h('div', { className: 'ldg-edit-fields' },
        h('label', { className: 'ldg-field' }, t('quick.amountLabel'),
          h('input', {
            className: 'ldg-input', name: 'amount', type: 'text', inputMode: 'decimal',
            value: amount, onChange: event => setAmount(event.target.value),
          })),
        h('label', { className: 'ldg-field' }, t('quick.timeLabel'),
          h('input', {
            className: 'ldg-input', name: 'occurredAt', type: 'datetime-local',
            value: occurredAt, onChange: event => setOccurredAt(event.target.value),
          })),
        h('label', { className: 'ldg-field', style: { gridColumn: '1 / -1' } }, t('quick.noteLabel'),
          h('input', {
            className: 'ldg-input', name: 'note', type: 'text',
            value: note, onChange: event => setNote(event.target.value),
          }))),
      h('div', { className: 'ldg-edit-actions' },
        h('button', { className: 'ldg-submit', type: 'submit', disabled: saving },
          t(saving ? 'edit.saving' : 'edit.save')),
        h('button', { className: 'ldg-row-btn', type: 'button', onClick: e => { e.preventDefault(); onCancel() } }, t('edit.cancel')),
        error && h('p', { className: 'ldg-form-error', role: 'alert' }, error)))
    }

    /** 明细 reads its grouped, filtered data from the Host domain service. */
    function DetailsView({ book, revision, restoreEpoch, onBookChange, t }) {
      const currentMonth = formatLocalMinute(new Date()).slice(0, 7)
      const [month, setMonth] = useState(currentMonth)
      const [categoryId, setCategoryId] = useState('')
      const [editingId, setEditingId] = useState('')
      const [undo, setUndo] = useState(null)
      const undoTimer = useRef(null)
      const query = new URLSearchParams({ month })
      if (categoryId) query.set('categoryId', categoryId)
      const { data: details, failed } = useLedgerJson(`/api/ledger/details?${query}`, revision)

      useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current) }, [])

      // A restore replaces every 账目: an old 5-second undo token must never fire
      // into the new book, and any inline edit form belongs to a vanished entry.
      useEffect(() => {
        setEditingId('')
        setUndo(null)
        if (undoTimer.current) { clearTimeout(undoTimer.current); undoTimer.current = null }
      }, [restoreEpoch])

      const bump = () => { onBookChange() }

      // A deleted 分类 cannot stay selected as a filter; clear it so the whole month shows.
      useEffect(() => {
        if (categoryId && book && !book.categories.some(category => category.id === categoryId)) setCategoryId('')
      }, [book, categoryId])

      const emptyTitle = details?.monthEntryCount === 0 ? 'empty.detailsTitle' : 'details.filteredEmptyTitle'
      const emptyBody = details?.monthEntryCount === 0 ? 'empty.detailsBody' : 'details.filteredEmptyBody'

      const removeEntry = async (entry) => {
        setEditingId('')
        try {
          const response = await fetch('/api/ledger/entries', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'delete', id: entry.id }),
          })
          const data = await response.json()
          if (!response.ok || !data.ok) throw new Error(data.message || t('quick.saveError'))
          bump()
          if (undoTimer.current) clearTimeout(undoTimer.current)
          const wait = Math.max(0, data.expiresAt - Date.now())
          setUndo(data)
          undoTimer.current = setTimeout(() => setUndo(null), wait)
        } catch { /* a failed delete leaves the list untouched */ }
      }

      const undoDelete = async () => {
        if (!undo) return
        if (undoTimer.current) clearTimeout(undoTimer.current)
        setUndo(null)
        try {
          const response = await fetch('/api/ledger/entries', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ action: 'restore', token: undo.token }),
          })
          const data = await response.json()
          if (!response.ok || !data.ok) throw new Error(data.message || t('quick.saveError'))
          bump()
        } catch { /* the undo window may have expired on the Host */ }
      }

      return h('section', {
        className: 'ldg-stack', role: 'tabpanel', 'data-ledger-view': 'details',
        id: 'ledger-panel-details', 'aria-labelledby': 'ledger-tab-details',
      },
      h('section', { className: 'ldg-card', 'aria-labelledby': 'ledger-details-title' },
        h('div', { className: 'ldg-card-head ldg-details-head' },
          h('div', {},
            h('h2', { id: 'ledger-details-title', className: 'ldg-card-title' }, t('nav.details.label')),
            h('p', { className: 'ldg-card-sub' }, formatMonthLabel(month, t))),
          h(MonthSwitcher, { month, currentMonth, onChange: setMonth, t })),
        h('div', { className: 'ldg-details-sums' },
          h('span', { 'data-month-subtotal': 'expense' }, t('details.summaryExpense', { amount: formatYuan(details?.expenseCents ?? 0) })),
          h('span', { 'data-month-subtotal': 'income' }, t('details.summaryIncome', { amount: formatYuan(details?.incomeCents ?? 0) }))),
        h('div', { className: 'ldg-filter-wrap', role: 'group', 'aria-label': t('details.filterLabel') },
          h('div', { className: 'ldg-filter-list' },
            h('button', {
              type: 'button', className: 'ldg-filter', 'aria-pressed': categoryId === '',
              'data-filter-category': '', onClick: () => setCategoryId(''),
            }, t('details.allCategories')),
          h('div', { className: 'ldg-filter-groups' }, ['expense', 'income'].map(kind =>
            h('div', { key: kind, 'data-filter-kind': kind },
              h('span', { className: 'ldg-filter-group-label' }, t(`categories.${kind}`)),
              h('div', { className: 'ldg-filter-list' },
                (book?.categories ?? []).filter(category => category.type === kind).map(category => h('button', {
                  key: category.id, type: 'button', className: 'ldg-filter',
                  'aria-pressed': categoryId === category.id, 'data-filter-category': category.id,
                  onClick: () => setCategoryId(category.id),
                }, h(CategoryDot, { category, size: 16 }), h('span', {}, category.name))))))))),
        failed
          ? h('p', { className: 'ldg-api-msg', role: 'status' }, t('loadError'))
          : !details
            ? h('p', { className: 'ldg-loading', role: 'status' }, t('details.loading'))
            : details.entryCount === 0
              ? h('div', { className: 'ldg-detail-empty' },
                h('div', { className: 'ldg-empty-mark' }, h(Glyph, { name: 'list', size: 26 })),
                h('h3', { className: 'ldg-empty-title' }, t(emptyTitle)),
                h('p', { className: 'ldg-empty-text' }, t(emptyBody)))
              : h('div', { className: 'ldg-days' }, details.days.map(day => h('section', {
                key: day.date, className: 'ldg-day', 'data-day': day.date,
              },
              h('div', { className: 'ldg-day-head' },
                h('h3', { className: 'ldg-day-title' }, formatDayLabel(day.date, t)),
                h('div', { className: 'ldg-day-subtotals' },
                  h('span', { className: 'ldg-day-expense', 'data-subtotal': 'expense' },
                    t('details.expenseSubtotal', { amount: formatYuan(day.expenseCents) })),
                  h('span', { className: 'ldg-day-income', 'data-subtotal': 'income' },
                    t('details.incomeSubtotal', { amount: formatYuan(day.incomeCents) })))),
              h('ul', { className: 'ldg-recent-list' }, day.entries.map(entry => h('li', { key: entry.id },
                h(EntryRow, {
                  entry,
                  onOpen: () => setEditingId(editingId === entry.id ? '' : entry.id),
                  actions: [
                    h('button', {
                      key: 'edit', type: 'button', className: 'ldg-row-btn', 'aria-label': t('edit.open'),
                      'aria-expanded': editingId === entry.id,
                      onClick: event => { event.stopPropagation(); setEditingId(editingId === entry.id ? '' : entry.id) },
                    }, t('edit.open')),
                    h('button', {
                      key: 'delete', type: 'button', className: 'ldg-row-btn danger', 'aria-label': t('edit.delete'),
                      onClick: event => { event.stopPropagation(); removeEntry(entry) },
                    }, t('edit.delete')),
                  ],
                }),
                editingId === entry.id && h(EditForm, {
                  entry, book, t, onCancel: () => setEditingId(''),
                  onSaved: () => { setEditingId(''); bump() },
                }))))))),
        undo && h('div', { className: 'ldg-undo-bar', role: 'status', 'data-undo-token': undo.token },
          h('span', {}, t('edit.deleteConfirm'), h('span', { className: 'ldg-undo-bar-note' }, ' · ', t('edit.undoNote'))),
          h('button', { type: 'button', className: 'ldg-submit', onClick: undoDelete }, t('edit.undo')))))
    }

    function LedgerPage({ t }) {
      const [active, setActive] = useState(() => {
        try {
          const saved = window.sessionStorage.getItem(VIEW_KEY)
          return NAV.some(item => item.id === saved) ? saved : 'quick'
        } catch { return 'quick' }
      })
      const [book, setBook] = useState(null)
      const [summary, setSummary] = useState(null)
      const [snapshot, setSnapshot] = useState(null)
      const [failed, setFailed] = useState(false)
      const [dataRevision, setDataRevision] = useState(0)
      const [restoreEpoch, setRestoreEpoch] = useState(0)
      const [snapshotFailed, setSnapshotFailed] = useState(false)
      const [today] = useState(() => todayLabel(new Date()))
      const navRefs = useRef({})

      useEffect(() => {
        try { window.sessionStorage.setItem(VIEW_KEY, active) } catch { /* storage can be unavailable */ }
      }, [active])

      // One read from the Host's public ledger seam. Aborting on unmount stops
      // a late response from changing the page after navigation or unload.
      // The snapshot is auxiliary: a missing or failing snapshot route must
      // never leave Quick Entry disabled or hide the book and its categories.
      const refreshSnapshot = () => {
        setSnapshotFailed(false)
        fetch('/api/ledger/snapshot', { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then(async response => {
            const data = await response.json()
            if (!response.ok || !data.ok) throw new Error(data.message || 'ledger unavailable')
            setSnapshot(data.snapshot ?? null)
          })
          .catch(() => setSnapshotFailed(true))
      }
      useEffect(() => {
        const controller = new AbortController()
        let live = true
        const read = async (url) => {
          const response = await fetch(url, { credentials: 'same-origin', headers: { accept: 'application/json' }, signal: controller.signal })
          const data = await response.json()
          if (!response.ok || !data.ok) throw new Error(data.message || 'ledger unavailable')
          return data
        }
        Promise.all([read('/api/ledger/ledger'), read('/api/ledger/summary')])
          .then(([data, nextSummary]) => {
            if (live) {
              setBook(data)
              setSummary(nextSummary)
              setFailed(false)
              refreshSnapshot()
            }
          })
          .catch(error => { if (live && error.name !== 'AbortError') setFailed(true) })
        return () => { live = false; controller.abort() }
      }, [])

      // Saved entries and their summary come back from the same Host domain
      // service call, so the home page updates without a second round trip.
      const handleSaved = (result) => {
        setBook(current => current ? { ...current, entries: [...current.entries, result.entry] } : current)
        setSummary(result.summary)
        setDataRevision(revision => revision + 1)
      }

      // Re-read book + summary after an edit, delete, undo or 分类 change so
      // detail rows, home summary and settings usage counts never drift apart.
      const reloadLedger = () => {
        setDataRevision(revision => revision + 1)
        const read = url => fetch(url, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          .then(response => response.json())
        return Promise.all([read('/api/ledger/ledger'), read('/api/ledger/summary')])
          .then(([ledgerData, summaryData]) => {
            if (ledgerData.ok) setBook(ledgerData)
            if (summaryData.ok) setSummary(summaryData)
          })
          .catch(() => { /* the next reload will show the fresh summary */ })
      }
      // A 分类 change can rename what old 账目 show or move them to 「其他」.
      const handleCategoriesChanged = (result) => {
        if (result.ledger) setBook(result.ledger)
        return reloadLedger()
      }
      // A 完整备份 overwrite or snapshot restore replaces the whole book: home,
      // 明细, 分类 usage and the snapshot card all read this one new state.
      const handleLedgerReplaced = (result) => {
        if (result.ledger) setBook(result.ledger)
        if (result.summary) setSummary(result.summary)
        setSnapshot(result.snapshot ?? null)
        setSnapshotFailed(false)
        setDataRevision(revision => revision + 1)
        setRestoreEpoch(epoch => epoch + 1)
      }

      const onTabKeyDown = (event, index) => {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? NAV.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + NAV.length) % NAV.length
        setActive(NAV[next].id)
        navRefs.current[NAV[next].id]?.focus()
      }

      return h(React.Fragment, null,
        h('style', null, CSS),
        h('div', { className: 'ldg-root', 'data-ledger-root': '' },
          h('div', { className: 'ldg-sheet' },
            h('header', { className: 'ldg-masthead' },
              h('div', { className: 'ldg-identity' },
                h('span', { className: 'ldg-bookmark' }, h(LedgerIcon, { size: 30 })),
                h('div', {},
                  h('p', { className: 'ldg-eyebrow' }, t('eyebrow')),
                  h('h1', { className: 'ldg-wordmark' }, t('brand')))),
              h('p', { className: 'ldg-motto' }, t('motto')),
              h('div', { className: 'ldg-masthead-rule', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'))),
            h('div', { className: 'ldg-nav-wrap' },
              h('div', { className: 'ldg-nav', role: 'tablist', 'aria-label': t('navLabel') },
                NAV.map((item, index) => h('button', {
                  key: item.id, type: 'button', role: 'tab', id: `ledger-tab-${item.id}`,
                  className: 'ldg-tab', 'aria-selected': active === item.id, 'aria-controls': `ledger-panel-${item.id}`,
                  tabIndex: active === item.id ? 0 : -1, ref: element => { navRefs.current[item.id] = element },
                  onClick: () => setActive(item.id), onKeyDown: event => onTabKeyDown(event, index),
                },
                h('span', { className: 'ldg-tab-number', 'aria-hidden': 'true' }, t(`nav.${item.id}.number`)),
                t(`nav.${item.id}.label`)))),
              h('span', { className: 'ldg-saved' }, t('foot.onDevice'))),
            h('p', { className: 'ldg-today', 'aria-hidden': 'true' }, today),
            h('main', { className: 'ldg-stage' },
              h('div', { className: 'ldg-intro' },
                h('p', { className: 'ldg-kicker' }, t('eyebrow')),
                h('h2', { className: 'ldg-heading' }, t(`nav.${active}.label`)),
                h('p', { className: 'ldg-lede' }, t(`nav.${active}.hint`))),
              h('div', { className: 'ldg-rule', 'aria-hidden': 'true' }),
              h('div', { className: 'ldg-layout' },
                h('div', { className: 'ldg-stack' },
                  h('div', { key: 'quick', hidden: active !== 'quick' },
                    h(QuickView, { book, summary, t, onSaved: handleSaved, onCategoryChanged: handleCategoriesChanged })),
                  h('div', { key: 'details', hidden: active !== 'details' },
                    h(DetailsView, { book, revision: dataRevision, restoreEpoch, onBookChange: reloadLedger, t })),
                  h('div', { key: 'stats', hidden: active !== 'stats' },
                    h(StatsView, { revision: dataRevision, t })),
                  h('div', { key: 'settings', hidden: active !== 'settings' },
                    h(SettingsView, { book, snapshot, snapshotFailed, onSnapshotRetry: refreshSnapshot, onChanged: handleCategoriesChanged, onLedgerReplaced: handleLedgerReplaced, t })),
                  failed && h('p', { className: 'ldg-api-msg', role: 'status' }, t('loadError'))),
                h(Categories, { book, failed, t })),
              h('footer', { className: 'ldg-foot' },
                h('span', { className: 'ldg-foot-note' },
                  h('span', { className: 'ldg-foot-dot', 'aria-hidden': 'true' }),
                  t('foot.onDevice'), h('span', { 'aria-hidden': 'true' }, '·'),
                  book?.entries.length ? t('foot.ledgerReady', { count: book.entries.length }) : t('foot.freshLedger'))))))
      )
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }))

        ctx.slots.inject('main', () => {
          const disposePage = ctx.slots.register({
            name: 'main', key: PANEL_ID, locale: NS,
          }, LedgerPage)
          let previous = ctx.layout.panelInfo.getSnapshot().activePanelId
          let disposed = false
          try {
            if (previous === null && window.sessionStorage.getItem(OPEN_KEY) === '1') {
              ctx.layout.selectPanel(PANEL_ID)
              previous = PANEL_ID
            }
          } catch { /* storage can be unavailable */ }
          const unsubscribe = ctx.layout.panelInfo.subscribe(() => {
            if (disposed) return
            const current = ctx.layout.panelInfo.getSnapshot().activePanelId
            if (current === previous) return
            previous = current
            try { window.sessionStorage.setItem(OPEN_KEY, current === PANEL_ID ? '1' : '0') } catch { /* storage can be unavailable */ }
          })
          return () => {
            disposed = true
            unsubscribe()
            disposePage()
          }
        })
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 5, label: () => t('sidebar'),
        }, PanelEntry))
      },
    }
  },
})
