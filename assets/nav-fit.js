/* Desktop header fallback.
 *
 * The full menu is laid out for the site's normal text sizes. When a visitor's
 * browser makes text bigger (a minimum font size, larger default text), the
 * eight links, the logo and "Get Directions" stop fitting on one line and start
 * wrapping. Then we add .nav--compact and the header uses the phone menu button
 * instead. Phones (880px and below) already use it, so nothing changes there.
 */
(function () {
  var nav = document.querySelector('.nav');
  if (!nav || !window.matchMedia) return;
  var desktop = window.matchMedia('(min-width: 881px)');
  var brand = nav.querySelector('.nav__brand');
  var menu = nav.querySelector('.nav__menu');
  var cta = nav.querySelector('.nav__cta');
  var toggle = nav.querySelector('.nav__toggle');
  if (!brand || !menu) return;

  // full width of an element's content, borders included, even if flex squeezed it
  function w(el) { return Math.max(el.getBoundingClientRect().width, el.scrollWidth + (el.offsetWidth - el.clientWidth)); }

  function fits() {
    // Measure the one-line width with the full desktop layout, then restore.
    var was = nav.classList.contains('nav--compact');
    nav.classList.remove('nav--compact');
    nav.classList.add('nav--measure');
    var cs = getComputedStyle(nav);
    var gap = parseFloat(cs.columnGap) || 0;
    var room = nav.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    var need = w(brand) + w(menu) + (cta ? w(cta) + gap : 0) + gap;
    nav.classList.remove('nav--measure');
    if (was) nav.classList.add('nav--compact');
    return need <= room + 1;
  }

  // How many lines an element's text sits on, as drawn. A piece starts a new
  // line only if its middle is below the line so far, so smaller text next to
  // bigger text (the number on the merch page's Bag button) stays one line.
  function lines(el) {
    var r = document.createRange(); r.selectNodeContents(el);
    var rects = [].filter.call(r.getClientRects(), function (q) { return q.width >= 1; });
    rects.sort(function (a, b) { return a.top - b.top; });
    var n = 0, bottom = -Infinity;
    rects.forEach(function (q) {
      if ((q.top + q.bottom) / 2 > bottom) { n++; bottom = q.bottom; }
      else bottom = Math.max(bottom, q.bottom);
    });
    return n;
  }

  // Safety net: look at the full desktop header as actually drawn. Any menu
  // link or "Get Directions" on two lines, overlaps, or overflow means it
  // doesn't fit, whatever the width estimate said (e.g. a far browser zoom-out
  // that keeps small text from shrinking).
  function drawnBadly() {
    var was = nav.classList.contains('nav--compact');
    nav.classList.remove('nav--compact');
    var links = menu.querySelectorAll('a'), bad = false;
    for (var i = 0; i < links.length && !bad; i++) if (lines(links[i]) > 1) bad = true;
    if (!bad && cta && lines(cta) > 1) bad = true;
    if (!bad && nav.scrollWidth > nav.clientWidth + 1) bad = true;
    if (!bad && links.length) {
      var first = links[0].getBoundingClientRect(), last = links[links.length - 1].getBoundingClientRect();
      if (nav.querySelector('.nav__brand-text').getBoundingClientRect().right > first.left + 1) bad = true;
      if (cta && last.right > cta.getBoundingClientRect().left + 1) bad = true;
    }
    if (was) nav.classList.add('nav--compact');
    return bad;
  }

  function update() {
    // measure with animations off so a half-finished transition can't skew it
    nav.classList.add('nav--probe');
    var compact = desktop.matches && (!fits() || drawnBadly());
    // settle on the restored layout before animations come back on; otherwise
    // the button animates, which triggers another check, and never stops
    void nav.offsetWidth;
    nav.classList.remove('nav--probe');
    if (compact === nav.classList.contains('nav--compact')) return;
    nav.classList.toggle('nav--compact', compact);
    if (!compact) {
      // leaving the menu-button layout: close the dropdown
      menu.classList.remove('is-open');
      if (toggle) toggle.setAttribute('aria-expanded', 'false');
    }
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; update(); });
  }

  update();
  window.addEventListener('resize', schedule);
  if (desktop.addEventListener) desktop.addEventListener('change', schedule);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  // re-check when the header's own text changes size (fonts, zoom, text settings)
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(schedule);
    ro.observe(brand); if (cta) ro.observe(cta);
  }
  window.addEventListener('load', schedule);
})();
