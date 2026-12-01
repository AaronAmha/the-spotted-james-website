/* DJ names from Google Calendar, for Thursday, Friday and Saturday.
 *
 * Add an event on one of those nights, titled with the DJ's name (e.g.
 * "John Ferrari"). Elements marked data-dj-night="<Day>" then pick it up:
 *   - Friday's "LIVE DJ SET" title is replaced with "DJ JOHN FERRARI".
 *   - Thursday and Saturday (data-dj-add) keep their night name and get a
 *     "DJ JOHN FERRARI" line under it.
 * No event that night, or the calendar can't be reached: nothing changes.
 * Events starting before 4AM count for the night before (bar runs to 2AM).
 *
 * The calendar must be public ("See all event details"), and the API key is
 * restricted to thespottedjames.com and the Calendar API in Google Cloud, so
 * it is fine for it to sit in this file.
 */
(function () {
  var CALENDAR_ID = 'a171f422a3ca041787ee505e07a4b5bd58625b010b09f8a9fb7b0fca33eedfd8@group.calendar.google.com'; // "TSJ DJs" Google Calendar
  var API_KEY = 'AIzaSyAYRgWMizfwfMPbrcFszUlUlUlGG_T-YbU'; // restricted to thespottedjames.com + Calendar API
  if (!CALENDAR_ID || !API_KEY || !window.fetch) return;

  var TZ = 'America/Denver';
  var CACHE_KEY = 'tsj-dj-nights';
  var CACHE_MS = 30 * 60 * 1000;

  // Boulder Y-M-D of the bar night an instant belongs to (before 4AM = night before).
  function barNight(d) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    var t = new Date(Date.UTC(+p.year, +p.month - 1, +p.day - (+p.hour < 4 ? 1 : 0)));
    return t.toISOString().slice(0, 10);
  }

  // The coming date of each DJ night: tonight if it's that night, else the next one.
  var DAYS = { Thursday: 4, Friday: 5, Saturday: 6 };
  function targets() {
    var tonight = barNight(new Date());
    var t = tonight.split('-').map(Number);
    var base = new Date(Date.UTC(t[0], t[1] - 1, t[2]));
    var out = {};
    Object.keys(DAYS).forEach(function (day) {
      var ahead = (DAYS[day] - base.getUTCDay() + 7) % 7;
      out[day] = new Date(base.getTime() + ahead * 864e5).toISOString().slice(0, 10);
    });
    return out;
  }

  function apply(names) {
    document.querySelectorAll('[data-dj-night]').forEach(function (el) {
      var name = names[el.getAttribute('data-dj-night')];
      if (!name) return;
      var label = 'DJ ' + name.toUpperCase();
      if (el.hasAttribute('data-dj-add')) {
        var line = el.nextElementSibling;
        if (!line || !line.classList.contains('dj-line')) {
          line = document.createElement('div');
          line.className = 'dj-line';
          el.parentNode.insertBefore(line, el.nextSibling);
        }
        line.textContent = label;
        return;
      }
      var stacked = !!el.querySelector('br');
      el.textContent = '';
      el.appendChild(document.createTextNode('DJ'));
      el.appendChild(stacked ? document.createElement('br') : document.createTextNode(' '));
      el.appendChild(document.createTextNode(name.toUpperCase()));
    });
  }

  var want = targets();
  var stamp = want.Thursday + want.Friday + want.Saturday;

  try {
    var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.stamp === stamp && Date.now() - c.at < CACHE_MS) { apply(c.names); return; }
  } catch (e) { /* no storage, just fetch */ }

  var now = Date.now();
  var url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(CALENDAR_ID) + '/events' +
    '?key=' + encodeURIComponent(API_KEY) +
    '&singleEvents=true&orderBy=startTime&maxResults=100' +
    '&timeMin=' + encodeURIComponent(new Date(now - 864e5).toISOString()) +
    '&timeMax=' + encodeURIComponent(new Date(now + 9 * 864e5).toISOString());

  fetch(url)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var lists = {};
      (data.items || []).forEach(function (ev) {
        if (!ev.summary || !ev.start) return;
        var day = ev.start.date || barNight(new Date(ev.start.dateTime));
        Object.keys(want).forEach(function (night) {
          if (want[night] !== day) return;
          var n = ev.summary.replace(/^\s*dj\s+/i, '').trim();
          var l = lists[night] = lists[night] || [];
          if (n && l.indexOf(n) < 0) l.push(n);
        });
      });
      var names = {};
      Object.keys(lists).forEach(function (k) { names[k] = lists[k].join(' + '); });
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ stamp: stamp, names: names, at: Date.now() })); } catch (e) {}
      apply(names);
    })
    .catch(function () { /* keep the default titles */ });
})();
