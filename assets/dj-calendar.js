/* Friday DJ name from Google Calendar.
 *
 * Add an event to the public DJ calendar on a Friday, titled with the DJ's
 * name (e.g. "John Ferrari"). Any element marked data-dj-night="Friday" then
 * shows "DJ JOHN FERRARI" instead of the default "LIVE DJ SET" for that week.
 * No event that Friday, or the calendar can't be reached: the default stays.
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
  var CACHE_KEY = 'tsj-friday-dj';
  var CACHE_MS = 30 * 60 * 1000;

  // Boulder Y-M-D for an instant.
  function denverDate(d) {
    var p = {};
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return p.year + '-' + p.month + '-' + p.day;
  }

  // The Friday this week's cards are about: tonight if it's Friday night
  // (the bar runs to 2AM, so before 4AM Saturday still counts), else the next one.
  function targetFriday() {
    var wd, h;
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach(function (x) { if (x.type === 'weekday') wd = x.value; if (x.type === 'hour') h = +x.value; });
    var idx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
    var back = h < 4 ? 1 : 0;              // still "last night"
    idx = (idx - back + 7) % 7;
    var ahead = (5 - idx + 7) % 7;         // days from bar night to Friday
    var t = denverDate(new Date()).split('-').map(Number);
    return new Date(Date.UTC(t[0], t[1] - 1, t[2] - back + ahead)).toISOString().slice(0, 10);
  }

  function apply(name) {
    if (!name) return;
    document.querySelectorAll('[data-dj-night="Friday"]').forEach(function (el) {
      var stacked = !!el.querySelector('br');
      el.textContent = '';
      el.appendChild(document.createTextNode('DJ'));
      el.appendChild(stacked ? document.createElement('br') : document.createTextNode(' '));
      el.appendChild(document.createTextNode(name.toUpperCase()));
    });
  }

  var friday = targetFriday();

  try {
    var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && c.friday === friday && Date.now() - c.at < CACHE_MS) { apply(c.name); return; }
  } catch (e) { /* no storage, just fetch */ }

  var now = Date.now();
  var url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(CALENDAR_ID) + '/events' +
    '?key=' + encodeURIComponent(API_KEY) +
    '&singleEvents=true&orderBy=startTime&maxResults=50' +
    '&timeMin=' + encodeURIComponent(new Date(now - 864e5).toISOString()) +
    '&timeMax=' + encodeURIComponent(new Date(now + 9 * 864e5).toISOString());

  fetch(url)
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var names = [];
      (data.items || []).forEach(function (ev) {
        if (!ev.summary || !ev.start) return;
        var day = ev.start.date || denverDate(new Date(ev.start.dateTime));
        if (day !== friday) return;
        var n = ev.summary.replace(/^\s*dj\s+/i, '').trim();
        if (n && names.indexOf(n) < 0) names.push(n);
      });
      var name = names.join(' + ');
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ friday: friday, name: name, at: Date.now() })); } catch (e) {}
      apply(name);
    })
    .catch(function () { /* keep "LIVE DJ SET" */ });
})();
