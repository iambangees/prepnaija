/* PrepNaija icon registry — custom SVG icons, zero emoji UI (UMD).
   Bangees icon system: 24px grid, 1.8 stroke, rounded caps/joins,
   currentColor. Same system as the hub / CutLab. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.PrepIcons = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var F = ' fill="currentColor" stroke="none"';
  var ICONS = {
    gradCap: '<path d="m12 4.5 10 4.5-10 4.5L2 9Z"/><path d="M6.5 11.2v4.6c0 1.4 2.5 2.7 5.5 2.7s5.5-1.3 5.5-2.7v-4.6"/><path d="M22 9v5.5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-2.3 1.2-4 2.4-5.7.4 1 1.1 1.8 2.1 2.3C9.6 8.9 10.6 5.6 13.4 3c-.3 2.4.5 4.1 1.8 5.9 1.2 1.7 2.3 3.4 2.3 5.9C17.5 18.4 15.9 21 12 21Z"/><path d="M12 21c-1.7 0-2.9-1.2-2.9-2.9 0-1.3.8-2.2 1.5-3.2.5-.7 1-1.4 1.4-2.4.4 1 .9 1.7 1.4 2.4.7 1 1.5 1.9 1.5 3.2 0 1.7-1.2 2.9-2.9 2.9Z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.4"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9.2 15.4 2 2 3.8-4.2"/>',
    book: '<path d="M12 6.2C10.3 4.6 7.7 4 4.5 4v14.6c3.2 0 5.8.6 7.5 2.2 1.7-1.6 4.3-2.2 7.5-2.2V4c-3.2 0-5.8.6-7.5 2.2Z"/><path d="M12 6.2v14.6"/>',
    sigma: '<path d="M17.5 4.5H7L12.5 12 7 19.5h10.5"/><path d="M17.5 4.5v3M17.5 16.5v3"/>',
    dna: '<path d="M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/><path d="M8.6 6.4h6.8M8.6 17.6h6.8M9.8 12h4.4"/>',
    landmark: '<path d="m12 3.5 9 4.5H3Z"/><path d="M5.5 11v6M9.8 11v6M14.2 11v6M18.5 11v6"/><path d="M3.5 20.5h17M4.5 17h15"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.8 1.8M9.5 2.8h5M12 2.8v3.2"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 5.5H4.5A2.5 2.5 0 0 0 7 10M17 5.5h2.5A2.5 2.5 0 0 1 17 10"/><path d="M12 14v3M8.5 20.5h7M10 17h4l.7 3.5H9.3Z"/>',
    star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z"/>',
    starFill: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z"' + F + '/>',
    check: '<path d="m4.5 12.5 5 5L19.5 6.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.2 12.4 2.7 2.7 5-5.6"/>',
    xCircle: '<circle cx="12" cy="12" r="9"/><path d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="1.4"' + F + '/>',
    share: '<circle cx="6" cy="12" r="2.8"/><circle cx="17.5" cy="5.5" r="2.8"/><circle cx="17.5" cy="18.5" r="2.8"/><path d="m8.5 10.7 6.4-3.9M8.5 13.3l6.4 3.9"/>',
    arrowLeft: '<path d="M19.5 12h-15M10 6l-6 6 6 6"/>',
    arrowRight: '<path d="M4.5 12h15M14 6l6 6-6 6"/>',
    home: '<path d="m4 11 8-7 8 7"/><path d="M6 9.5V20a1 1 0 0 0 1 1h3.5v-6h3v6H17a1 1 0 0 0 1-1V9.5"/>',
    sparkles: '<path d="M11 3.5l1.7 5 5 1.7-5 1.7L11 17l-1.7-5.1-5-1.7 5-1.7Z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-.8-.6-1.3-.6-2.1 0-.9.8-1.5 1.9-1.5H17a4.5 4.5 0 0 0 4.5-4.4C21.4 6.6 17.2 3.5 12 3.5Z"/><circle cx="7.6" cy="10.2" r="1.15"' + F + '/><circle cx="12" cy="7.4" r="1.15"' + F + '/><circle cx="16.4" cy="10.2" r="1.15"' + F + '/>',
    chart: '<path d="M4 20.5h16.5"/><path d="M7.5 20.5v-6M12 20.5V9M16.5 20.5v-9.5" stroke-width="2.4"/>',
    zap: '<path d="M13 2.8 4.8 13.2h5.4L9 21.2l8.2-10.4h-5.4Z"/>',
    layers: '<path d="m12 3 9 4.8-9 4.8-9-4.8Z"/><path d="m3.8 12.6 8.2 4.4 8.2-4.4M3.8 16.8l8.2 4.4 8.2-4.4"/>',
    play: '<path d="M7 4.8v14.4L19 12Z"/>',
    flag: '<path d="M5.5 21.5v-18"/><path d="M5.5 4c4-2 7 2 12 0v8c-5 2-8-2-12 0"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.8h.01" stroke-width="2.6"/>',
    telegram: '<path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"' + F + '/>'
  };

  function icon(name, size, cls) {
    var body = ICONS[name] || ICONS.info;
    size = size || 20;
    return '<svg class="ic' + (cls ? " " + cls : "") + '" width="' + size +
      '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      body + "</svg>";
  }

  /* Hydrate static placeholders: <span data-icon="flame" data-size="22"> */
  function hydrate(scope) {
    var root = scope || (typeof document !== "undefined" ? document : null);
    if (!root) return;
    root.querySelectorAll("[data-icon]").forEach(function (el) {
      el.innerHTML = icon(el.getAttribute("data-icon"),
        parseInt(el.getAttribute("data-size") || "20", 10));
    });
  }

  return { ICONS: ICONS, icon: icon, hydrate: hydrate };
});
