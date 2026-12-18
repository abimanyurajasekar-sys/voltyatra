const LANG_TO_LOCALE = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

export function speakText(text, lang = 'en') {
  if (!text) return { supported: false, spoken: false, locale: LANG_TO_LOCALE[lang] || 'en-IN' };
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { supported: false, spoken: false, locale: LANG_TO_LOCALE[lang] || 'en-IN' };
  }

  const locale = LANG_TO_LOCALE[lang] || 'en-IN';
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale;
    utterance.rate = 0.96;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const exact = voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase());
    const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(lang));
    const fallback = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (exact) utterance.voice = exact;
    else if (prefix) utterance.voice = prefix;
    else if (fallback) utterance.voice = fallback;

    window.speechSynthesis.speak(utterance);
    return { supported: true, spoken: true, locale, exactVoice: Boolean(exact || prefix) };
  } catch {
    return { supported: false, spoken: false, locale };
  }
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
