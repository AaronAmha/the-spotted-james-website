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

  function update() {
    var compact = desktop.matches && !fits();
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
  window.addEventListener('load', schedule);
})();
