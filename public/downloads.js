(function () {
  'use strict';

  function detectOs(nav) {
    if (!nav) return null;

    var uad = nav.userAgentData;
    var uadPlatform = uad && typeof uad.platform === 'string' ? uad.platform.trim() : '';
    if (uadPlatform) {
      if (/^win/i.test(uadPlatform)) return 'windows';
      if (/^mac/i.test(uadPlatform)) return 'macos';
      if (/^linux/i.test(uadPlatform)) return 'linux';
      return null;
    }

    var platform = typeof nav.platform === 'string' ? nav.platform : '';
    var ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
    if (/android|iphone|ipad|ipod|cros/i.test(ua) || /android|iphone|ipad|ipod/i.test(platform)) {
      return null;
    }
    if (/mac/i.test(platform) && nav.maxTouchPoints > 1) {
      return null;
    }

    var combined = platform + ' ' + ua;
    if (/win/i.test(combined)) return 'windows';
    if (/mac/i.test(combined)) return 'macos';
    if (/linux|x11/i.test(combined)) return 'linux';
    return null;
  }

  function highlightOs(doc, nav) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    var os = detectOs(nav);
    if (!os) return;

    var nodes = doc.querySelectorAll('[data-os]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute('data-os') !== os) continue;
      el.classList.add('os-match');
      var badge = el.querySelector('[data-os-badge]');
      if (badge) badge.hidden = false;
    }
  }

  highlightOs(typeof document !== 'undefined' ? document : null, typeof navigator !== 'undefined' ? navigator : null);
})();
