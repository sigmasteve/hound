// The Home banner's message (Admin → Home banner) is one free-text field.
// An admin can wrap it in a block to show a different message by the
// reader's installed version and, since Dec 2026, their phone (Steve:
// "offer the users on which platform approves first ... their app store
// link to directly upgrade"):
//
//   {if platform=ios version!=1.3.0}Hound 1.3.0 is in the App Store: https://...{/if}
//   {if version=X}...{elseif platform=android}...{else}...{/if}
//
// A condition is one or more checks separated by spaces (all must hold):
// version=X / version!=X (exact match against the installed version, the
// value {version} reads), platform=ios / platform=android (iphone and
// ipad mean ios), or platform!=... The first branch that holds wins, then
// {else}; with neither, the banner doesn't show for that reader. A message
// with no {if} block is passed through untouched, and {version} anywhere
// becomes the installed version.

export interface BannerReader {
  version: string;
  platform: 'ios' | 'android' | string;
}

interface Branch {
  cond: string | null; // null = the {else} branch
  text: string;
}

const BLOCK = /\{if\s+([^}]+)\}([\s\S]*)\{\/if\}/i;
const SPLIT = /(\{elseif\s+[^}]+\}|\{else\})/i;
const ELSEIF = /\{elseif\s+([^}]+)\}/i;

function parse(raw: string): Branch[] | null {
  const m = raw.match(BLOCK);
  if (!m) return null;
  const parts = m[2].split(SPLIT);
  const out: Branch[] = [{ cond: m[1].trim(), text: parts[0] }];
  for (let i = 1; i < parts.length; i += 2) {
    const c = parts[i].match(ELSEIF)?.[1];
    out.push({ cond: c ? c.trim() : null, text: parts[i + 1] ?? '' });
  }
  return out;
}

function platformOf(v: string): string {
  const p = v.trim().toLowerCase();
  return p === 'iphone' || p === 'ipad' || p === 'ios' ? 'ios' : p;
}

// Every check in the condition must hold; one it doesn't understand fails,
// so a typo shows nothing rather than the wrong message to everyone.
export function bannerConditionHolds(cond: string, reader: BannerReader): boolean {
  const checks = cond.replace(/\s*(!=|=)\s*/g, '$1').split(/[\s,]+/).filter(Boolean);
  if (checks.length === 0) return false;
  return checks.every((check) => {
    const m = check.match(/^(version|platform)\s*(!=|=)\s*(.+)$/i);
    if (!m) return false;
    const key = m[1].toLowerCase();
    const want = key === 'platform' ? platformOf(m[3]) : m[3].trim();
    const have = key === 'platform' ? platformOf(reader.platform) : reader.version;
    return m[2] === '=' ? have === want : have !== want;
  });
}

export function resolveBannerMessage(raw: string, reader: BannerReader): string {
  const fill = (s: string) => s.replace(/\{version\}/g, reader.version);
  const branches = parse(raw);
  if (!branches) return fill(raw);
  const won = branches.find((b) => b.cond !== null && bannerConditionHolds(b.cond, reader)) ?? branches.find((b) => b.cond === null);
  return fill((won?.text ?? '').trim());
}
