// One small click for the whole interface: once when the pointer comes onto
// something that can be clicked, and once when a click does something. The
// loading screen makes the sound (see templates/_loader.njk), because it clicks
// there first.
//
// A browser keeps audio off until the visitor clicks, taps, or presses a key,
// but some let it start sooner. Thus the click tries from the start, and the
// first click, tap, or key turns it on. A click that the browser blocks is
// dropped, so nothing plays late.
//
// A hover is silent while the focus is in an artwork's media, so it does not
// play over a video.
//
// page-nav.js calls uiClick() when it opens or closes a page.
(function () {
  var HOVER = 0.045;     // the volume of a hover
  var PRESS = 0.09;      // the volume of a click
  var LATE = 200;        // milliseconds after which a blocked click is dropped
  var GAP = 35;          // the shortest time between two hovers, in milliseconds

  window.uiClick = function () {};
  if (!window.uiAudio) return;
  var ctx = window.uiAudio.ctx;
  var sound = window.uiAudio.click;

  var blocked = -Infinity; // the time of the last click that the browser blocked
  window.uiClick = function () {
    if (ctx.state === 'running') sound(PRESS);
    else blocked = performance.now();
  };

  var lastHover = 0;
  function hover() {
    var now = performance.now();
    var active = document.activeElement;
    if (ctx.state !== 'running' || now - lastHover < GAP) return;
    if (active && active.closest('.artwork-media')) return;
    lastHover = now;
    sound(HOVER);
  }

  function unlock() {
    if (ctx.state === 'running') return;
    ctx.resume().then(function () {
      if (performance.now() - blocked < LATE) sound(PRESS);
      blocked = -Infinity;
    }).catch(function () {});
  }
  function listen(target) {
    ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown'].forEach(function (type) {
      target.addEventListener(type, unlock, { capture: true, passive: true });
    });
  }
  listen(window);

  // A click on the ship goes to its own page, so listen there too.
  var frame = document.querySelector('.ship-backdrop');
  if (frame) {
    listen(frame.contentWindow);
    frame.addEventListener('load', function () { listen(frame.contentWindow); });
  }

  document.querySelectorAll(
    '.toc-link, .title-box-home, .title-box-about, .artwork-pager a, .ship-panel'
  ).forEach(function (element) {
    element.addEventListener('mouseenter', hover);
  });
  document.querySelectorAll('.ship-panel').forEach(function (tile) {
    tile.addEventListener('click', function () { window.uiClick(); });
  });

  // The pointer is on an artist's containers on the ship.
  var shipGroup = null;
  window.addEventListener('message', function (event) {
    if (!frame || event.source !== frame.contentWindow || event.origin !== window.location.origin) return;
    if (!event.data || event.data.type !== 'ship:hover') return;
    var group = Number.isInteger(event.data.group) ? event.data.group : null;
    if (group !== null && group !== shipGroup) hover();
    shipGroup = group;
  });
})();
