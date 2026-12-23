// Shared offline rule for the API, admin preview, phone, forms and watch.
// Month sizes derived with lunar-javascript 1.7.9 (MIT, 6tail). See scripts/generate-recurrence.mjs.
// Bits 17..22 = offset from Jan 1 to lunar New Year, 13..16 = leap month,
// 0..12 = chronological month sizes (1 means 30 days, including any leap month).
const FIRST_YEAR: number = 1899;
const LUNAR_YEARS: number[] = [
  0x500ad5, 0x3d16d2, 0x620752, 0x4c0ea5, 0x38b64a, 0x5c064b, 0x440a9b, 0x309556, 0x56056a, 0x400b59,
  0x2a5752, 0x500752, 0x3adb25, 0x600b25, 0x480a4b, 0x32b4ab, 0x5802ad, 0x42056b, 0x2c4b69, 0x520da9,
  0x3efd92, 0x640e92, 0x4c0d25, 0x36ba4d, 0x5c0a56, 0x4602b6, 0x2e95b5, 0x5606d4, 0x400ea9, 0x2c5e92,
  0x500e92, 0x3acd26, 0x5e052b, 0x480a57, 0x32b2b6, 0x580b5a, 0x4406d4, 0x2e6ec9, 0x520749, 0x3cf693,
  0x620a93, 0x4c052b, 0x34ca5b, 0x5a0aad, 0x46056a, 0x309b55, 0x560ba4, 0x400b49, 0x2a5a93, 0x500a95,
  0x38f52d, 0x5e0536, 0x480aad, 0x34b5aa, 0x5805b2, 0x420da5, 0x2e7d4a, 0x540d4a, 0x3d0a95, 0x600a97,
  0x4c0556, 0x36cab5, 0x5a0ad5, 0x4606d2, 0x308ea5, 0x560ea5, 0x40064a, 0x286c97, 0x4e0a9b, 0x3af55a,
  0x5e056a, 0x480b69, 0x34b752, 0x5a0b52, 0x420b25, 0x2c964b, 0x520a4b, 0x3d14ab, 0x6002ad, 0x4a056d,
  0x36cb69, 0x5c0da9, 0x460d92, 0x309d25, 0x560d25, 0x415a4d, 0x640a56, 0x4e02b6, 0x38c5b5, 0x5e06d5,
  0x480ea9, 0x34be92, 0x5a0e92, 0x440d26, 0x2c6a56, 0x500a57, 0x3d14d6, 0x62035a, 0x4a06d5, 0x36b6c9,
  0x5c0749, 0x460693, 0x2e952b, 0x54052b, 0x3e0a5b, 0x2a555a, 0x4e056a, 0x38fb55, 0x600ba4, 0x4a0b49,
  0x32ba93, 0x580a95, 0x42052d, 0x2c8aad, 0x500ab5, 0x3d35aa, 0x6205d2, 0x4c0da5, 0x36dd4a, 0x5c0d4a,
  0x460c95, 0x30952e, 0x540556, 0x3e0ab5, 0x2a55b2, 0x5006d2, 0x38cea5, 0x5e0725, 0x48064b, 0x32ac97,
  0x560cab, 0x42055a, 0x2c6ad6, 0x520b69, 0x3d7752, 0x620b52, 0x4c0b25, 0x36da4b, 0x5a0a4b, 0x4404ab,
  0x2ea55b, 0x5405ad, 0x3e0b6a, 0x2a5b52, 0x500d92, 0x3afd25, 0x5e0d25, 0x480a55, 0x32b4ad, 0x5804b6,
  0x4005b5, 0x2c6daa, 0x520ec9, 0x3f1e92, 0x620e92, 0x4c0d26, 0x36ca56, 0x5a0a57, 0x4404d6, 0x2e86d5,
  0x540755, 0x400749, 0x286e93, 0x4e0693, 0x38f52b, 0x5e052b, 0x460a5b, 0x32b55a, 0x58056a, 0x420b65,
  0x2c974a, 0x520b4a, 0x3d1a95, 0x620a95, 0x4a052d, 0x34caad, 0x5a0ab5, 0x4605aa, 0x2e8ba5, 0x540da5,
  0x400d4a, 0x2a7c95, 0x4e0c96, 0x38f94e, 0x5e0556, 0x480ab5, 0x32b5b2, 0x5806d2, 0x420ea5, 0x2e8e4a,
  0x50068b, 0x3b0c97, 0x6004ab, 0x4a055b, 0x34cad6, 0x5a0b6a, 0x460752, 0x309725, 0x540b45, 0x3e0a8b,
  0x28549b, 0x4e04ab, 0x38e95b, 0x5e05ad, 0x4a0baa, 0x36bb52, 0x5a0d92, 0x440d25, 0x2e9a4b, 0x540a55,
  0x3d34ad, 0x6204b6, 0x4c06b5, 0x38cdaa, 0x5c0ec9, 0x480e92, 0x329d26, 0x580d2a, 0x400a56, 0x2a74b6,
  0x500556, 0x3aead5, 0x5e0b55, 0x4a074a, 0x34ae93, 0x5a0695, 0x42052b, 0x2c8a57, 0x520a9b, 0x3f755a,
  0x62056a, 0x4c0b65, 0x38d74a, 0x5e0b4a, 0x460b15, 0x30b52b, 0x56054d, 0x400aad, 0x2a556a, 0x5005aa,
  0x3aeba5, 0x600da5, 0x4a0d4a, 0x34bd15, 0x5a0d16, 0x44094e, 0x2c8aad, 0x520ad6, 0x3f75b4, 0x6406d2,
  0x4c0ea5, 0x38ce8a, 0x5c068b, 0x460d17, 0x30a956, 0x54095b, 0x400ada, 0x2c76d4, 0x500754, 0x3af745,
  0x600b45, 0x4a0a8b, 0x32d52b, 0x5804ad, 0x42096b, 0x2e8b5a, 0x520daa, 0x3f5b54, 0x640da2, 0x4e0d45,
  0x36da95, 0x5c0a95, 0x46052d, 0x30aaad, 0x540ab5, 0x400daa, 0x2c7da4, 0x520ea2, 0x3afd46, 0x600d4a,
  0x4a0a96, 0x34d536, 0x58055a, 0x420ad5, 0x2e96ca, 0x540752, 0x3c0ea5, 0x284d4a, 0x4c054b, 0x36ca97,
  0x5a0aab, 0x46055a, 0x30aad5, 0x560b65, 0x400752, 0x2a7aa5, 0x500b25, 0x3afa4b, 0x5e094d, 0x480aad,
  0x34d56a, 0x5a05b4, 0x440ba9,
];
const DAY: number = 86400000;

export type AnnualRepeat = 'solar' | 'lunar';

export function validRepeat(date: string, type: string, repeat?: string): boolean {
  if (repeat === undefined) { return true; }
  return type === 'countdown' && (repeat === 'solar' || repeat === 'lunar') &&
    date >= '1900-01-01' && date <= '2100-12-31';
}

function yearStart(year: number): number {
  return Date.UTC(year, 0, 1) / DAY + (LUNAR_YEARS[year - FIRST_YEAR] >> 17);
}

function monthDays(bits: number, index: number): number {
  return 29 + ((bits >> index) & 1);
}

interface LunarDay {
  month: number;
  day: number;
  leap: boolean;
}

function lunarDay(date: string): LunarDay {
  let year = Number(date.slice(0, 4));
  const day = Date.parse(date + 'T00:00:00Z') / DAY;
  if (day < yearStart(year)) { year--; }
  let offset = day - yearStart(year);
  const bits = LUNAR_YEARS[year - FIRST_YEAR];
  const leap = (bits >> 13) & 15;
  let index = 0;
  while (index < 12 && offset >= monthDays(bits, index)) {
    offset -= monthDays(bits, index);
    index++;
  }
  return { month: leap && index >= leap ? index : index + 1, day: offset + 1, leap: leap === index && leap > 0 };
}

function lunarOccurrence(year: number, rule: LunarDay): number {
  const bits = LUNAR_YEARS[year - FIRST_YEAR];
  const leap = (bits >> 13) & 15;
  let index = rule.month - 1;
  if (leap > 0 && (leap < rule.month || (leap === rule.month && rule.leap))) { index++; }
  let day = yearStart(year);
  for (let i = 0; i < index; i++) { day += monthDays(bits, i); }
  return day + Math.min(rule.day, monthDays(bits, index)) - 1;
}

function solarOccurrence(year: number, date: string): number {
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8));
  return Math.min(Date.UTC(year, month - 1, day), Date.UTC(year, month, 0)) / DAY;
}

// Match the first occurrence on or after today. Always use the original anchor,
// so a short month never permanently shifts a later year's anniversary.
export function annualTarget(date: string, repeat: AnnualRepeat | undefined, now: number): string {
  if (!repeat) { return date; }
  if (!Number.isFinite(now) || !validRepeat(date, 'countdown', repeat)) { return ''; }
  const today = Math.floor((now + 28800000) / DAY);
  let year = new Date(today * DAY).getUTCFullYear();
  let target: number;
  if (repeat === 'lunar') {
    if (year < FIRST_YEAR + 1 || year > FIRST_YEAR + LUNAR_YEARS.length - 2) { return ''; }
    if (today < yearStart(year)) { year--; }
    const rule = lunarDay(date);
    target = lunarOccurrence(year, rule);
    if (target < today) { target = lunarOccurrence(year + 1, rule); }
  } else {
    target = solarOccurrence(year, date);
    if (target < today) { target = solarOccurrence(year + 1, date); }
  }
  return new Date(target * DAY).toISOString().slice(0, 10);
}

export function annualLabel(date: string, repeat: AnnualRepeat): string {
  if (!validRepeat(date, 'countdown', repeat)) { return ''; }
  if (repeat === 'solar') { return '每年公历' + Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日'; }
  const lunar = lunarDay(date);
  const month = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'][lunar.month - 1];
  const day = lunar.day === 10 ? '初十' : lunar.day === 20 ? '二十' : lunar.day === 30 ? '三十' :
    ['初', '十', '廿'][Math.floor(lunar.day / 10)] + '一二三四五六七八九'.charAt(lunar.day % 10 - 1);
  return '每年农历' + (lunar.leap ? '闰' : '') + month + '月' + day;
}
