(function () {
  'use strict';

  // Rivalries (0411). /j/<token>: a captain's email invite, which opens
  // Hound signed in and on the team (hound://j/<token>). /r/<code>: a team's
  // code to share, which opens Hound on Join your team (hound://r/<code>).
  // Both show the team and who it's against (rivalry_public, signed out:
  // nothing personal), how to get Hound, and the code to type.

  var cfg = window.HOUND_CONFIG || {};
  var isConfigured =
    !!cfg.supabaseUrl &&
    !!cfg.supabasePublishableKey &&
    cfg.supabaseUrl.indexOf('YOUR_') !== 0 &&
    cfg.supabasePublishableKey.indexOf('YOUR_') !== 0;
  var client = isConfigured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey) : null;
  var card = document.getElementById('invite-card');

  var COLORS = {
    red: '#d94b4b', green: '#2e9e5b', blue: '#3b74d9', orange: '#e8772e',
    purple: '#8a5cd6', teal: '#1f9e9a', gold: '#c99a1d', navy: '#2b3f73'
  };

  function escapeHtml(s) {
    var div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML;
  }
  function render(html) { card.innerHTML = html; }
  function pretty(code) { return code && code.length > 3 ? code.slice(0, 3) + '-' + code.slice(3) : code; }

  var parts = window.location.pathname.split('/').filter(Boolean);
  var kind = parts[0] === 'j' ? 'j' : 'r';
  var raw = parts[parts.length - 1] || '';
  var token = kind === 'j' ? raw.replace(/[^a-f0-9]/g, '') : null;
  var code = kind === 'r' ? raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : null;

  function notFound() {
    render(
      '<h2 class="section-title">This team link doesn’t work</h2>' +
      '<p class="section-sub">It may have been mistyped, or the rivalry is over. Ask your captain for the team code.</p>' +
      '<p><a class="btn btn-secondary btn-block" href="/get">Get Hound</a></p>'
    );
  }

  if (!isConfigured) {
    render('<p class="section-sub">This site isn’t connected to a Hound project yet — see site/README.md.</p>');
    return;
  }
  if ((kind === 'j' && (!token || token.length < 20)) || (kind === 'r' && code.length !== 6)) {
    notFound();
    return;
  }

  client.rpc('rivalry_public', { p_code: code, p_token: token })
    .then(function (res) {
      if (res.error || !res.data || res.data.phase === 'over' || res.data.phase === 'cancelled') {
        notFound();
        return;
      }
      show(res.data);
    })
    .catch(notFound);

  function show(d) {
    var color = COLORS[d.color] || '#e8772e';
    var others = (d.others || []).map(function (o) {
      return '<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:' + (COLORS[o.color] || '#888') +
        ';color:#fff;font-weight:600;font-size:13px;margin:2px">' + escapeHtml(o.name) + '</span>';
    }).join(' ');
    var starts = new Date(d.starts_on + 'T12:00:00');
    var when = d.phase === 'upcoming'
      ? 'Starts ' + starts.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + d.days + ' days'
      : d.days + ' days · on now';
    var mates = d.teammates === 1 ? '1 teammate is in' : d.teammates + ' teammates are in';
    var hi = d.name ? 'Hi ' + escapeHtml(d.name) + '! ' : '';
    var o = window.HoundOpen;
    var path = kind === 'j' ? 'j/' + token : 'r/' + code;
    var href = o ? o.appHref(path) : 'hound://' + path;
    var codeBox = d.code
      ? '<p class="section-sub" style="margin:0 0 8px">Or in Hound tap <b>Got a team code?</b> and enter:</p>' +
        '<div class="linkbox"><span style="flex:1;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:18px;letter-spacing:0.08em;user-select:all">' +
        escapeHtml(pretty(d.code)) + '</span><button class="copy-btn" id="copy-code">Copy</button></div>'
      : '';
    render(
      '<div style="background:' + color + ';color:#fff;border-radius:14px;padding:16px 18px;margin-bottom:14px">' +
        '<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.85">' + escapeHtml(d.rivalry) + '</div>' +
        '<div style="font-size:26px;font-weight:700;margin-top:2px">' + escapeHtml(d.side) + '</div>' +
        '<div style="font-size:14px;opacity:.9;margin-top:4px">' + escapeHtml(when) + '</div>' +
      '</div>' +
      '<p class="section-sub" style="margin:0 0 6px">Against</p><p style="margin:0 0 12px">' + others + '</p>' +
      '<p class="section-sub">' + hi + escapeHtml(mates) + '. Your team’s score is its average Move points, so every walk, run and workout counts the same.</p>' +
      (o ? o.iosInAppHtml() : '') +
      '<p><a class="btn ' + (o && o.stuck ? 'btn-secondary' : 'btn-primary') + ' btn-block" href="' + href + '">' +
        (kind === 'j' ? 'Join ' + escapeHtml(d.side) + ' in Hound' : 'Open in Hound') + '</a></p>' +
      '<div class="notes">' +
        '<p class="section-sub" style="margin:0 0 8px"><b>No Hound yet?</b> Get it' +
          (kind === 'j' ? ', then come back and tap the button above again: you’ll be signed in and on the team, no password.' : ', then come back and tap Open in Hound.') +
        '</p>' +
        '<p><a class="btn btn-secondary btn-block" href="/get?c=rivalry">Get Hound</a></p>' +
        codeBox +
      '</div>'
    );
    var btn = document.getElementById('copy-code');
    if (btn) btn.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pretty(d.code)).then(function () {
          btn.textContent = 'Copied!';
          setTimeout(function () { btn.textContent = 'Copy'; }, 2000);
        }).catch(function () {});
      }
    });
    o && o.wireCopyLink();
  }
})();
