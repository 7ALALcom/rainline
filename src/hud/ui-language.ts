const AR: Readonly<Record<string, string>> = {
  'Settings':'الإعدادات','Game':'اللعبة','Controls':'التحكم','Back':'رجوع','Units':'وحدات السرعة',
  'Camera':'الكاميرا','Rain':'المطر','Volume':'الصوت','Graphics':'الجودة','Frame rate':'عدد الإطارات',
  'Orientation':'اتجاه الشاشة','Language':'اللغة','Landscape':'أفقي','Portrait':'عمودي','Device':'حسب الجهاز',
  'English':'الإنجليزية','Off':'إيقاف','On':'تشغيل','Race':'سباق','Time trial':'اختبار الوقت',
  'Loading':'جارٍ التحميل','Built by 7ALALcom':'صنع بواسطة 7ALALcom','Chase':'مطاردة','Far':'بعيد',
  'Hood':'غطاء المحرك','Cockpit':'قمرة القيادة','Mute':'كتم الصوت','Unmute':'تشغيل الصوت',
};
const EN: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(AR).map(([en, ar]) => [ar, en]));
export type UiLanguage = 'ar' | 'en';
export function applyUiLanguage(root: HTMLElement, language: UiLanguage): void {
  const dictionary = language === 'ar' ? AR : EN;
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  root.dir = language === 'ar' ? 'rtl' : 'ltr';
  root.dataset['language'] = language;
  const translate = (element: Element): void => {
    if (element.children.length !== 0) return;
    const current = element.textContent?.trim() ?? '';
    const next = dictionary[current];
    if (next && element.textContent !== null) element.textContent = next;
    const aria = element.getAttribute('aria-label');
    if (aria && dictionary[aria]) element.setAttribute('aria-label', dictionary[aria] ?? aria);
  };
  const scan = (): void => {
    translate(root);
    for (const element of root.querySelectorAll('*')) translate(element);
  };
  scan();
  if (typeof MutationObserver !== 'undefined' && !root.dataset['localeObserver']) {
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.target instanceof Element) translate(record.target);
        else if (record.target.parentElement) translate(record.target.parentElement);
        for (const node of record.addedNodes) if (node instanceof Element) {
          translate(node);
          for (const child of node.querySelectorAll('*')) translate(child);
        }
      }
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    root.dataset['localeObserver'] = 'on';
  }
}
