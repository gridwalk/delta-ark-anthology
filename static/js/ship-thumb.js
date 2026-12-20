// Shows an artist's thumbnail, number, and name over that artist's chunk while
// the pointer is on the chunk or on the artist's name in the listing. The
// number is the one before the name in the listing. An artist with no thumbnail
// gets the number and the name alone.
//
// The ship draws a short line up from the chunk and sends the place of its
// tip (see updateStub and sendTip in ship/src/main.js). The thumbnail stands
// on that tip. When the line is up, the thumbnail opens in steps from the
// line upward. It closes the same way. After a click, the line grows into the
// laser, and the thumbnail closes while it moves with the tip.
//
// The pointer can go from the chunk to the thumbnail, and a click there opens
// the artist. The ship keeps the hover while the pointer is on its way (see
// updatePick in ship/src/main.js), so this script tells it where the thumbnail
// is and when the pointer is on it.
//
// The picture starts as a few large pixels and sharpens in steps (see LEVELS).
// The first steps come from the small listing icon, which is already loaded.
// The last ones come from the larger preview, which loads on the first hover.
(function () {
  var frame = document.querySelector('.ship-backdrop');
  if (!frame) return;

  var STEPS = 5;
  var STEP = 30; // milliseconds per step
  var EDGE = 8; // pixels kept free at the window's sides
  // The height of the picture in pixels at each step. 0 is the full preview.
  var LEVELS = [4, 8, 16, 32, 64, 0];
  var LEVEL_STEP = 80; // milliseconds per step

  var thumb = document.createElement('div');
  thumb.className = 'ship-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  thumb.hidden = true;
  var picture = document.createElement('canvas');
  var context = picture.getContext('2d');
  var label = document.createElement('span');
  label.className = 'ship-thumb-label';
  thumb.appendChild(picture);
  thumb.appendChild(label);
  document.body.appendChild(thumb);

  var shown = 0; // steps in view
  var goal = 0;
  var timer = null;
  var current = null; // the group whose picture is in the element

  function linkFor(group) {
    return document.querySelector('.toc-link[data-index="' + group + '"]');
  }

  // ── The picture ──────────────────────────────────────────────────────────
  var previews = {}; // the preview images, by address
  var icon = null;
  var preview = null;
  var level = 0; // the next step
  var levelTimer = null;

  function isLoaded(image) {
    return Boolean(image && image.complete && image.naturalWidth);
  }

  function drawPicture(image, height) {
    var full = height === 0;
    picture.height = full ? image.naturalHeight : height;
    picture.width = Math.max(1, Math.round((picture.height * image.naturalWidth) / image.naturalHeight));
    // Hard pixels while it sharpens. The full preview scales smoothly.
    picture.style.imageRendering = full ? 'auto' : 'pixelated';
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, picture.width, picture.height);
  }

  // Draws the next step. A step that needs the preview waits until it is in.
  // Without a preview, the picture stays at the icon's size.
  function sharpen() {
    levelTimer = null;
    if (level >= LEVELS.length) return;
    var height = LEVELS[level];
    var small = height > 0 && height <= 32;
    var image = small && isLoaded(icon) ? icon : preview;
    if (!isLoaded(image)) {
      if (!small) return; // the preview's load event goes on from here
    } else {
      drawPicture(image, height);
    }
    level++;
    levelTimer = setTimeout(sharpen, LEVEL_STEP);
  }

  function startPicture() {
    clearTimeout(levelTimer);
    level = 0;
    if (icon) sharpen();
  }

  function loadPreview(src) {
    if (!src) return null;
    if (!previews[src]) {
      var image = new Image();
      image.onload = function () {
        if (image === preview && levelTimer === null) sharpen();
      };
      image.src = src;
      previews[src] = image;
    }
    return previews[src];
  }

  // ── The marker ───────────────────────────────────────────────────────────
  function draw() {
    thumb.hidden = shown === 0;
    thumb.style.clipPath = shown === STEPS ? '' : 'inset(' + (100 - (100 * shown) / STEPS) + '% 0 0 0)';
  }

  function tick() {
    timer = null;
    if (shown === goal) return;
    shown += goal > shown ? 1 : -1;
    draw();
    if (shown !== goal) timer = setTimeout(tick, STEP);
  }

  function stepTo(next) {
    goal = next;
    if (timer === null && shown !== goal) tick();
  }

  // Takes the marker away at once, so the next one opens from the start.
  function reset() {
    clearTimeout(timer);
    timer = null;
    shown = goal = 0;
    draw();
  }

  function setPicture(group) {
    if (group === current) return;
    var link = linkFor(group);
    if (!link) return;
    current = group;
    icon = link.querySelector('.toc-thumb');
    preview = icon ? loadPreview(icon.dataset.preview) : null;
    picture.hidden = !icon;
    // The shape stays the same at every step, also where the pixels round.
    if (icon) picture.style.aspectRatio = icon.getAttribute('width') + ' / ' + icon.getAttribute('height');
    label.textContent =
      link.querySelector('.toc-num').textContent + ' ' + link.querySelector('.toc-name').textContent;
    reset();
  }

  // Whether the marker takes clicks, and whether the pointer is on it.
  var clickable = false;
  var held = false;
  var sentMarker = '';

  function sendMarker() {
    var box = null;
    if (clickable) {
      var r = thumb.getBoundingClientRect();
      var f = frame.getBoundingClientRect();
      box = {
        left: Math.round(r.left - f.left),
        top: Math.round(r.top - f.top),
        right: Math.round(r.right - f.left),
        bottom: Math.round(r.bottom - f.top),
      };
    }
    var message = { type: 'ship:marker', box: box, held: held };
    var key = JSON.stringify(message);
    if (key === sentMarker) return;
    sentMarker = key;
    frame.contentWindow.postMessage(message, window.location.origin);
  }

  function updateClickable() {
    clickable = goal === STEPS && !thumb.hidden && onName === null && onShip !== null && onShip === current;
    if (!clickable) held = false;
    thumb.classList.toggle('is-clickable', clickable);
    sendMarker();
  }

  thumb.addEventListener('mouseenter', function () { held = clickable; sendMarker(); });
  thumb.addEventListener('mouseleave', function () { held = false; sendMarker(); });
  // The same as a click on the name (see page-nav.js).
  thumb.addEventListener('click', function () {
    var link = clickable && linkFor(current);
    if (link) link.click();
  });

  // (x, y) is a place in the ship's frame, which fills the window except on a
  // phone.
  function place(x, y) {
    var f = frame.getBoundingClientRect();
    x += f.left;
    y += f.top;
    var width = thumb.offsetWidth;
    var left = Math.min(Math.max(x - width / 2, EDGE), window.innerWidth - EDGE - width);
    thumb.style.transform = 'translate(' + left + 'px, ' + (y - thumb.offsetHeight) + 'px)';
  }

  // The chunk to mark, from three sources: the name under the pointer, the
  // chunk under the pointer, and the name with the keyboard focus, in that
  // order. They are kept apart because the ship's message that the pointer
  // left it can arrive after the pointer is already on a name.
  var onName = null;
  var onShip = null;
  var onFocus = null;

  function sendMarked() {
    var group = onName !== null ? onName : onShip !== null ? onShip : onFocus;
    frame.contentWindow.postMessage({ type: 'ship:stub', group: group }, window.location.origin);
    updateClickable();
  }

  document.querySelectorAll('.toc-link[data-index]').forEach(function (link) {
    var group = Number(link.dataset.index);
    link.addEventListener('mouseenter', function () { onName = group; sendMarked(); });
    link.addEventListener('mouseleave', function () { onName = null; sendMarked(); });
    link.addEventListener('focus', function () {
      // A mouse click also gives focus, but it must not leave a marker.
      onFocus = link.matches(':focus-visible') ? group : null;
      sendMarked();
    });
    link.addEventListener('blur', function () { onFocus = null; sendMarked(); });
  });

  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
    var data = event.data;
    if (!data) return;

    // Only a chunk that belongs to an artist gets the line.
    if (data.type === 'ship:hover') {
      onShip = Number.isInteger(data.group) && linkFor(data.group) ? data.group : null;
      sendMarked();
      return;
    }

    if (data.type !== 'ship:tip') return;
    if (data.group !== null) {
      setPicture(data.group);
      if (shown === 0) startPicture();
      stepTo(STEPS);
    } else if (data.rising) {
      // A new line rises on another chunk, so the old picture goes at once.
      reset();
    } else {
      stepTo(0);
    }
    if (!thumb.hidden) place(data.x, data.y);
    updateClickable();
  });
})();
