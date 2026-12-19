(function () {
  'use strict';

  var SECRET_PATTERNS = [
    /rtmps?:\/\/[^\s]+\/[^\s]{6,}/i,
    /\b(?:sk_live|sk_test|pk_live|ghp|gho|AKIA)[A-Za-z0-9_-]{8,}/,
    /\bBearer\s+[A-Za-z0-9._-]{12,}/i,
    /\b(?:password|passwd|stream[_ -]?key|contribution[_ -]?key|secret)\s*[:=]\s*\S{4,}/i,
    /\b[0-9a-f]{32,}\b/i
  ];

  function containsLikelySecret(text) {
    var value = String(text || '');
    for (var i = 0; i < SECRET_PATTERNS.length; i++) {
      if (SECRET_PATTERNS[i].test(value)) return true;
    }
    return false;
  }

  function buildReport(fields) {
    var os = (fields.os || '').trim() || '(not specified)';
    var version = (fields.version || '').trim() || '(not specified)';
    var symptom = (fields.symptom || '').trim() || '(not specified)';
    var details = (fields.details || '').trim() || '(describe what happened; never include stream keys or passwords)';
    return [
      'Operating system: ' + os,
      'App version: ' + version,
      'Symptom category: ' + symptom,
      'Exact status text / details:',
      details
    ].join('\n');
  }

  function buildMailtoHref(fields, report) {
    var symptom = (fields.symptom || '').trim() || 'Support Request';
    var subject = 'Emberstage Support: ' + symptom;
    return 'mailto:support@emberstage.live?subject=' +
      encodeURIComponent(subject) +
      '&body=' +
      encodeURIComponent(report);
  }

  function selectFallback(node) {
    if (!node || typeof document.createRange !== 'function' || typeof window.getSelection !== 'function') return;
    try {
      var range = document.createRange();
      range.selectNodeContents(node);
      var sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch (e) {}
  }

  function flashCopied(btn) {
    var copyLabel = btn.querySelector('[data-copy-label]');
    var copiedLabel = btn.querySelector('[data-copied-label]');
    if (copyLabel) copyLabel.hidden = true;
    if (copiedLabel) copiedLabel.hidden = false;
    btn.classList.add('is-copied');
    if (btn._copyTimer) clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(function () {
      if (copyLabel) copyLabel.hidden = false;
      if (copiedLabel) copiedLabel.hidden = true;
      btn.classList.remove('is-copied');
    }, 2000);
  }

  function initBuilder(root) {
    var osEl = root.querySelector('[data-field="os"]');
    var versionEl = root.querySelector('[data-field="version"]');
    var symptomEl = root.querySelector('[data-field="symptom"]');
    var detailsEl = root.querySelector('[data-field="details"]');
    var warningEl = root.querySelector('[data-secret-warning]');
    var previewEl = root.querySelector('[data-support-preview]');
    var mailtoEl = root.querySelector('[data-support-mailto]');
    var copyBtn = root.querySelector('[data-support-copy]');

    function readFields() {
      return {
        os: osEl ? osEl.value : '',
        version: versionEl ? versionEl.value : '',
        symptom: symptomEl ? symptomEl.value : '',
        details: detailsEl ? detailsEl.value : ''
      };
    }

    function update() {
      var fields = readFields();
      var report = buildReport(fields);
      if (previewEl) previewEl.textContent = report;
      if (mailtoEl) mailtoEl.setAttribute('href', buildMailtoHref(fields, report));
      if (warningEl) {
        var combined = fields.version + '\n' + fields.details;
        warningEl.hidden = !containsLikelySecret(combined);
      }
    }

    var inputs = [osEl, versionEl, symptomEl, detailsEl];
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i]) {
        inputs[i].addEventListener('input', update);
        inputs[i].addEventListener('change', update);
      }
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = previewEl ? previewEl.textContent : buildReport(readFields());
        var clip = typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function'
          ? navigator.clipboard
          : null;
        if (!clip) {
          selectFallback(previewEl);
          return;
        }
        try {
          var res = clip.writeText(text);
          if (res && typeof res.then === 'function') {
            res.then(function () { flashCopied(copyBtn); }, function () { selectFallback(previewEl); });
          } else {
            flashCopied(copyBtn);
          }
        } catch (e) {
          selectFallback(previewEl);
        }
      });
    }

    update();
  }

  if (typeof window !== 'undefined') {
    window.__emberstageSupport = {
      containsLikelySecret: containsLikelySecret,
      buildReport: buildReport,
      buildMailtoHref: buildMailtoHref
    };
  }

  if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
    var builders = document.querySelectorAll('[data-support-builder]');
    for (var i = 0; i < builders.length; i++) {
      initBuilder(builders[i]);
    }
  }
})();
