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

  function getCopyMessage(doc, key, fallback) {
    if (doc && typeof doc.querySelector === 'function') {
      var msgEl = doc.querySelector('[data-copy-msg="' + key + '"]');
      if (msgEl && typeof msgEl.textContent === 'string' && msgEl.textContent.trim()) {
        return msgEl.textContent.trim();
      }
    }
    return fallback;
  }

  function announceStatus(doc, message) {
    if (!doc || typeof doc.querySelector !== 'function' || !message) return;
    var statusEl = doc.querySelector('[data-copy-status]');
    if (!statusEl) return;
    if (statusEl._announceTimer && typeof clearTimeout === 'function') {
      clearTimeout(statusEl._announceTimer);
      statusEl._announceTimer = null;
    }
    statusEl.textContent = '';
    if (typeof setTimeout === 'function') {
      statusEl._announceTimer = setTimeout(function () {
        statusEl.textContent = message;
        statusEl._announceTimer = null;
      }, 0);
    } else {
      statusEl.textContent = message;
    }
  }

  function showCopied(btn, doc) {
    var copyLabel = typeof btn.querySelector === 'function' ? btn.querySelector('[data-copy-label]') : null;
    var copiedLabel = typeof btn.querySelector === 'function' ? btn.querySelector('[data-copied-label]') : null;
    if (copyLabel && copiedLabel) {
      copyLabel.hidden = true;
      copiedLabel.hidden = false;
    }
    if (btn.classList && typeof btn.classList.add === 'function') {
      btn.classList.add('is-copied');
    }
    announceStatus(doc, getCopyMessage(doc, 'copied', 'SHA-256 checksum copied to clipboard.'));
    if (typeof setTimeout === 'function') {
      if (btn._copyTimer && typeof clearTimeout === 'function') {
        clearTimeout(btn._copyTimer);
      }
      btn._copyTimer = setTimeout(function () {
        if (copyLabel && copiedLabel) {
          copyLabel.hidden = false;
          copiedLabel.hidden = true;
        }
        if (btn.classList && typeof btn.classList.remove === 'function') {
          btn.classList.remove('is-copied');
        }
        btn._copyTimer = null;
      }, 2000);
    }
  }

  function selectFallback(btn, doc, win) {
    var container = btn.parentNode;
    var codeEl = container && typeof container.querySelector === 'function' ? container.querySelector('code') : null;
    if (!codeEl || typeof doc.createRange !== 'function' || !win || typeof win.getSelection !== 'function') return;
    var range = doc.createRange();
    if (typeof range.selectNodeContents !== 'function') return;
    range.selectNodeContents(codeEl);
    var sel = win.getSelection();
    if (sel && typeof sel.removeAllRanges === 'function' && typeof sel.addRange === 'function') {
      sel.removeAllRanges();
      sel.addRange(range);
      announceStatus(doc, getCopyMessage(doc, 'selected', 'SHA-256 checksum selected. Press Ctrl+C or Cmd+C to copy.'));
    }
  }

  function bindSha256Copy(doc, nav, win) {
    if (!doc || typeof doc.addEventListener !== 'function') return;
    doc.addEventListener('click', function (event) {
      var target = event && event.target;
      if (!target) return;
      var btn = typeof target.closest === 'function'
        ? target.closest('[data-copy-sha256]')
        : (typeof target.getAttribute === 'function' && target.getAttribute('data-copy-sha256') ? target : null);
      if (!btn) return;
      var hash = btn.getAttribute('data-copy-sha256');
      if (!hash) return;

      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        try {
          var result = nav.clipboard.writeText(hash);
          if (result && typeof result.then === 'function') {
            result.then(function () {
              showCopied(btn, doc);
            }, function () {
              selectFallback(btn, doc, win);
            });
          } else {
            showCopied(btn, doc);
          }
        } catch (_err) {
          selectFallback(btn, doc, win);
        }
      } else {
        selectFallback(btn, doc, win);
      }
    });
  }

  var docRef = typeof document !== 'undefined' ? document : null;
  var navRef = typeof navigator !== 'undefined' ? navigator : null;
  var winRef = typeof window !== 'undefined' ? window : null;
  highlightOs(docRef, navRef);
  bindSha256Copy(docRef, navRef, winRef);
})();
