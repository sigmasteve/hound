// Settings is one list of rows, each opening its own page (Steve, Jan 2
// 2027: "All three as drawn", the page cleanup's Settings mock,
// /mnt/project-files/page-cleanup/settings-before-after.png). A new setting
// joins the page it belongs to, so the list stays this short. Anything that
// opens Settings at a particular place passes one of these as the Settings
// route's `page` (e.g. Customize Today's "What you use Hound for").
export type SettingsPage = 'account' | 'notifications' | 'uses' | 'today' | 'together' | 'display' | 'watch' | 'org';

export const PAGE_TITLE: Record<SettingsPage, string> = {
  account: 'Account & profile',
  notifications: 'Notifications',
  uses: 'What you use Hound for',
  today: 'Today & celebrations',
  together: 'Together & privacy',
  display: 'Text size & distance',
  watch: 'Apple Watch',
  org: 'Organization',
};
