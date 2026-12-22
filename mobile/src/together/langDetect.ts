// Which language a chat message is in, guessed on the phone (0460, Translate
// in chats). Pure, so it ships by update and costs nothing: the script a
// message is written in names most languages, and the common words names the
// rest that use Latin letters. It answers null when it can't be sure (a word
// or two, emoji, names, numbers), and then no Translate shows: a wrong
// Translate is worse than none. The server says the real source language
// once a message is translated.

type Script = { code: string; re: RegExp };

// Scripts that name their language (or the main one written in it).
const SCRIPTS: Script[] = [
  { code: 'ja', re: /[\u3040-\u30ff]/g },
  { code: 'ko', re: /[\uac00-\ud7af\u1100-\u11ff]/g },
  { code: 'zh', re: /[\u4e00-\u9fff]/g },
  { code: 'ru', re: /[\u0400-\u04ff]/g },
  { code: 'el', re: /[\u0370-\u03ff]/g },
  { code: 'he', re: /[\u0590-\u05ff]/g },
  { code: 'ar', re: /[\u0600-\u06ff\u0750-\u077f]/g },
  { code: 'hi', re: /[\u0900-\u097f]/g },
  { code: 'bn', re: /[\u0980-\u09ff]/g },
  { code: 'pa', re: /[\u0a00-\u0a7f]/g },
  { code: 'gu', re: /[\u0a80-\u0aff]/g },
  { code: 'ta', re: /[\u0b80-\u0bff]/g },
  { code: 'te', re: /[\u0c00-\u0c7f]/g },
  { code: 'kn', re: /[\u0c80-\u0cff]/g },
  { code: 'ml', re: /[\u0d00-\u0d7f]/g },
  { code: 'th', re: /[\u0e00-\u0e7f]/g },
  { code: 'ka', re: /[\u10a0-\u10ff]/g },
  { code: 'hy', re: /[\u0530-\u058f]/g },
];

// The most common short words of each language written in Latin letters.
// A word shared by two languages counts for both.
const WORDS: Record<string, string> = {
  en: 'the and you to is it that of for in on my me this are was have with what how just not but your so can be do we all get will going see good thanks today tomorrow i im i\'m it\'s don\'t up out if at like did got great job nice love yes no run walk walked ran tonight morning night week day time who where when there they he she her his our us from about one more well really much now then come back hope enjoying need want know think make go went sure',
  de: 'ich und du der die das ist nicht mit es ein eine zu auf ja nein wie was wir sie mein meinem meine dich dir mir hast habe bin bist auch noch schon heute morgen gut danke sehr aber oder wer kommt mal für über gerne liebe viel glück hallo guten super toll schön laufen gelaufen spaziergang hund woche abend nacht tag jetzt dann hier dort wo wann warum weil kann können will möchte gehen geht komme mache machen alles nichts immer',
  es: 'el la los las de que y en un una es no por con para mi tu te me lo se yo estoy está esta muy pero como qué hoy mañana gracias bien hola vamos quién sí también tengo alguien corre correr caminar perro semana noche día ahora luego aquí allí dónde cuándo porque puedo quiero voy vas va todo nada siempre buen buena buenos buenas genial sábado domingo hacer tiene hay',
  fr: 'le la les de et je tu il elle est pas un une des que qui pour avec dans sur mon ma mes ce cette ça oui non bien très merci aujourd\'hui demain vous nous suis c\'est j\'ai bonjour salut ça va bonne bon super chien semaine soir nuit jour maintenant ici où quand pourquoi parce peux veux vais tout rien toujours courir marcher fait faire avoir',
  it: 'il la le di e che non un una è per con sono sei mi ti io tu ciao grazie bene oggi domani molto anche come cosa chi della del questo buongiorno ciao cane settimana sera notte giorno adesso qui dove quando perché posso voglio vado tutto niente sempre correre camminare fatto fare bravo brava',
  pt: 'o a os as de e que não um uma é para com eu você meu minha muito bem obrigado obrigada hoje amanhã também está estou como sim isso oi olá tudo cachorro semana noite dia agora aqui onde quando porque posso quero vou vai nada sempre correr caminhar fazer legal boa bom',
  nl: 'de het een en ik je jij is niet met van dat op voor zijn wat hoe ook maar nog heel dank bedankt vandaag morgen mijn wij we',
  sv: 'och jag du det är inte en ett att på med för som har vad hur också men tack bra idag imorgon min mitt vi',
  da: 'og jeg du det er ikke en et at på med for som har hvad hvordan også men tak godt i dag i morgen min mit vi',
  no: 'og jeg du det er ikke en et at på med for som har hva hvordan også men takk bra i dag i morgen min mitt vi',
  pl: 'i w nie na się jest to że z do jak co ja ty mi mnie dzisiaj jutro dzięki dobrze bardzo tak też ale',
  tr: 've bir bu da de ne ben sen çok iyi teşekkürler bugün yarın evet hayır için gibi ama var yok',
  id: 'dan yang di ini itu aku saya kamu tidak ada dengan untuk apa bagaimana juga tapi terima kasih hari besok sudah mau',
  ro: 'și în nu pe la cu de eu tu este sunt foarte bine mulțumesc azi mâine da ce cum',
  cs: 'a v ne na se je to že s do jak co já ty mi dnes zítra díky dobře moc taky ale',
  hu: 'és a az nem van egy hogy de én te is jó köszönöm ma holnap igen mi',
  // Vietnamese, with its accents and without (many type it without).
  vi: 'em anh chị chi tôi toi bạn mình minh không khong có co là và của cua này nay được duoc rồi roi nhé nhe gì gi đi làm lam thích thich viết viet tiếng tieng việt dấu dau chào chao cảm cam ơn rất rat với voi hôm hom nay mai đâu sao vậy vay thế nào nao cũng cung đã sẽ đang dang chưa chua ạ nhiều nhieu chạy chay bộ ngày ngay tuần tuan vui khỏe khoe',
  fi: 'ja on ei se minä sinä että kiitos hyvä tänään huomenna mutta myös kyllä mitä',
};

// Letters that only one or two languages use.
const MARKS: [RegExp, string[]][] = [
  [/ß/g, ['de']],
  [/[äöü]/g, ['de', 'sv', 'fi', 'hu', 'tr']],
  [/[ñ¿¡]/g, ['es']],
  [/[ãõ]/g, ['pt']],
  [/[çàèùâêîôû]/g, ['fr', 'pt', 'it']],
  [/[åæø]/g, ['da', 'no', 'sv']],
  [/[łąęśżźń]/g, ['pl']],
  [/[ğşı]/g, ['tr']],
  [/[őű]/g, ['hu']],
  [/[řěů]/g, ['cs']],
  [/[ășț]/g, ['ro']],
  [/[ơưđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/g, ['vi']],
];

let wordSets: Record<string, Set<string>> | null = null;
function sets() {
  if (!wordSets) {
    wordSets = {};
    for (const [code, list] of Object.entries(WORDS)) wordSets[code] = new Set(list.split(' '));
  }
  return wordSets;
}

export function detectLang(text: string | null | undefined): string | null {
  if (!text) return null;
  const clean = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[@#][\w.]+/g, ' ')
    .replace(/\d+/g, ' ');
  const letters = clean.replace(/[^\p{L}]/gu, '');
  if (letters.length < 2) return null;

  // A non-Latin script that most of the letters are in.
  for (const s of SCRIPTS) {
    const n = (clean.match(s.re) ?? []).length;
    if (n >= 2 && n >= letters.length * 0.5) {
      if (s.code === 'ru' && /[іїєґ]/i.test(clean)) return 'uk';
      if (s.code === 'ar' && /[پچژگ]/.test(clean)) return 'fa';
      if (s.code === 'ar' && /ے/.test(clean)) return 'ur';
      return s.code;
    }
  }
  // Japanese written in kanji alone reads as Chinese; that's the best guess.

  const words = clean
    .toLowerCase()
    .split(/[^\p{L}']+/u)
    .filter(Boolean);
  if (words.length < 2) return null;
  const score: Record<string, number> = {};
  const ws = sets();
  for (const w of words) {
    for (const code in ws) if (ws[code].has(w)) score[code] = (score[code] ?? 0) + 1;
  }
  const lower = clean.toLowerCase();
  for (const [re, codes] of MARKS) {
    const n = (lower.match(re) ?? []).length;
    // Vietnamese's own letters are certain enough to count each.
    const cap = codes[0] === 'vi' ? 4 : 2;
    if (n) for (const c of codes) score[c] = (score[c] ?? 0) + Math.min(n, cap) * 0.75;
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) return null;
  const [best, top] = ranked[0];
  const second = ranked[1]?.[1] ?? 0;
  // Sure enough: two hits, and clearly ahead of the next language.
  if (top < 2 || top - second < 1) return null;
  return best;
}

// The language a code is written in, for the reader: English names for an
// English reader, otherwise the language's own name ("Deutsch"), which a
// reader of any language can place.
const NAMES: Record<string, [string, string]> = {
  en: ['English', 'English'],
  de: ['German', 'Deutsch'],
  es: ['Spanish', 'Español'],
  fr: ['French', 'Français'],
  it: ['Italian', 'Italiano'],
  pt: ['Portuguese', 'Português'],
  nl: ['Dutch', 'Nederlands'],
  sv: ['Swedish', 'Svenska'],
  da: ['Danish', 'Dansk'],
  no: ['Norwegian', 'Norsk'],
  nb: ['Norwegian', 'Norsk'],
  pl: ['Polish', 'Polski'],
  tr: ['Turkish', 'Türkçe'],
  id: ['Indonesian', 'Bahasa Indonesia'],
  ro: ['Romanian', 'Română'],
  cs: ['Czech', 'Čeština'],
  hu: ['Hungarian', 'Magyar'],
  fi: ['Finnish', 'Suomi'],
  vi: ['Vietnamese', 'Tiếng Việt'],
  ja: ['Japanese', '日本語'],
  ko: ['Korean', '한국어'],
  zh: ['Chinese', '中文'],
  ru: ['Russian', 'Русский'],
  uk: ['Ukrainian', 'Українська'],
  el: ['Greek', 'Ελληνικά'],
  he: ['Hebrew', 'עברית'],
  ar: ['Arabic', 'العربية'],
  fa: ['Persian', 'فارسی'],
  ur: ['Urdu', 'اردو'],
  hi: ['Hindi', 'हिन्दी'],
  bn: ['Bengali', 'বাংলা'],
  pa: ['Punjabi', 'ਪੰਜਾਬੀ'],
  gu: ['Gujarati', 'ગુજરાતી'],
  ta: ['Tamil', 'தமிழ்'],
  te: ['Telugu', 'తెలుగు'],
  kn: ['Kannada', 'ಕನ್ನಡ'],
  ml: ['Malayalam', 'മലയാളം'],
  th: ['Thai', 'ไทย'],
  ka: ['Georgian', 'ქართული'],
  hy: ['Armenian', 'Հայերեն'],
  sw: ['Swahili', 'Kiswahili'],
  tl: ['Filipino', 'Filipino'],
};

export function langName(code: string | null | undefined, reader: string): string {
  if (!code) return '';
  const n = NAMES[code];
  if (!n) return code.toUpperCase();
  return reader === 'en' ? n[0] : n[1];
}

// A language's own name ("Deutsch").
export function nativeName(code: string): string {
  return NAMES[code]?.[1] ?? code.toUpperCase();
}

// The languages offered in "Translate into" (the phone's first).
export const PICKABLE = ['en', 'es', 'de', 'fr', 'it', 'pt', 'nl', 'hi', 'zh', 'ja', 'ko', 'ar', 'ru', 'tr', 'pl', 'vi', 'id', 'sv'];

// The few words of the feature, in the reader's language (English for the
// rest; the rest of Hound is English for now).
type Words = { translate: string; original: string; translated: string; working: string };
const UI: Record<string, Words> = {
  en: { translate: 'Translate', original: 'See original', translated: 'Translated from', working: 'Translating…' },
  de: { translate: 'Übersetzen', original: 'Original', translated: 'Übersetzt aus', working: 'Wird übersetzt…' },
  es: { translate: 'Traducir', original: 'Ver original', translated: 'Traducido del', working: 'Traduciendo…' },
  fr: { translate: 'Traduire', original: 'Voir l’original', translated: 'Traduit de', working: 'Traduction…' },
  it: { translate: 'Traduci', original: 'Originale', translated: 'Tradotto da', working: 'Traduzione…' },
  pt: { translate: 'Traduzir', original: 'Ver original', translated: 'Traduzido do', working: 'Traduzindo…' },
  nl: { translate: 'Vertalen', original: 'Origineel', translated: 'Vertaald uit', working: 'Vertalen…' },
  sv: { translate: 'Översätt', original: 'Original', translated: 'Översatt från', working: 'Översätter…' },
  pl: { translate: 'Przetłumacz', original: 'Oryginał', translated: 'Przetłumaczono z', working: 'Tłumaczenie…' },
  tr: { translate: 'Çevir', original: 'Orijinal', translated: 'Çevrildi:', working: 'Çevriliyor…' },
  hi: { translate: 'अनुवाद करें', original: 'मूल देखें', translated: 'अनुवादित:', working: 'अनुवाद हो रहा है…' },
  ja: { translate: '翻訳', original: '原文', translated: '翻訳元:', working: '翻訳中…' },
  zh: { translate: '翻译', original: '查看原文', translated: '翻译自', working: '翻译中…' },
  ko: { translate: '번역', original: '원문 보기', translated: '번역됨:', working: '번역 중…' },
  ru: { translate: 'Перевести', original: 'Оригинал', translated: 'Перевод с:', working: 'Перевод…' },
  ar: { translate: 'ترجمة', original: 'النص الأصلي', translated: 'مترجم من', working: 'جارٍ الترجمة…' },
  vi: { translate: 'Dịch', original: 'Xem bản gốc', translated: 'Dịch từ', working: 'Đang dịch…' },
  id: { translate: 'Terjemahkan', original: 'Lihat asli', translated: 'Diterjemahkan dari', working: 'Menerjemahkan…' },
};
export function uiWords(reader: string): Words {
  return UI[reader] ?? UI.en;
}
