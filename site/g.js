(function () {
  'use strict';

  // /g/<id>: a Global challenge's invite link (0543; Admin → a Global → Share
  // an invite link). Shows what it is (global_challenge_public, signed out)
  // and opens Hound right on its page (hound://g/<id>), where a goal each
  // asks for the goal and Join. Without Hound: how to get it; getting it here
  // copies the link, which Hound's first screen pastes.

  var cfg = window.HOUND_CONFIG || {};
  var isConfigured =
    !!cfg.supabaseUrl &&
    !!cfg.supabasePublishableKey &&
    cfg.supabaseUrl.indexOf('YOUR_') !== 0 &&
    cfg.supabasePublishableKey.indexOf('YOUR_') !== 0;

  var client = isConfigured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey) : null;
  var card = document.getElementById('invite-card');

  function escapeHtml(s) {
    var div = document.createElement('div');
    div.textContent = s == null ? '' : String(s);
    return div.innerHTML;
  }

  function render(html) {
    card.innerHTML = html;
  }

  // vercel.json rewrites /g/<id> to this page and keeps the URL.
  function idFromPath() {
    var parts = window.location.pathname.split('/').filter(Boolean);
    var id = (parts[parts.length - 1] || '').toLowerCase();
    return /^[0-9a-f-]{36}$/.test(id) ? id : null;
  }

  function openApp(id) {
    var o = window.HoundOpen;
    var href = o ? o.appHref('g/' + id) : 'hound://g/' + id;
    var button = '<p><a class="btn ' + (o && o.stuck ? 'btn-secondary' : 'btn-primary') + ' btn-block" id="open-app" href="' + href + '">Open in Hound</a></p>';
    return (o ? o.iosInAppHtml() : '') + button;
  }

  if (!isConfigured) {
    render('<p class="section-sub">This site isn’t connected to a Hound project yet — see site/README.md.</p>');
    return;
  }

  var id = idFromPath();
  if (!id) {
    render('<h2 class="section-title">This challenge link doesn’t look right</h2>');
    return;
  }

  function notFound() {
    render(
      '<h2 class="section-title">This challenge has ended</h2>' +
      '<p class="section-sub">Open Hound and look under <b>Games</b> → <b>Join</b> for what’s on now.</p>' +
      '<p><a class="btn btn-secondary btn-block" href="/get">Get Hound</a></p>'
    );
  }

  client.rpc('global_challenge_public', { p_id: id })
    .then(function (res) {
      var row = res.data && res.data[0];
      if (res.error || !row) {
        notFound();
        return;
      }
      show(row);
    })
    .catch(notFound);

  function show(row) {
    var starts = new Date(row.starts_at);
    var startsWord = starts > new Date()
      ? 'Starts ' + starts.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : 'Running now';
    var n = row.participant_count || 0;
    var joined = n === 1 ? '1 person is in' : n.toLocaleString() + ' people are in';
    var how = row.goal_each ? 'Pick your own goal and join with Hound.' : 'Join with Hound.';
    render(
      '<p class="section-sub" style="margin:0;text-transform:uppercase;letter-spacing:.06em;font-size:12px">' +
        'Everyone on Hound · ' + escapeHtml(startsWord) + '</p>' +
      '<h2 class="section-title">' + escapeHtml(row.name) + '</h2>' +
      '<p class="section-sub">' + escapeHtml(joined) + '. ' + escapeHtml(how) + '</p>' +
      openApp(id) +
      '<p class="section-sub" style="font-size:13px">Hound opened but not on this challenge? Update Hound in the App Store or Google Play and tap again, or find it in <b>Games</b> → <b>Join</b>.</p>' +
      '<div class="notes">' +
        '<p class="section-sub" style="margin:0 0 8px">No Hound yet? Getting it here copies this invite: tap <b>Paste</b> under <b>Got an invite?</b> on Hound’s first screen and it opens right here once you’re in.</p>' +
        '<p><a class="btn btn-secondary btn-block" href="/get">Get Hound</a></p>' +
      '</div>'
    );
    if (window.HoundOpen && window.HoundOpen.copyInviteOnStoreTap) window.HoundOpen.copyInviteOnStoreTap(card, 'g/' + id);
  }
})();
