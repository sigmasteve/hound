-- 0484: an invite that survives the install (the counts for Admin).
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($$select public.note_paste_invite('friend', 'paste', 'used', true)$$, 'A used invite is noted');
select lives_ok($$select public.note_paste_invite('club', 'link', 'failed', false)$$, 'A failed one too');
select lives_ok($$select public.note_paste_invite('nonsense', 'paste', 'used', false)$$, 'Anything else is ignored');
select throws_ok($$select public.admin_paste_invite_overview()$$, 'Admins only.', 'Only admins see the numbers');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_paste_invite_overview() ->> 'used', '1', 'Admin sees the invites used');
select is(public.admin_paste_invite_overview() ->> 'lane', '1', 'and the fast lane');
reset role;

select * from finish();
