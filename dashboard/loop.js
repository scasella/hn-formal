/* hn-formal loop dashboard. Served at <prefix>/loop/index.html; reads
   releases.json and runs.json (CONTRACT.md shapes) from next to this document
   and fills the static page. Every site URL here is relative to the document,
   so the Pages path prefix (/hn-formal) needs no configuration. All data is
   inserted with textContent; nothing from the JSON is ever parsed as HTML.
   No inline style attributes anywhere (strict CSP). */
(function () {
  'use strict';

  var ALLOWED_AXIOMS = { 'propext': 1, 'Classical.choice': 1, 'Quot.sound': 1 };
  var REPO_URL = 'https://github.com/scasella/hn-formal';
  var VIEWS = [
    { file: 'index-1280.png', label: '1280px Front Page', mobile: false },
    { file: 'index-375.png', label: '375px Mobile', mobile: true },
    { file: 'item-1280.png', label: '1280px Discussion Thread', mobile: false }
  ];

  var allReleases = [];
  var currentReleaseId = null;
  var galleryView = 'index-375.png';
  var allRuns = [];
  var runsFilterMode = 'all';

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') e.textContent = attrs[k];
        else if (k === 'class') e.className = attrs[k];
        else if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
      });
    }
    if (children) {
      children.forEach(function (c) {
        if (c === null || c === undefined) return;
        e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return e;
  }

  function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  /* "20261009-031500-ab12cd3" or "20261009-030000" -> Date (UTC) or null */
  function dateFromId(id) {
    var m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(String(id || ''));
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  }

  /* epoch seconds or milliseconds -> Date or null */
  function dateFromEpoch(t) {
    if (!isNum(t) || t <= 0) return null;
    return new Date(t > 1e12 ? t : t * 1000);
  }

  function fmtDate(d) {
    if (!d || isNaN(d.getTime())) return '–';
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' UTC';
  }

  function fmtUsd(x) { return isNum(x) ? '$' + x.toFixed(2) : '–'; }

  function fmtNum(x, digits) { return isNum(x) ? (digits ? x.toFixed(digits) : String(x)) : '–'; }

  function fmtDuration(a, b) {
    var da = dateFromEpoch(a), db = dateFromEpoch(b);
    if (!da || !db) return '';
    var s = Math.max(0, Math.round((db - da) / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? h + 'h ' + m + 'm' : m + 'm';
  }

  function repoReleaseTree(id) {
    return REPO_URL + '/tree/main/releases/' + encodeURIComponent(id);
  }

  function repoReleaseFile(id, file) {
    return REPO_URL + '/blob/main/releases/' + encodeURIComponent(id) + '/' + encodeURIComponent(file);
  }

  function repoRunFile(runId) {
    return REPO_URL + '/blob/main/runs/' + encodeURIComponent(runId) + '.json';
  }

  function shotUrl(id, file) {
    return 'releases/' + encodeURIComponent(id) + '/' + file;
  }

  function scoreNode(judge) {
    var score = judge && isNum(judge.score) ? judge.score : null;
    var wrap = el('span', { 'class': 'score' });
    if (score === null) { wrap.appendChild(el('span', { 'class': 'score-n', text: 'no score' })); return wrap; }
    var meter = el('meter', { min: '0', max: '100', low: '40', high: '70', optimum: '100', value: String(score) });
    meter.setAttribute('aria-label', 'Judge score ' + score + ' of 100');
    wrap.appendChild(meter);
    wrap.appendChild(el('span', { 'class': 'score-n', text: score + ' / 100' }));
    return wrap;
  }

  function subscoreChips(judge) {
    if (!judge) return null;
    var items = [];
    if (isNum(judge.adherence)) items.push('adherence ' + judge.adherence);
    if (isNum(judge.novelty)) items.push('novelty ' + judge.novelty);
    if (isNum(judge.craft)) items.push('craft ' + judge.craft);
    if (!items.length) return null;
    return el('div', { 'class': 'subscores' }, items.map(function (t) {
      return el('span', { 'class': 'subscore', text: t });
    }));
  }

  function axiomsNode(axioms) {
    var wrap = el('span', { 'class': 'axioms' });
    if (!Array.isArray(axioms)) { wrap.appendChild(el('span', { 'class': 'empty', text: 'unknown' })); return wrap; }
    if (axioms.length === 0) { wrap.appendChild(el('code', { text: 'none' })); return wrap; }
    axioms.forEach(function (a) {
      wrap.appendChild(el('code', { 'class': ALLOWED_AXIOMS[a] ? '' : 'axiom-bad', text: String(a) }));
    });
    return wrap;
  }

  function screenshot(id, file, alt, cls) {
    var img = el('img', { 'class': cls || 'shot', src: shotUrl(id, file), alt: alt, loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', function () {
      var ph = el('div', { 'class': 'shot-missing', text: 'screenshot missing' });
      if (img.parentNode) img.parentNode.replaceChild(ph, img);
    });
    return img;
  }

  function pill(kind, text) { return el('span', { 'class': 'pill pill-' + kind, text: text }); }

  /* ---------- current release ---------- */
  function renderCurrent(rel) {
    var box = $('current');
    clear(box);
    if (!rel) {
      box.appendChild(el('p', { 'class': 'empty', text: 'No releases yet. The site is serving the hand-written baseline renderer.' }));
      box.className = 'current current-empty';
      return;
    }
    box.className = 'current';
    var t1 = rel.tier1 || {}, t2 = rel.tier2 || {};

    var activeView = VIEWS[0];
    var figCaptionLabel = el('span', { text: activeView.label });
    var figOpenLink = el('a', { href: shotUrl(rel.id, activeView.file), text: 'Open full PNG' });
    var figCaption = el('figcaption', null, [figCaptionLabel, figOpenLink]);
    var currentShotBox = el('div', null, [
      screenshot(rel.id, activeView.file, 'Front page of generation ' + rel.id + ' (' + activeView.label + ')')
    ]);
    var fig = el('figure', { 'class': 'shot-frame' }, [currentShotBox, figCaption]);

    var switcherButtons = VIEWS.map(function (v, idx) {
      var btn = el('button', {
        type: 'button',
        'class': 'seg-btn',
        'aria-pressed': idx === 0 ? 'true' : 'false',
        text: v.label
      });
      btn.addEventListener('click', function () {
        switcherButtons.forEach(function (b, j) {
          b.setAttribute('aria-pressed', j === idx ? 'true' : 'false');
        });
        clear(currentShotBox);
        currentShotBox.appendChild(
          screenshot(rel.id, v.file, 'Generation ' + rel.id + ' (' + v.label + ')', v.mobile ? 'shot shot-mobile' : 'shot')
        );
        figCaptionLabel.textContent = v.label;
        figOpenLink.setAttribute('href', shotUrl(rel.id, v.file));
      });
      return btn;
    });

    var left = el('div', { 'class': 'current-media' }, [
      el('div', { 'class': 'shot-switch' }, [
        el('div', { 'class': 'seg', role: 'group', 'aria-label': 'Screenshot viewport' }, switcherButtons),
        el('span', { 'class': 'panel-note', text: 'Generation ' + rel.id })
      ]),
      fig
    ]);

    var badges = [];
    if (rel.brief) badges.push(el('span', { 'class': 'brief-badge', text: 'Brief: ' + rel.brief }));
    if (rel.domChanged === true) badges.push(pill('ok', 'New DOM'));
    else if (rel.domChanged === false) badges.push(pill('muted', 'CSS-only restyle'));
    if (rel.briefOk === true) badges.push(pill('ok', 'Brief move verified'));
    else if (rel.briefOk === false) badges.push(pill('warn', 'Brief fallback'));
    if (rel.polished === true) badges.push(pill('ok', 'Restyled from judge notes'));
    if (isNum(rel.specVersion)) badges.push(pill('muted', 'Spec v' + rel.specVersion));

    var judgeCell = [scoreNode(rel.judge)];
    var subs = subscoreChips(rel.judge);
    if (subs) judgeCell.push(subs);

    var t2Cells = [
      el('div', null, [el('dt', { text: 'vnu errors' }), el('dd', { text: fmtNum(t2.vnu) })]),
      el('div', null, [el('dt', { text: 'axe' }), el('dd', { text: fmtNum(t2.axe) })]),
      el('div', null, [el('dt', { text: 'min contrast' }), el('dd', { text: isNum(t2.contrastMin) ? t2.contrastMin.toFixed(2) + ':1' : '–' })]),
      el('div', null, [el('dt', { text: 'reflow' }), el('dd', { text: isNum(t2.reflowWidth) ? t2.reflowWidth + 'px' : '–' })]),
      el('div', null, [el('dt', { text: 'csp' }), el('dd', { text: String(t2.csp || '–') })])
    ];
    if (t2.layout !== undefined) {
      t2Cells.push(el('div', null, [el('dt', { text: 'layout' }), el('dd', { text: String(t2.layout || '–') })]));
    }

    var meta = el('dl', { 'class': 'release-meta' }, [
      el('dt', { text: 'Release' }), el('dd', null, [el('span', { 'class': 'release-id', text: rel.id })]),
      el('dt', { text: 'Date' }), el('dd', { text: fmtDate(dateFromId(rel.id)) }),
      el('dt', { text: 'Run' }), el('dd', null, [el('a', { href: '#run-' + encodeURIComponent(rel.runId || ''), 'class': 'release-id', text: rel.runId || '–' })]),
      el('dt', { text: 'Judge' }), el('dd', null, judgeCell),
      el('dt', { text: 'Tier 1' }), el('dd', null, [
        el('div', null, [
          'lake build ', pill(t1.lakeBuild === 'ok' ? 'ok' : 'fail', String(t1.lakeBuild || '?')),
          ' selftest ', pill(t1.selftest === 'ok' ? 'ok' : 'fail', String(t1.selftest || '?'))
        ]),
        el('div', null, ['axioms ', axiomsNode(t1.axioms)])
      ]),
      el('dt', { text: 'Tier 2' }), el('dd', null, [el('dl', { 'class': 't2' }, t2Cells)]),
      el('dt', { text: 'Model' }), el('dd', { text: (rel.model || '–') + (isNum(rel.repairRounds) ? ', ' + rel.repairRounds + ' repair round' + (rel.repairRounds === 1 ? '' : 's') : '') + (isNum(rel.candidate) ? ' (cand #' + rel.candidate + ')' : '') }),
      el('dt', { text: 'Cost' }), el('dd', { text: fmtUsd(rel.costUsd) }),
      el('dt', { text: 'Diff' }), el('dd', { text: (rel.diffStat || '–') + (rel.previousRelease ? ' vs ' + rel.previousRelease : '') })
    ]);

    var rightChildren = [];
    if (badges.length) rightChildren.push(el('div', { 'class': 'current-badges' }, badges));
    rightChildren.push(meta);
    if (rel.judge && rel.judge.notes) rightChildren.push(el('p', { 'class': 'notes', text: rel.judge.notes }));
    rightChildren.push(el('div', { 'class': 'actions' }, [
      el('a', { 'class': 'btn-link', href: '../', text: 'Open live site' }),
      el('a', { href: repoReleaseFile(rel.id, 'Render.lean'), text: 'Render.lean proof' }),
      el('a', { href: repoReleaseFile(rel.id, 'style.css'), text: 'style.css' }),
      el('a', { href: repoReleaseFile(rel.id, 'report.json'), text: 'report.json' }),
      el('a', { href: repoReleaseTree(rel.id), text: 'All files on GitHub' })
    ]));

    box.appendChild(left);
    box.appendChild(el('div', null, rightChildren));
  }

  /* ---------- gallery ---------- */
  function populateBriefFilter(releases) {
    var sel = $('gallery-brief');
    if (!sel) return;
    while (sel.options.length > 1) sel.remove(1);
    var counts = {};
    releases.forEach(function (r) {
      if (!r.brief) return;
      counts[r.brief] = (counts[r.brief] || 0) + 1;
    });
    Object.keys(counts).sort().forEach(function (b) {
      sel.appendChild(el('option', { value: b, text: b + ' (' + counts[b] + ')' }));
    });
  }

  function filteredReleases() {
    var q = ($('gallery-search') ? $('gallery-search').value : '').trim().toLowerCase();
    var briefFilter = $('gallery-brief') ? $('gallery-brief').value : '';
    var sortMode = $('gallery-sort') ? $('gallery-sort').value : 'newest';

    var list = allReleases.filter(function (r) {
      if (briefFilter && r.brief !== briefFilter) return false;
      if (q) {
        var hay = (String(r.id || '') + ' ' + String(r.brief || '') + ' ' + fmtDate(dateFromId(r.id))).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (sortMode === 'oldest') return String(a.id).localeCompare(String(b.id));
      if (sortMode === 'score') {
        var sa = a.judge && isNum(a.judge.score) ? a.judge.score : -1;
        var sb = b.judge && isNum(b.judge.score) ? b.judge.score : -1;
        return sb - sa || String(b.id).localeCompare(String(a.id));
      }
      if (sortMode === 'novelty') {
        var na = a.judge && isNum(a.judge.novelty) ? a.judge.novelty : -1;
        var nb = b.judge && isNum(b.judge.novelty) ? b.judge.novelty : -1;
        return nb - na || String(b.id).localeCompare(String(a.id));
      }
      return String(b.id).localeCompare(String(a.id));
    });
    return list;
  }

  function renderGallery() {
    var ul = $('gallery');
    clear(ul);
    var countEl = $('gallery-count');
    var list = filteredReleases();

    if (!allReleases.length) {
      if (countEl) countEl.textContent = '0 generations';
      ul.appendChild(el('li', { 'class': 'empty-li' }, [el('p', { 'class': 'empty', text: 'No releases yet.' })]));
      ul.className = 'gallery gallery-empty';
      return;
    }

    if (countEl) {
      countEl.textContent = 'Showing ' + list.length + ' of ' + allReleases.length + ' generations';
    }

    if (!list.length) {
      ul.appendChild(el('li', { 'class': 'empty-li' }, [el('p', { 'class': 'empty', text: 'No generations match that filter.' })]));
      ul.className = 'gallery gallery-empty';
      return;
    }

    ul.className = galleryView === 'index-375.png' ? 'gallery' : 'gallery gallery-wide';

    list.forEach(function (rel) {
      var isCurrent = rel.id === currentReleaseId;
      var tags = [];
      if (isCurrent) tags.push(el('span', { 'class': 'badge-current', text: 'current' }));
      if (rel.domChanged === true) tags.push(pill('ok', 'new DOM'));
      else if (rel.domChanged === false) tags.push(pill('muted', 'CSS-only'));
      if (isNum(rel.specVersion)) tags.push(pill('muted', 'v' + rel.specVersion));

      var metaBits = ['cost ' + fmtUsd(rel.costUsd)];
      if (isNum(rel.repairRounds)) metaBits.push(rel.repairRounds + ' round' + (rel.repairRounds === 1 ? '' : 's'));
      if (rel.judge && isNum(rel.judge.novelty)) metaBits.push('novelty ' + rel.judge.novelty);

      var cardBody = [
        tags.length ? el('div', { 'class': 'card-tags' }, tags) : null,
        el('span', { 'class': 'card-brief', text: rel.brief ? rel.brief : 'Pre-brief baseline' }),
        scoreNode(rel.judge),
        el('span', { 'class': 'card-id', text: rel.id }),
        el('span', { 'class': 'card-date', text: fmtDate(dateFromId(rel.id)) }),
        el('span', { 'class': 'card-date', text: metaBits.join(' · ') }),
        el('div', { 'class': 'card-links' }, [
          el('a', { href: repoReleaseFile(rel.id, 'Render.lean'), text: 'Render.lean' }),
          el('a', { href: repoReleaseFile(rel.id, 'style.css'), text: 'style.css' }),
          el('a', { href: shotUrl(rel.id, 'index-1280.png'), text: '1280px' }),
          el('a', { href: shotUrl(rel.id, 'item-1280.png'), text: 'thread' })
        ])
      ];

      var shotLink = el('a', {
        'class': 'shot-link',
        href: shotUrl(rel.id, galleryView),
        'aria-label': 'View ' + galleryView + ' for generation ' + rel.id
      }, [
        screenshot(rel.id, galleryView, 'Generation ' + rel.id + (rel.brief ? ' (' + rel.brief + ')' : '') + ' view ' + galleryView)
      ]);

      ul.appendChild(el('li', { 'class': isCurrent ? 'is-current' : '' }, [
        shotLink,
        el('div', { 'class': 'card-body' }, cardBody)
      ]));
    });
  }

  function wireGalleryControls() {
    var search = $('gallery-search');
    var briefSel = $('gallery-brief');
    var sortSel = $('gallery-sort');
    var viewGroup = $('gallery-view');
    if (search) search.addEventListener('input', renderGallery);
    if (briefSel) briefSel.addEventListener('change', renderGallery);
    if (sortSel) sortSel.addEventListener('change', renderGallery);
    if (viewGroup) {
      var btns = Array.prototype.slice.call(viewGroup.querySelectorAll('button[data-view]'));
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          galleryView = btn.getAttribute('data-view') || 'index-375.png';
          btns.forEach(function (b) {
            b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
          });
          renderGallery();
        });
      });
    }
  }

  /* ---------- runs ---------- */
  function stopPill(run) {
    var r = String(run.stopReason || (run.released ? 'released' : 'unknown'));
    var kind = r === 'released' ? 'ok' : (r === 'cap-hit' || r === 'killed') ? 'warn' : 'fail';
    return pill(kind, r);
  }

  function tierPill(v) {
    var s = String(v || '–');
    if (s === 'ok') return pill('ok', 'ok');
    if (s === '–') return pill('muted', '–');
    return pill('fail', s);
  }

  function domPill(v) {
    if (v === true) return pill('ok', 'changed');
    if (v === false) return pill('muted', 'CSS-only');
    return pill('muted', '\u2013');
  }

  function briefPill(v) {
    if (v === true) return pill('ok', 'met');
    if (v === false) return pill('fail', 'missed');
    return pill('muted', '\u2013');
  }

  function candidatesTable(run) {
    var pc = Array.isArray(run.perCandidate) ? run.perCandidate : [];
    var tbody = el('tbody');
    pc.forEach(function (c) {
      tbody.appendChild(el('tr', null, [
        el('td', { 'class': 'num', text: fmtNum(c.n) }),
        el('td', { 'class': 'num', text: fmtNum(c.rounds) }),
        el('td', null, [tierPill(c.tier1)]),
        el('td', null, [tierPill(c.tier2)]),
        el('td', { 'class': 'num', text: fmtNum(c.judge) }),
        el('td', { 'class': 'num', text: fmtNum(c.novelty) }),
        el('td', null, [briefPill(c.briefOk)]),
        el('td', null, [domPill(c.domChanged)]),
        el('td', { 'class': 'err', text: c.lastError ? String(c.lastError) : '' })
      ]));
    });
    return el('div', null, [
      el('table', { 'class': 'cands' }, [
        el('thead', null, [el('tr', null, [
          el('th', { scope: 'col', text: '#' }), el('th', { scope: 'col', text: 'Rounds' }),
          el('th', { scope: 'col', text: 'Tier 1' }), el('th', { scope: 'col', text: 'Tier 2' }),
          el('th', { scope: 'col', text: 'Judge' }), el('th', { scope: 'col', text: 'Novelty' }),
          el('th', { scope: 'col', text: 'Brief' }), el('th', { scope: 'col', text: 'DOM' }),
          el('th', { scope: 'col', text: 'Last error' })
        ])]),
        tbody
      ]),
      run.runId ? el('p', { 'class': 'run-details-link' }, [
        el('a', { href: repoRunFile(run.runId), text: 'View full run record JSON on GitHub' })
      ]) : null
    ]);
  }

  function updateRunTelemetry(runs) {
    var totalSpend = 0;
    var sumCands = 0;
    var sumT1 = 0;
    var sumT2 = 0;
    var releasedCount = 0;
    var failCount = 0;

    runs.forEach(function (r) {
      if (isNum(r.costUsd)) totalSpend += r.costUsd;
      if (isNum(r.candidates)) sumCands += r.candidates;
      if (isNum(r.passedTier1)) sumT1 += r.passedTier1;
      if (isNum(r.passedTier2)) sumT2 += r.passedTier2;
      if (r.stopReason === 'released' || r.released) releasedCount++;
      else failCount++;
    });

    $('stat-runs').textContent = String(runs.length);
    var runsSub = $('stat-runs-sub');
    if (runsSub) runsSub.textContent = releasedCount + ' released · ' + failCount + ' non-release';
    $('stat-spend').textContent = fmtUsd(totalSpend);

    var t1El = $('stat-t1-rate');
    var t1Sub = $('stat-t1-sub');
    var t2El = $('stat-t2-rate');
    var t2Sub = $('stat-t2-sub');
    if (sumCands > 0) {
      if (t1El) t1El.textContent = ((sumT1 / sumCands) * 100).toFixed(1) + '%';
      if (t1Sub) t1Sub.textContent = sumT1 + ' / ' + sumCands + ' candidates';
      if (t2El) t2El.textContent = ((sumT2 / sumCands) * 100).toFixed(1) + '%';
      if (t2Sub) t2Sub.textContent = sumT2 + ' / ' + sumCands + ' candidates';
    }
  }

  function renderRuns() {
    var tbody = $('runs-body');
    clear(tbody);
    var empty = $('runs-empty');
    var countEl = $('runs-count');

    var list = runsFilterMode === 'fail'
      ? allRuns.filter(function (r) { return r.stopReason !== 'released'; })
      : allRuns;

    if (countEl) countEl.textContent = 'Showing ' + list.length + ' of ' + allRuns.length + ' runs';

    if (!list.length) {
      empty.hidden = false;
      $('runs-table').hidden = true;
      return;
    }
    empty.hidden = true;
    $('runs-table').hidden = false;

    list.forEach(function (run, i) {
      var hasInlineCands = Array.isArray(run.perCandidate) && run.perCandidate.length > 0;
      var detailsId = 'run-details-' + i;
      var started = dateFromEpoch(run.startedAt) || dateFromId(run.runId);
      var dur = fmtDuration(run.startedAt, run.finishedAt);

      var actionCell;
      if (hasInlineCands) {
        actionCell = el('button', {
          'class': 'toggle',
          type: 'button',
          'aria-expanded': 'false',
          'aria-controls': detailsId,
          text: 'Candidates'
        });
      } else if (run.runId) {
        actionCell = el('a', {
          href: repoRunFile(run.runId),
          text: 'Run JSON'
        });
      } else {
        actionCell = el('span', { 'class': 'card-date', text: '–' });
      }

      var releasedCell = run.released
        ? el('a', { href: repoReleaseTree(String(run.released)), 'class': 'mono', text: String(run.released) })
        : pill('muted', 'none');

      var row = el('tr', { 'class': 'run-row', id: 'run-' + encodeURIComponent(run.runId || String(i)) }, [
        el('td', null, [
          el('span', { 'class': 'mono', text: run.runId || '–' }),
          el('br'),
          el('span', { 'class': 'card-date', text: fmtDate(started) + (dur ? ' · ' + dur : '') })
        ]),
        el('td', { 'class': 'num', text: fmtNum(run.candidates) }),
        el('td', { 'class': 'num', text: fmtNum(run.passedTier1) }),
        el('td', { 'class': 'num', text: fmtNum(run.passedTier2) }),
        el('td', null, [releasedCell]),
        el('td', { 'class': 'num', text: fmtUsd(run.costUsd) + (isNum(run.calls) ? ' · ' + run.calls + ' calls' : '') }),
        el('td', null, [stopPill(run)]),
        el('td', null, [actionCell])
      ]);
      tbody.appendChild(row);

      if (hasInlineCands) {
        var details = el('tr', { 'class': 'details-row', id: detailsId, hidden: '' }, [
          el('td', { colspan: '8' }, [candidatesTable(run)])
        ]);
        actionCell.addEventListener('click', function () {
          var open = actionCell.getAttribute('aria-expanded') === 'true';
          actionCell.setAttribute('aria-expanded', open ? 'false' : 'true');
          details.hidden = open;
          row.classList.toggle('is-open', !open);
        });
        tbody.appendChild(details);
      }
    });
  }

  function wireRunsControls() {
    var allBtn = $('runs-filter-all');
    var failBtn = $('runs-filter-fail');
    if (!allBtn || !failBtn) return;
    allBtn.addEventListener('click', function () {
      runsFilterMode = 'all';
      allBtn.setAttribute('aria-pressed', 'true');
      failBtn.setAttribute('aria-pressed', 'false');
      renderRuns();
    });
    failBtn.addEventListener('click', function () {
      runsFilterMode = 'fail';
      allBtn.setAttribute('aria-pressed', 'false');
      failBtn.setAttribute('aria-pressed', 'true');
      renderRuns();
    });
  }

  /* ---------- load ---------- */
  function load(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!Array.isArray(j)) throw new Error(url + ': expected a JSON array');
      return j;
    });
  }

  function fail(where, err) {
    var box = $(where);
    if (!box) return;
    clear(box);
    box.appendChild(el('p', { 'class': 'error', text: 'Could not load data: ' + (err && err.message ? err.message : String(err)) }));
  }

  wireGalleryControls();
  wireRunsControls();

  load('releases.json').then(function (releases) {
    allReleases = releases;
    var cur = releases[0] || null;
    currentReleaseId = cur ? cur.id : null;

    $('stat-releases').textContent = String(releases.length);
    var relSub = $('stat-releases-sub');
    if (relSub && cur && cur.brief) relSub.textContent = 'Latest: ' + cur.brief;
    $('stat-spec').textContent = cur && isNum(cur.specVersion) ? 'v' + cur.specVersion : '–';

    populateBriefFilter(releases);
    renderCurrent(cur);
    renderGallery();
  }).catch(function (e) { fail('current', e); fail('gallery', e); });

  load('runs.json').then(function (runs) {
    allRuns = runs;
    updateRunTelemetry(runs);
    renderRuns();
  }).catch(function (e) {
    $('runs-table').hidden = true;
    var p = $('runs-empty');
    p.hidden = false;
    p.className = 'error';
    p.textContent = 'Could not load runs: ' + (e && e.message ? e.message : String(e));
  });
})();
