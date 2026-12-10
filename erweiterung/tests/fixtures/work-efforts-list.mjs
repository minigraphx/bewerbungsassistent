// An invented copy of Job-Room's list of work efforts (#585), with the selectors Job-Room had on 10.12.2026: a panel,
// a divider before each row, two status radios per row. Invented firms only.

// Invented rows: e2 and e4 are «Absage»
const ROWS = [['e1', 'Beispiel AG', false], ['e2', 'Muster Logistik GmbH', true], ['e3', 'Fiktiv Energie AG', false],
  ['e4', 'Probe Handel AG', true]];

const row = ([id, firm, rejected]) => `
  <div class="work-effort-divider" id="d-${id}"></div>
  <alv-work-effort id="${id}"><div class="effort">${firm}, Sachbearbeiter:in</div>
    <span class="apply-status-radio-button pending"><input type="radio" name="s-${id}" id="${id}-open" ${rejected ? '' : 'checked'}>
      <label for="${id}-open">Offen</label></span>
    <span class="apply-status-radio-button rejected"><input type="radio" name="s-${id}" id="${id}-no" ${rejected ? 'checked' : ''}>
      <label for="${id}-no">Absage</label></span>
  </alv-work-effort>`;

/** The list as a page with `css` after a plain look of its own; `end` says whether the panel closes with a divider. */
export const listHtml = (css, { end = true } = {}) => `<!doctype html><html lang="de"><head><meta charset="utf-8">
  <style>body { margin: 24px; font: 16px/1.4 sans-serif; color: #1d2329; background: #fff; }
  .work-effort-divider { border-top: 1px solid #c4c9cf; margin: 8px 0; } alv-work-effort { padding: 4px 0; }
  .effort { font-weight: 600; margin-bottom: 4px; } .apply-status-radio-button { margin-right: 16px; }
  .outside { margin-top: 40px; }</style>
  <style>${css}</style></head><body>
  <div class="collapse-panel">${ROWS.map(row).join('')}
    ${end ? '<div class="work-effort-divider" id="d-end"></div>' : ''}</div>
  <p class="outside" id="outside">Ausserhalb der Liste</p></body></html>`;
