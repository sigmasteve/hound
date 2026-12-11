import { Alert, Platform, type AlertButton } from 'react-native';

// Hound on the web: React Native's Alert does nothing in a browser, so every
// "Are you sure?" with buttons was silently dropped there (Steve, Dec 2026:
// Admin's "Add 34 to this challenge" didn't work from the web). On the web
// it's the browser's own dialogs instead:
// - no buttons or one: a notice (window.alert), then that button's action;
// - one choice and Cancel: OK / Cancel (window.confirm);
// - several choices: the browser asks which, by number (window.prompt).
// Phones are untouched.

function run(b: AlertButton | undefined) {
  if (b?.onPress) setTimeout(() => b.onPress?.(), 0);
}

function webAlert(title: string, message?: string, buttons?: AlertButton[]) {
  const text = message ? `${title}\n\n${message}` : title;
  const list = buttons ?? [];
  const cancel = list.find((b) => b.style === 'cancel');
  const choices = list.filter((b) => b !== cancel);
  if (choices.length <= 1 && !cancel) {
    window.alert(text);
    run(choices[0]);
    return;
  }
  if (choices.length === 1) {
    run(window.confirm(`${text}\n\nOK: ${choices[0].text ?? 'OK'}`) ? choices[0] : cancel);
    return;
  }
  if (choices.length === 0) {
    window.alert(text);
    run(cancel);
    return;
  }
  const menu = choices.map((b, i) => `${i + 1}. ${b.text ?? 'OK'}`).join('\n');
  const answer = window.prompt(`${text}\n\n${menu}\n\nType a number${cancel ? ', or Cancel' : ''}:`, '1');
  const n = answer == null ? NaN : parseInt(answer, 10);
  run(n >= 1 && n <= choices.length ? choices[n - 1] : cancel);
}

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  (Alert as unknown as { alert: typeof webAlert }).alert = webAlert;
}
