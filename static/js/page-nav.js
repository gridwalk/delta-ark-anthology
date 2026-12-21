// In-page navigation on the homepage.
//
// A click on an artist does not load a new page. The listing collapses: the
// rows go away one at a time, from the bottom row up, and only the title box
// stays. The address changes to the artist's URL with history.pushState, so
// the ship iframe keeps running and does not reload. The artist's chunk on
// the ship stays lit.
//
// The browser's back button, or a click on the site name, brings the rows
// back one at a time from the top down.
//
// A reload at an artist URL or at the about URL loads the same page, with the
// listing already collapsed (see buildArtistPages in build.js).
(function () {
  var list = document.querySelector('.toc-list');
  var frame = document.querySelector('.ship-backdrop');
  if (!list || !window.history.pushState) return;

  // Milliseconds between two rows. Slow enough that each line of text reads
  // as its own step, so the listing closes like a drawer, line by line.
  //
  // The steps run also with the system's reduce-motion setting. Nothing
  // slides or zooms: whole lines go away in place.
  var ROW_DELAY = 70;
  var ROWS_LONGEST = 900; // milliseconds for all the rows, as in one long column
  function rowDelay(count) { return Math.min(ROW_DELAY, ROWS_LONGEST / Math.max(1, count)); }
  var uiClick = window.uiClick || function () {}; // see ui-sound.js
  var HOME_TITLE = list.dataset.homeTitle || document.title;

  // A click or a key with a modifier keeps its normal job, such as a new tab.
  function isModified(event) {
    return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  }

  var entries = Array.prototype.slice.call(list.querySelectorAll('.toc-entry'));
  var title = list.querySelector('.title-box-home');
  var stack = document.querySelector('.ship-panel-stack');
  // The tiles hide in TILE_STEPS chunks from left to right, at the same pace
  // as the rows. They have no rows of their own, so the steps are equal
  // slices of the column's width.
  var TILE_STEPS = 8;
  var tileTimers = [];
  var timers = [];
  // 'list', 'artist', or 'about'. An artist URL and the about URL start
  // collapsed, with data-selected or data-view set by _toc-list.njk.
  var state =
    list.dataset.view === 'about' ? 'about'
    : list.dataset.selected !== undefined ? 'artist'
    : 'list';

  // On a phone, the ship has its own frame at the bottom of the window
  // (see .ship-backdrop in main.css). Elsewhere it fills the window.
  var SIDEWAYS = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
  var phone = window.matchMedia('(max-width: 760px), ' + SIDEWAYS);
  var sideways = window.matchMedia(SIDEWAYS);

  // ── A phone on its side ─────────────────────────────────────────────────
  //
  // It shows only a video, almost as large as the window, and the X closes it
  // (see .turn-screen in main.css). The X also pauses the video, which keeps its
  // place in its panel for when the phone is upright. The next turn opens the large video again.
  var closeVideo = document.querySelector('.video-close');
  if (closeVideo) {
    closeVideo.addEventListener('click', function () {
      if (pictureOpen()) {
        closePicture();
        return;
      }
      uiClick();
      pauseVideo();
      document.body.classList.add('is-video-closed');
    });
  }
  sideways.addEventListener('change', function () {
    document.body.classList.remove('is-video-closed');
  });

  // ── The ship on a phone ─────────────────────────────────────────────────
  //
  // An artwork view on a phone has no ship and no laser: the media takes the
  // ship's place. The ship goes in chunks from the bottom and then stops its
  // drawing. It comes back in chunks from the top (see .is-artwork in
  // main.css).
  var shipOn = state !== 'artist';
  var shipTimers = [];
  if (shipOn && frame) frame.classList.add('is-started');

  function pauseShip(on) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ type: 'ship:pause', on: on }, window.location.origin);
  }

  function setShip(on, delay) {
    if (!frame || on === shipOn) return;
    shipOn = on;
    shipTimers.forEach(clearTimeout);
    shipTimers = [];
    if (on) frame.classList.add('is-started');
    if (!phone.matches) {
      document.body.classList.toggle('is-artwork', !on);
      return;
    }
    if (on) {
      shipTimers.push(setTimeout(function () {
        document.body.classList.remove('is-artwork');
        pauseShip(false);
        steps(frame, true, null, shipTimers);
      }, delay || 0));
    } else {
      steps(frame, false, function () {
        document.body.classList.add('is-artwork');
        pauseShip(true);
      }, shipTimers);
    }
  }

  // A window that changes between the two layouts, as on a tablet that turns.
  phone.addEventListener('change', function () {
    if (state !== 'artist') return;
    document.body.classList.remove('is-picture-open');
    shipTimers.forEach(clearTimeout);
    shipTimers = [];
    frame.style.clipPath = '';
    document.body.classList.add('is-artwork');
    media.classList.toggle('is-flowing', !isBoxed(shownInfo));
    document.body.classList.toggle('has-no-foot', !isBoxed(shownInfo));
    placeMedia();
    if (phone.matches) focusGroup(null);
    pauseShip(phone.matches);
    if (!phone.matches) aimShip(Number(list.dataset.selected), shownInfo);
  });

  // Lights an artist's chunk and fires the laser from it, except on a phone.
  function aimShip(group, article) {
    if (phone.matches) return;
    lightGroup(group);
    focusGroup(group, article);
  }

  function lightGroup(group) {
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.postMessage({ type: 'ship:highlight', group: group }, window.location.origin);
  }

  // The space right of the first column, in viewport pixels across: { left,
  // width, centre }. On the artwork view, the laser's end goes to its centre
  // (see focusCenterX in ship/src/main.js), and so does the media. The tiles
  // are hidden then, so the space runs to the window's right edge. When the
  // column takes almost the whole width, as on a phone, the space is the
  // whole window.
  function freeSpace() {
    var column = list.querySelector('.toc-title');
    var left = column ? column.getBoundingClientRect().right : 0;
    // Not window.innerWidth: on a touch device, that grows with a page that is
    // too wide, and then the media would keep the page too wide.
    var all = document.documentElement.clientWidth;
    if (all - left < 240) left = 0;
    var width = all - left;
    return { left: left, width: width, centre: left + width / 2 };
  }

  // The shade behind the text column ends just past this edge (see
  // .artwork-shade in main.css).
  function setColumnEdge() {
    var column = list.querySelector('.toc-title');
    if (column) {
      document.documentElement.style.setProperty('--column-right', column.getBoundingClientRect().right + 'px');
    }
  }
  setColumnEdge();
  window.addEventListener('resize', setColumnEdge);

  // On the about view, the ship centres itself in the free space right of the
  // text column (see viewCenterX in ship/src/main.js). Elsewhere, null gives
  // back the listing's centre.
  // The about view also opens the exploded view of the cargo (see
  // explode.js in the ship).
  function sendViewCenter() {
    if (!frame || !frame.contentWindow) return;
    var x = state === 'about' && !phone.matches ? freeSpace().centre : null;
    frame.contentWindow.postMessage({ type: 'ship:viewCenter', x: x }, window.location.origin);
    frame.contentWindow.postMessage({ type: 'ship:explode', on: state === 'about' }, window.location.origin);
  }

  // The camera looks at the centre of the media box (see mediaBox), and the
  // ship's laser goes there and parts into an X. The box is the same for every
  // artist, with or without media.
  function sendFocusCenter() {
    if (!frame || !frame.contentWindow || phone.matches) return;
    var box = mediaBox();
    frame.contentWindow.postMessage(
      {
        type: 'ship:focusCenter',
        x: box.left + box.width / 2,
        y: box.top + box.height / 2,
        width: box.width,
        height: box.height,
      },
      window.location.origin
    );
  }
  window.addEventListener('resize', function () {
    sendFocusCenter();
    sendViewCenter();
    placeMedia();
    clipTiles(tilesClipped);
  });

  // ── Artwork media ────────────────────────────────────────────────────────
  //
  // The video embed, centred on the laser's end: the centre of the free space
  // across, and the middle of the window down. The embed is made when the media
  // shows and removed when it goes, so a video stops. It comes in at the end of
  // the camera's flight, in MEDIA_STEPS chunks from the top, and goes in the
  // same chunks from the bottom.
  //
  // A work that is not a video (the template.artwork-work of its article)
  // starts at the same top, keeps its own shape, and scrolls with the page. It
  // gets no X and no frame, because it does not fit the box.
  //
  // The ship draws an X and a frame in its place first (see updateCross in
  // ship/src/main.js).
  var media = document.querySelector('.artwork-media');
  var MEDIA_SHARE = 0.92; // of the free width beside the text column
  var MEDIA_SHARE_ALONE = 0.75; // of the whole window, as on a phone
  var MEDIA_MAX = 1800; // pixels wide at most
  // The lowest place of its bottom edge, as a share of the window height. The
  // chosen chunk shows under it (see CORNER in ship/src/main.js).
  var MEDIA_BOTTOM = 0.82;
  var MEDIA_STEPS = 8;
  var MEDIA_STEP = 30; // milliseconds per chunk
  var MEDIA_GONE = (MEDIA_STEPS + 2) * MEDIA_STEP; // until the last chunk is out
  var mediaTimers = [];
  // The media and the pager come in when the ship says that its X and
  // its frame are in place ('ship:arrived'). If no word comes from the ship,
  // they come in anyway, ARRIVE_LIMIT after the end of the transition.
  var ARRIVE_LIMIT = 1500; // milliseconds
  var arrivedGroup = null; // the chunk that the laser last arrived from
  var onArrival = null;
  var arrivalTimer = null;

  function cancelArrival() {
    clearTimeout(arrivalTimer);
    onArrival = null;
  }

  function arrive() {
    var done = onArrival;
    cancelArrival();
    if (done) done();
  }

  // On a phone, there is no ship to wait for, so they come in with the text,
  // after `textDelay` milliseconds.
  function showAtArrival(article, group, textDelay) {
    cancelArrival();
    onArrival = function () {
      // On a phone, the text takes the whole height if there is no box.
      document.body.classList.toggle('has-no-foot', !isBoxed(article));
      showMedia(article, 0);
      showPager(0);
    };
    if (phone.matches) arrivalTimer = setTimeout(arrive, textDelay);
    else if (arrivedGroup === group) arrive();
    else arrivalTimer = setTimeout(arrive, transitionTime() + ARRIVE_LIMIT);
  }

  // Where the media goes, in viewport pixels at the top of the page: centred
  // across in the free space, with its top level with the work title in the
  // text column. The title is one blank line under the panel's top, and the
  // panel starts under the title box's rows (see .artwork-panel and
  // .artwork-info in main.css), so its place is known before the panel shows.
  //
  // On a phone, the stylesheet places a boxed media, and the rest is as wide
  // as the text.
  function mediaBox() {
    var space = freeSpace();
    var line = parseFloat(getComputedStyle(list).lineHeight) || 16.5;
    var section = list.closest('.toc') || list;
    var titleRows = parseFloat(getComputedStyle(section).getPropertyValue('--toc-title-rows')) || 4;
    var top = list.getBoundingClientRect().top + window.scrollY + line * (titleRows + 1);
    if (phone.matches) {
      var text = list.getBoundingClientRect();
      return { left: text.left, top: top, width: text.width, height: 0 };
    }
    var share = space.left > 0 ? MEDIA_SHARE : MEDIA_SHARE_ALONE;
    var tallest = Math.max(window.innerHeight * MEDIA_BOTTOM - top, 0);
    var width = Math.min(space.width * share, MEDIA_MAX, (tallest * 16) / 9);
    var height = (width * 9) / 16;
    return { left: space.centre - width / 2, top: top, width: width, height: height };
  }

  // ── Previous and next ─────────────────────────────────────────────────
  //
  // Links to the neighbours of the chosen artist in the listing's order,
  // wrapping at both ends. They sit at the top right of the page (see
  // .artwork-pager in main.css). They come in with the media, stay while the view moves from
  // artist to artist, and go when the listing opens.
  var pager = document.querySelector('.artwork-pager');
  var allLinks = Array.prototype.slice.call(list.querySelectorAll('.toc-link[data-index]'));

  function setPager(link) {
    if (!pager || !link) return;
    var n = allLinks.indexOf(link);
    var prev = allLinks[(n - 1 + allLinks.length) % allLinks.length];
    var next = allLinks[(n + 1) % allLinks.length];
    pager.querySelector('.pager-prev').setAttribute('href', prev.getAttribute('href'));
    pager.querySelector('.pager-next').setAttribute('href', next.getAttribute('href'));
  }

  var pagerTimers = [];
  function showPager(delay) {
    if (!pager) return;
    pagerTimers.forEach(clearTimeout);
    pagerTimers = [];
    if (!pager.hidden) return;
    pagerTimers.push(setTimeout(function () {
      pager.hidden = false;
      steps(pager, true, null, pagerTimers);
    }, delay));
  }

  function hidePager() {
    if (!pager) return;
    pagerTimers.forEach(clearTimeout);
    pagerTimers = [];
    if (pager.hidden) return;
    steps(pager, false, function () { pager.hidden = true; }, pagerTimers);
  }

  // Shows (show = true) or hides an element in MEDIA_STEPS chunks of its
  // height, from the top in, and from the bottom out.
  function steps(element, show, done, timers) {
    for (var n = 1; n <= MEDIA_STEPS; n++) {
      (function (n) {
        timers.push(setTimeout(function () {
          var share = show ? 100 - (100 * n) / MEDIA_STEPS : (100 * n) / MEDIA_STEPS;
          element.style.clipPath = show && n === MEDIA_STEPS ? '' : 'inset(0 0 ' + share + '% 0)';
        }, n * MEDIA_STEP));
      })(n);
    }
    if (show) element.style.clipPath = 'inset(0 0 100% 0)';
    timers.push(setTimeout(function () {
      if (!show) element.style.clipPath = '';
      if (done) done();
    }, (MEDIA_STEPS + 1) * MEDIA_STEP));
  }

  if (pager) {
    pager.addEventListener('click', function (event) {
      var target = event.target.closest('a');
      if (!target || event.button !== 0) return;
      if (isModified(event)) return;
      var link = list.querySelector('.toc-link[href="' + target.getAttribute('href') + '"]');
      if (!link) return;
      event.preventDefault();
      openArtist(link, true);
    });
  }

  function placeMedia() {
    if (!media || media.hidden) return;
    var flows = media.classList.contains('is-flowing');
    if (phone.matches && !flows) {
      ['width', 'height', 'left', 'top'].forEach(function (name) { media.style[name] = ''; });
      return;
    }
    var box = mediaBox();
    var left = box.left;
    var top = box.top;
    if (flows) {
      // Beside the text column, or under the text where there is no room.
      if (phone.matches || freeSpace().left === 0) {
        top = document.querySelector('.artwork-panel').getBoundingClientRect().bottom + window.scrollY + 24;
      }
      // It scrolls with the page, so its place is from its parent.
      var parent = media.offsetParent.getBoundingClientRect();
      left -= parent.left;
      top -= parent.top + window.scrollY;
    }
    media.style.width = box.width + 'px';
    media.style.height = flows ? '' : box.height + 'px';
    media.style.left = left + 'px';
    media.style.top = top + 'px';
  }

  // The button under a very long work (see toc.njk).
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.back-to-top')) return;
    uiClick();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ── A full-size picture on a phone ──────────────────────────────────────
  //
  // A tap on the picture in the panel opens it over the whole window, in the
  // same chunks as the media, and a tap, the X, or Escape closes it (see
  // .is-picture-open in main.css). For a work on its own site, the picture is
  // a link, but here the tap is for the size. "Open work" still goes there.
  function pictureOpen() {
    return document.body.classList.contains('is-picture-open');
  }

  function openPicture() {
    uiClick();
    clearMedia();
    document.body.classList.add('is-picture-open');
    steps(media, true, null, mediaTimers);
  }

  function closePicture() {
    uiClick();
    clearMedia();
    steps(media, false, function () {
      document.body.classList.remove('is-picture-open');
    }, mediaTimers);
  }

  if (media) {
    media.addEventListener('click', function (event) {
      if (!phone.matches || media.classList.contains('is-flowing') || media.classList.contains('is-video')) return;
      // With the keyboard, the link in focus gets the click, and it stays a link.
      var picture = event.target.closest('.artwork-page');
      if (!picture && !pictureOpen()) return;
      event.preventDefault();
      if (pictureOpen()) closePicture();
      else openPicture();
    });
  }

  function clearMedia() {
    mediaTimers.forEach(clearTimeout);
    mediaTimers = [];
  }

  // A text or a comic, with many screens to scroll (see toc.njk).
  function isLong(work) {
    return Boolean(work && work.content.querySelector('.back-to-top'));
  }

  // Whether the media goes in the box that the laser opens: a video, and on a
  // phone also a single picture. The rest scrolls with the page.
  function isBoxed(article) {
    var work = article && article.querySelector('template.artwork-work');
    return hasVideo(article) || Boolean(phone.matches && work && !isLong(work));
  }

  function hasVideo(article) {
    return Boolean(article && article.dataset.video);
  }

  // The same quiet player for every video. YouTube has no setting that removes
  // its title, logo, share button, or "More videos". rel=0 keeps those videos to
  // the artist's own channel. Its controls=0 is no help: it takes away the
  // progress bar, the volume, and full screen, and leaves the rest.
  var PLAYERS = {
    'www.youtube.com': { rel: 0, iv_load_policy: 3, playsinline: 1, enablejsapi: 1 }, // the last for pauseVideo
    'player.vimeo.com': { title: 0, byline: 0, portrait: 0 },
  };
  function quietPlayer(src) {
    var url = new URL(src);
    var settings = PLAYERS[url.hostname] || {};
    Object.keys(settings).forEach(function (name) { url.searchParams.set(name, settings[name]); });
    return url.href;
  }

  // Pauses the video through the player's own messages, so no player script has
  // to load.
  function pauseVideo() {
    var player = media && media.querySelector('iframe');
    if (!player) return;
    var origin = new URL(player.src).origin;
    // Vimeo takes an object, and YouTube takes text.
    var message = origin === 'https://player.vimeo.com'
      ? { method: 'pause' }
      : JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] });
    player.contentWindow.postMessage(message, origin);
  }

  function videoFrame(src) {
    var element = document.createElement('iframe');
    element.src = quietPlayer(src);
    element.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    element.allowFullscreen = true;
    // YouTube refuses to play an embed that sends no referrer.
    element.referrerPolicy = 'strict-origin-when-cross-origin';
    element.title = 'Artwork video';
    return element;
  }

  // The buttons of a work with more than one video. The link to the original
  // follows the chosen video.
  document.addEventListener('click', function (event) {
    var button = event.target.closest('.work-actions button');
    if (!button || button.getAttribute('aria-pressed') === 'true') return;
    uiClick();
    var article = button.closest('.artwork-info');
    article.querySelectorAll('.work-actions button').forEach(function (other) {
      other.setAttribute('aria-pressed', String(other === button));
    });
    article.dataset.video = button.dataset.video;
    var link = article.querySelector('.work-link');
    if (link) link.href = button.dataset.href;
    // Before the media is in, showMedia takes the new video by itself.
    var old = media.querySelector('iframe');
    if (old) old.replaceWith(videoFrame(button.dataset.video));
  });

  function showMedia(article, delay) {
    if (!media) return;
    clearMedia();
    document.body.classList.remove('is-picture-open');
    media.innerHTML = '';
    media.hidden = true;
    if (!article) return;
    var work = article.querySelector('template.artwork-work');
    if (!hasVideo(article) && !work) return;

    mediaTimers.push(setTimeout(function () {
      var video = article.dataset.video;
      var element;
      if (video) {
        element = videoFrame(video);
      } else {
        element = work.content.cloneNode(true);
      }
      media.classList.toggle('is-flowing', !isBoxed(article));
      media.classList.toggle('is-video', hasVideo(article));
      media.appendChild(element);
      media.hidden = false;
      placeMedia();
      steps(media, true, null, mediaTimers);
    }, delay));
  }

  function hideMedia() {
    if (!media) return;
    clearMedia();
    document.body.classList.remove('is-picture-open');
    if (media.hidden) return;
    steps(media, false, function () {
      media.hidden = true;
      media.innerHTML = '';
    }, mediaTimers);
  }

  // Fires the laser from the artist's chunk and flies the camera out along
  // it, or with null, flies back (see focusGroup in ship/src/main.js). The
  // flight takes the whole of transitionTime.
  function focusGroup(group, article) {
    if (!frame || !frame.contentWindow) return;
    arrivedGroup = null;
    // The centre goes first, so the ship has it when it plans the view.
    if (group !== null) sendFocusCenter();
    frame.contentWindow.postMessage(
      { type: 'ship:focus', group: group, duration: transitionTime() / 1000, frame: isBoxed(article) },
      window.location.origin
    );
  }

  // The time of the camera's flight to and from an artist, in milliseconds,
  // the same in both directions: the longer of the page's own two sequences,
  // plus CAMERA_LAST, times CAMERA_PACE. The page's steps are timed from the
  // layout.
  // - To an artist: the rows close, then the text's lines in the window come
  //   in. The time is never shorter than SHORTEST.
  // - Back: the text's lines in the window go, then the rows open.
  var CAMERA_LAST = 300;
  var SHORTEST = 1470; // milliseconds, before CAMERA_LAST and CAMERA_PACE
  // Less is faster. The camera swings slowly on purpose. The laser and the media
  // do not wait for it (see AIM_DEPTH in ship/src/main.js).
  var CAMERA_PACE = 1.4;
  function transitionTime() {
    var count = screenRows().length;
    var rows = count * rowDelay(count);
    var line = parseFloat(getComputedStyle(list).lineHeight) || 16.5;
    var top = list.getBoundingClientRect().top;
    var lines = Math.max(0, Math.ceil((window.innerHeight - top) / line));
    var to = Math.max(rows + lines * INFO_IN, SHORTEST);
    var back = lines * INFO_OUT + rows;
    return (Math.max(to, back) + CAMERA_LAST) * CAMERA_PACE;
  }

  // The entries, grouped by their row on the screen. The listing fills its
  // columns from top to bottom, so one screen row holds one entry of each
  // column. Rows are sorted from the top.
  function screenRows() {
    var rows = {};
    entries.forEach(function (entry) {
      var top = Math.round(entry.getBoundingClientRect().top);
      (rows[top] = rows[top] || []).push(entry);
    });
    return Object.keys(rows)
      .map(Number)
      .sort(function (a, b) { return a - b; })
      .map(function (top) { return rows[top]; });
  }

  function stop() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  // Hides (gone = true) or shows the rows one at a time, in the order of `rows`.
  function step(rows, gone) {
    stop();
    var delay = rowDelay(rows.length);
    rows.forEach(function (row, n) {
      timers.push(setTimeout(function () { setGone(row, gone); }, n * delay));
    });
  }

  function setGone(row, gone) {
    row.forEach(function (entry) { entry.classList.toggle('is-gone', gone); });
  }

  // Hides the tiles left of `share` of their column's width (0 shows them
  // whole, 1 hides them). The frames are clipped here. The ship clips its
  // tile pictures at the same edge, in viewport pixels. The frames take a share
  // and not pixels, because the tiles have no width in the phone layout, and the
  // window can change its size later.
  var tilesClipped = 0;
  function clipTiles(share) {
    tilesClipped = share;
    if (!stack) return;
    var rect = stack.getBoundingClientRect();
    var inset = share * rect.width;
    stack.style.clipPath = share > 0 ? 'inset(0 0 0 ' + share * 100 + '%)' : '';
    // A clipped tile must not take clicks or hovers.
    stack.style.pointerEvents = share > 0 ? 'none' : '';
    stack.classList.remove('is-hidden');
    if (frame && frame.contentWindow) {
      frame.contentWindow.postMessage(
        { type: 'ship:panelClip', x: share > 0 ? rect.left + inset : null },
        window.location.origin
      );
    }
  }

  // Hides the tiles from left to right, or shows them again in the reverse
  // order, one chunk at a time.
  function stepTiles(hide) {
    tileTimers.forEach(clearTimeout);
    tileTimers = [];
    for (var n = 1; n <= TILE_STEPS; n++) {
      (function (n) {
        var share = hide ? n / TILE_STEPS : 1 - n / TILE_STEPS;
        tileTimers.push(setTimeout(function () { clipTiles(share); }, n * ROW_DELAY));
      })(n);
    }
  }

  // The shade behind the text column comes in from left to right in
  // SHADE_STEPS vertical strips, and goes from right to left, at the rows'
  // pace. When the text starts to appear, the strips that are still to come
  // slow down, so the last strip comes with the last line of text (see
  // stretchShade). Its strips span from the window's left edge to where its
  // gradient ends (see .artwork-shade in main.css).
  var shade = document.querySelector('.artwork-shade');
  var SHADE_STEPS = 8;
  var shadeTimers = [];
  var shadeShown = 0; // strips in view
  var shadeTarget = 0; // strips in view at the end of the current steps

  function shadeWidth() {
    var column = list.querySelector('.toc-title');
    var right = column ? column.getBoundingClientRect().right : window.innerWidth / 3;
    // The gradient ends 8rem past the column's edge.
    return right + 8 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  }

  function setShade(strips) {
    shadeShown = strips;
    if (!shade) return;
    var shown = (shadeWidth() * strips) / SHADE_STEPS;
    shade.style.clipPath = strips >= SHADE_STEPS ? 'none' : 'inset(0 calc(100% - ' + shown + 'px) 0 0)';
  }

  function stepShade(show) {
    shadeTimers.forEach(clearTimeout);
    shadeTimers = [];
    var from = shadeShown;
    var to = show ? SHADE_STEPS : 0;
    shadeTarget = to;
    var count = Math.abs(to - from);
    for (var n = 1; n <= count; n++) {
      (function (n) {
        shadeTimers.push(setTimeout(function () {
          setShade(from + (show ? n : -n));
        }, n * ROW_DELAY));
      })(n);
    }
  }

  // If the shade still comes in, shows its remaining strips at an even pace
  // from now until `end` milliseconds from now.
  function stretchShade(end) {
    if (shadeTarget !== SHADE_STEPS || shadeShown >= SHADE_STEPS) return;
    shadeTimers.forEach(clearTimeout);
    shadeTimers = [];
    var from = shadeShown;
    var count = SHADE_STEPS - from;
    for (var n = 1; n <= count; n++) {
      (function (n) {
        shadeTimers.push(setTimeout(function () {
          setShade(from + n);
        }, (end * n) / count));
      })(n);
    }
  }

  var listScroll = 0;

  // Closes the listing for the view `next`. Returns the milliseconds until
  // the last row is gone.
  function collapse(next) {
    state = next || 'artist';
    list.classList.add('is-collapsed');
    var rows = screenRows().reverse();
    step(rows, true);
    stepTiles(true);
    stepShade(true);
    // A long list scrolls. The text opens at the top of the page, and the list
    // comes back where it was (see expand).
    listScroll = window.scrollY;
    var time = rows.length * rowDelay(rows.length);
    timers.push(setTimeout(function () {
      list.classList.add('is-closed');
      window.scrollTo(0, 0);
    }, time));
    return time;
  }

  // ── Artwork information ────────────────────────────────────────────────
  //
  // Each artist has a hidden block in the artwork panel, under the title box.
  // A block appears line by line from the top, and goes line by line from
  // the bottom of what is in view. Every line in the panel is one --line
  // high, so a clip that grows or shrinks by one line height per step shows
  // or hides exactly one line of text. These steps are much faster than the
  // listing's rows, because there is much more text.
  var panel = document.querySelector('.artwork-panel');
  var articles = panel ? Array.prototype.slice.call(panel.querySelectorAll('.artwork-info')) : [];
  var INFO_IN = 15; // milliseconds per line to appear
  var INFO_OUT = 10; // milliseconds per line to go
  var infoTimers = [];
  var shownInfo = articles.filter(function (a) { return !a.hidden; })[0] || null;

  function lineHeight() {
    return parseFloat(getComputedStyle(panel).lineHeight) || 16.5;
  }

  function clearInfo() {
    infoTimers.forEach(clearTimeout);
    infoTimers = [];
  }

  function articleFor(link) {
    var slug = link.getAttribute('href').split('/').filter(Boolean).pop();
    return articles.filter(function (a) { return a.dataset.slug === slug; })[0] || null;
  }

  // Shows `article` line by line, after `delay` milliseconds. Only the lines
  // in view step in. The rest is there when the steps end.
  function revealInfo(article, delay) {
    if (!panel || !article) return;
    clearInfo();
    articles.forEach(function (a) {
      a.hidden = a !== article;
      a.style.clipPath = '';
    });
    shownInfo = article;
    article.style.clipPath = 'inset(0 0 100% 0)';
    panel.hidden = false;
    // Only the lines in the window step in.
    var line = lineHeight();
    var inView = window.innerHeight - article.getBoundingClientRect().top;
    var steps = Math.ceil(Math.max(0, Math.min(article.offsetHeight, inView)) / line);
    for (var n = 1; n <= steps; n++) {
      (function (n) {
        infoTimers.push(setTimeout(function () {
          article.style.clipPath = 'inset(0 0 calc(100% - ' + n * line + 'px) 0)';
        }, delay + n * INFO_IN));
      })(n);
    }
    infoTimers.push(setTimeout(function () {
      article.style.clipPath = '';
    }, delay + (steps + 1) * INFO_IN));
    stretchShade(delay + steps * INFO_IN);
  }

  // Hides the shown block line by line, from the bottom of what is in the
  // window, then scrolls the page back to the top and calls `done`.
  function concealInfo(done) {
    clearInfo();
    var article = shownInfo;
    if (!panel || panel.hidden || !article) {
      if (done) done();
      return;
    }
    var line = lineHeight();
    var rect = article.getBoundingClientRect();
    var top = Math.max(0, -rect.top);
    var bottom = Math.min(article.offsetHeight, window.innerHeight - rect.top);
    var steps = Math.ceil((bottom - top) / line);
    for (var n = 1; n <= steps; n++) {
      (function (n) {
        infoTimers.push(setTimeout(function () {
          var cut = Math.max(bottom - n * line, 0);
          article.style.clipPath = 'inset(0 0 ' + (article.offsetHeight - cut) + 'px 0)';
        }, n * INFO_OUT));
      })(n);
    }
    infoTimers.push(setTimeout(function () {
      article.hidden = true;
      article.style.clipPath = '';
      panel.hidden = true;
      shownInfo = null;
      window.scrollTo(0, 0);
      if (done) done();
    }, (steps + 1) * INFO_OUT));
  }

  function expand() {
    state = 'list';
    list.classList.remove('is-collapsed', 'is-closed');
    window.scrollTo(0, listScroll);
    step(screenRows(), false);
    stepTiles(false);
  }

  function openArtist(link, push) {
    uiClick();
    var name = link.querySelector('.toc-name');
    var work = link.querySelector('.toc-work');
    document.title = (name ? name.textContent + ' — ' : '') +
      (work && work.textContent ? work.textContent + ' — ' : '') + HOME_TITLE.replace(/^.*—\s*/, '');
    if (push) history.pushState({ artist: link.getAttribute('href') }, '', link.getAttribute('href'));
    var article = articleFor(link);
    var group = Number(link.dataset.index);
    setPager(link);
    cancelArrival();
    hideMedia();
    var mediaGone = performance.now() + MEDIA_GONE;
    setShip(false);
    list.classList.remove('is-about');
    if (state === 'about') {
      state = 'artist';
      sendViewCenter();
    }
    if (state !== 'list') {
      // From one artist, or the about text, to another artist: the old text
      // goes, then the new comes.
      state = 'artist';
      concealInfo(function () {
        revealInfo(article, 0);
        if (phone.matches) showAtArrival(article, group, Math.max(0, mediaGone - performance.now()));
      });
    } else {
      // The text comes in once the listing has closed.
      var closed = collapse();
      revealInfo(article, closed);
      if (phone.matches) showAtArrival(article, group, Math.max(closed, MEDIA_GONE));
    }
    // ship-highlight.js reads this to go back to this artist's light.
    list.dataset.selected = link.dataset.index;
    aimShip(group, article);
    if (!phone.matches) showAtArrival(article, group);
  }

  // The about text in the text panel, in the same frame as an artwork, but
  // with no media, no pager, and no laser: the camera goes back to the
  // listing's view.
  var aboutArticle = articles.filter(function (a) { return a.dataset.slug === 'about'; })[0] || null;
  function openAbout(push) {
    if (state === 'about' || !aboutArticle) return;
    uiClick();
    document.title = 'About — ' + HOME_TITLE.replace(/^.*—\s*/, '');
    if (push) history.pushState({ about: true }, '', '/about/');
    cancelArrival();
    document.body.classList.remove('has-no-foot');
    hideMedia();
    hidePager();
    setShip(true, MEDIA_GONE);
    delete list.dataset.selected;
    list.classList.add('is-about');
    lightGroup(null);
    focusGroup(null);
    if (state === 'artist') {
      state = 'about';
      concealInfo(function () { revealInfo(aboutArticle, 0); });
    } else {
      revealInfo(aboutArticle, collapse('about'));
    }
    sendViewCenter();
  }

  // The "?" box opens the about text, and closes it again.
  var aboutLink = list.querySelector('.title-box-about');
  if (aboutLink) {
    aboutLink.addEventListener('click', function (event) {
      if (isModified(event)) return;
      event.preventDefault();
      if (state === 'about') openHome(true);
      else openAbout(true);
    });
  }

  function openHome(push) {
    uiClick();
    document.title = HOME_TITLE;
    list.classList.remove('is-about');
    state = 'list';
    sendViewCenter();
    if (push) history.pushState({}, '', '/');
    // The text goes first, then the listing opens in its place.
    cancelArrival();
    hideMedia();
    hidePager();
    document.body.classList.remove('has-no-foot');
    setShip(true, MEDIA_GONE);
    stepShade(false);
    concealInfo(expand);
    delete list.dataset.selected;
    lightGroup(null);
    focusGroup(null);
  }

  list.addEventListener('click', function (event) {
    var link = event.target.closest('.toc-link');
    if (!link || event.defaultPrevented || event.button !== 0) return;
    if (isModified(event)) return;
    event.preventDefault();
    openArtist(link, true);
  });

  // The site name is a link to "/". In the artist view, it goes back to the
  // listing without a reload. In the listing, it does nothing.
  if (title) {
    title.addEventListener('click', function (event) {
      if (isModified(event)) return;
      event.preventDefault();
      if (state !== 'list') openHome(true);
    });
  }

  // Escape goes back to the listing. An Escape that is for the video does not:
  // - With the focus in the video, the key goes to the video's own page and
  //   never comes here.
  // - An Escape that leaves full screen can come here, just before or just
  //   after the change, so it does not count for FULLSCREEN_WAIT after it.
  var FULLSCREEN_WAIT = 800; // milliseconds
  var fullscreenLeft = -Infinity;

  function onFullscreen() {
    if (!document.fullscreenElement && !document.webkitFullscreenElement) fullscreenLeft = performance.now();
  }
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('webkitfullscreenchange', onFullscreen);

  function escapeHome() {
    if (state === 'list') return;
    if (pictureOpen()) {
      closePicture();
      return;
    }
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    if (performance.now() - fullscreenLeft < FULLSCREEN_WAIT) return;
    if (media && media.contains(document.activeElement)) return;
    openHome(true);
  }

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || event.isComposing) return;
    if (isModified(event)) return;
    escapeHome();
  });

  // On the listing URL, the listing opens the same way as on the way back
  // from an artist: the rows start hidden and come in one at a time from the
  // top down, after a short pause that shows the title box alone first.
  // This script runs at the end of the body, before the first paint, so the
  // full listing does not flash first. Without JavaScript, the listing shows
  // at once.
  var INTRO_PAUSE = 250; // milliseconds

  // ── First load ───────────────────────────────────────────────────────────
  //
  // Nothing moves until the fonts are in and the ship has warmed up and sent
  // 'ship:shown' (see warmUp in ship/src/main.js). The ship shares this
  // page's main thread, so the rows would step unevenly while it builds and
  // compiles. Until then, the loading screen covers the page (see
  // templates/_loader.njk). After READY_LIMIT, the page starts anyway.
  var READY_LIMIT = 8000; // milliseconds
  var shipShown = new Promise(function (resolve) {
    if (!frame) return resolve();
    window.addEventListener('message', function onShown(event) {
      if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
      if (!event.data || event.data.type !== 'ship:shown') return;
      window.removeEventListener('message', onShown);
      resolve();
    });
  });
  // The font stylesheet loads on its own, so wait for it first, and then for
  // the two faces that every page uses.
  var fontsIn = new Promise(function (resolve) {
    var sheet = document.getElementById('web-fonts');
    if (!sheet || sheet.dataset.done) return resolve();
    sheet.addEventListener('load', resolve);
    sheet.addEventListener('error', resolve);
  }).then(function () {
    if (!document.fonts || !document.fonts.load) return;
    return Promise.all([
      document.fonts.load('200 75% 11px "Martian Mono"'),
      document.fonts.load('900 125% 11px "Mona Sans"'),
    ]).then(function () { return document.fonts.ready; });
  }).catch(function () {});
  var ready = Promise.race([
    // A phone's artwork has no ship to wait for.
    Promise.all([fontsIn, phone.matches && state === 'artist' ? null : shipShown]),
    new Promise(function (resolve) { setTimeout(resolve, READY_LIMIT); }),
  ]);

  // On an artist URL, the text starts hidden too, so it does not flash before
  // its line-by-line entry.
  if (state !== 'list' && shownInfo) shownInfo.style.clipPath = 'inset(0 0 100% 0)';
  if (state === 'list') {
    entries.forEach(function (entry) { entry.classList.add('is-gone'); });
  }

  ready.then(function () {
    return window.pageLoader && window.pageLoader.done();
  }).then(function () {
    // The containers build up only now, so the build-up is seen whole. A ship
    // that comes after READY_LIMIT gets the message when it is up.
    function begin() {
      if (frame) frame.contentWindow.postMessage({ type: 'ship:begin' }, window.location.origin);
    }
    begin();
    shipShown.then(begin);
    // On an artist URL, the text comes in line by line after a short pause.
    if (state === 'artist' && shownInfo) {
      stepShade(true);
      revealInfo(shownInfo, INTRO_PAUSE);
      var current = list.querySelector('.toc-link[data-index="' + list.dataset.selected + '"]');
      setPager(current);
      showAtArrival(shownInfo, Number(list.dataset.selected), INTRO_PAUSE);
    }
    // On the about URL, only the text comes in.
    if (state === 'about' && shownInfo) {
      stepShade(true);
      revealInfo(shownInfo, INTRO_PAUSE);
    }
    if (state === 'list') {
      timers.push(setTimeout(function () { step(screenRows(), false); }, INTRO_PAUSE));
    }
  });

  // The ship can be up before these scripts listen, as when it comes from the
  // cache. Its 'ship:ready' is then lost, so ask for it again.
  var heardReady = false;
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () {
      if (!heardReady && frame) frame.contentWindow.postMessage({ type: 'ship:hello' }, window.location.origin);
    }, 0);
  });

  // On an artist URL, light that artist's chunk as soon as the ship is up.
  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin) return;
    if (!frame || event.source !== frame.contentWindow) return;
    if (!event.data) return;
    if (event.data.type === 'ship:ready') heardReady = true;
    if (event.data.type === 'ship:ready' && list.dataset.selected !== undefined) {
      aimShip(Number(list.dataset.selected), shownInfo);
    }
    if (event.data.type === 'ship:arrived') {
      arrivedGroup = event.data.group;
      if (list.dataset.selected === String(arrivedGroup)) arrive();
      return;
    }
    // An artist URL and the about URL start with the tiles hidden. The about
    // URL also starts with the ship in the space right of the text.
    if (event.data.type === 'ship:ready' && state !== 'list') clipTiles(1);
    if (event.data.type === 'ship:ready' && state === 'about') sendViewCenter();
    // On the artwork view, the ship passes the wheel to the page, so the
    // page scrolls with the text also when the pointer is over the ship.
    if (event.data.type === 'ship:wheel') {
      window.scrollBy(0, event.data.dy);
      return;
    }
    // A click on the ship or on the open water goes back to the listing, the
    // same as a click on the site name.
    if (event.data.type === 'ship:escape') {
      escapeHome();
      return;
    }
    if (event.data.type === 'ship:home') {
      if (state !== 'list') openHome(true);
      return;
    }
    // A click on a chunk of the ship chooses that artist, the same as a click
    // on the name. A click on the chosen artist's chunk does nothing.
    if (event.data.type === 'ship:select') {
      var link = list.querySelector('.toc-link[data-index="' + event.data.group + '"]');
      if (link && list.dataset.selected !== link.dataset.index) openArtist(link, true);
    }
  });

  window.addEventListener('popstate', function () {
    var path = window.location.pathname;
    var link = list.querySelector('.toc-link[href="' + path + '"]');
    if (link) openArtist(link, false);
    else if (path === '/about/') openAbout(false);
    else openHome(false);
  });
})();
