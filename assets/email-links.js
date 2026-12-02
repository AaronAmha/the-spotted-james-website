/* Email links that still work without an email app.
 *
 * A mailto: link only opens the visitor's default email app. On a computer
 * with none set up (most people who use Gmail in a browser) the click does
 * nothing. So on click we also copy the address and say so; the mailto still
 * fires for anyone who does have an email app.
 */
(function () {
  var toast, timer;

  function show(msg) {
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'email-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(timer);
    timer = setTimeout(function () { toast.classList.remove('is-on'); }, 5000);
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (ok, fail) {
      var t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? ok() : fail(); } catch (e) { fail(e); }
      document.body.removeChild(t);
    });
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="mailto:"]');
    if (!a) return;
    var addr = decodeURIComponent(a.getAttribute('href').slice(7).split('?')[0]);
    copy(addr).then(
      function () { show('Copied ' + addr + ' — paste it into your email if nothing opened.'); },
      function () { show('Email us at ' + addr); }
    );
  });
})();
