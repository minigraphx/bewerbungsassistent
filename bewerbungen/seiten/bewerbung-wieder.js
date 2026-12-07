"use strict";
// The application's page, known jobs (G109, #385): an info notice below the head when the job came again with a new
// ad. The entry's own link and stelle.md stay as they were; the words come from wieder-logik.js.
(() => {
  const { el } = window.App;

  /** `namen` as the app names portals (portal_namen of /api/bewerbung, #524). */
  function zeige(bewerbung, namen = {}) {
    const notice = window.WiederLogik.applicationNotice(bewerbung, namen);
    const box = document.getElementById("wieder-hinweis");
    box.hidden = !notice;
    if (!notice) return;
    document.getElementById("wieder-titel").textContent = notice.title;
    document.getElementById("wieder-text").replaceChildren(`${notice.text} `,
      el("a", { href: notice.link, target: "_blank", rel: "noopener" }, notice.linkText));
  }

  window.BewerbungWieder = { zeige };
})();
