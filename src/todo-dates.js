// Understands dates, times and repeats in the words of a task, such as "Pay rent tomorrow at 5pm every month".
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BrightdeskTodoDates = api;
})(typeof window === 'undefined' ? globalThis : window, () => {
  'use strict';

  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const NUMBERS = {
    a: 1,
    an: 1,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10
  };
  const DAY = `(${DAYS.join('|')}|sun|mon|tues?|wed|thur?s?|fri|sat)`;
  // The short "may", "mar" and "sun" are words too, so months only count beside a number.
  const MONTH = `(${MONTHS.join('|')}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)`;
  const COUNT = `(\\d{1,3}|${Object.keys(NUMBERS).join('|')})`;
  const TIME = '(?:(\\d{1,2})(?:[:.](\\d{2}))?\\s?(am|pm)|([01]?\\d|2[0-3]):([0-5]\\d)|(noon|midday|midnight))';

  const at = (year, month, day) => new Date(Date.UTC(year, month, day));
  const text = date => date.toISOString().slice(0, 10);
  const read = day => new Date(`${day}T00:00:00.000Z`);
  const later = (day, count) => {
    const date = read(day);
    date.setUTCDate(date.getUTCDate() + count);
    return text(date);
  };
  const months = (day, count) => {
    const date = read(day);
    const last = at(date.getUTCFullYear(), date.getUTCMonth() + count + 1, 0).getUTCDate();
    return text(at(date.getUTCFullYear(), date.getUTCMonth() + count, Math.min(date.getUTCDate(), last)));
  };
  const dayNumber = word => DAYS.findIndex(day => day.startsWith(word.slice(0, 3)));
  const monthNumber = word => MONTHS.findIndex(month => month.startsWith(word.slice(0, 3)));
  const countOf = word => NUMBERS[word] || Number(word);
  // The next such day after today.
  const nextDay = (today, day) => later(today, ((day - read(today).getUTCDay() + 6) % 7) + 1);

  // A day and month without a year is the next one to come.
  function dated(today, day, month, year) {
    const thisYear = read(today).getUTCFullYear();
    const full = year === undefined ? thisYear : Number(year) < 100 ? 2000 + Number(year) : Number(year);
    const make = value => {
      const date = at(value, month, day);
      return date.getUTCMonth() === month && date.getUTCDate() === day ? text(date) : null;
    };
    const found = make(full);
    if (year === undefined && found && found < today) return make(full + 1);
    return found;
  }

  const REPEATS = [
    ['every ?day|daily|every morning|every evening|every night', () => ({ repeat: 'daily' })],
    ['every weekday|on weekdays|weekdays', () => ({ repeat: 'weekdays' })],
    [
      `every ${DAY}`,
      ([, day], today) => ({
        repeat: 'weekly',
        day: read(today).getUTCDay() === dayNumber(day) ? today : nextDay(today, dayNumber(day))
      })
    ],
    ['every week|weekly', () => ({ repeat: 'weekly' })],
    ['every month|monthly', () => ({ repeat: 'monthly' })],
    ['every year|yearly|annually', () => ({ repeat: 'yearly' })]
  ];
  // Each answers with a day, or null when there is no such day.
  const dates = isMonthFirst => [
    ['(?:due |by |on )?(\\d{4})-(\\d{2})-(\\d{2})', ([, year, month, day], today) => dated(today, Number(day), Number(month) - 1, year)],
    [
      '(?:due |by |on )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?',
      ([, one, two, year], today) => (isMonthFirst ? dated(today, Number(two), Number(one) - 1, year) : dated(today, Number(one), Number(two) - 1, year))
    ],
    [
      `(?:due |by |on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH}(?:,? (\\d{4}))?`,
      ([, day, month, year], today) => dated(today, Number(day), monthNumber(month), year)
    ],
    [
      `(?:due |by |on )?${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`,
      ([, month, day, year], today) => dated(today, Number(day), monthNumber(month), year)
    ],
    ['(?:due |by )?the day after tomorrow|(?:due |by )?day after tomorrow', (_, today) => later(today, 2)],
    ['(?:due |by )?(?:tomorrow|tmrw)', (_, today) => later(today, 1)],
    ['(?:due |by )?(?:today|tonight)', (_, today) => today],
    [`in ${COUNT} days?`, ([, count], today) => later(today, countOf(count))],
    [`in ${COUNT} weeks?`, ([, count], today) => later(today, countOf(count) * 7)],
    [`in ${COUNT} months?`, ([, count], today) => months(today, countOf(count))],
    // "Next Friday" is the Friday of the week after this one, where weeks start on Monday.
    [`(?:due |by |on )?next ${DAY}`, ([, day], today) => later(later(today, 7 - ((read(today).getUTCDay() + 6) % 7)), (dayNumber(day) + 6) % 7)],
    ['(?:due |by )?next week', (_, today) => nextDay(today, 1)],
    ['(?:due |by )?next month', (_, today) => months(`${today.slice(0, 8)}01`, 1)],
    [`(?:due |by |on |this )${DAY}`, ([, day], today) => nextDay(today, dayNumber(day))],
    // A day on its own counts when it is written out.
    [`(${DAYS.join('|')})`, ([, day], today) => nextDay(today, dayNumber(day))]
  ];

  // Looks for whole words and takes them out of the rest.
  function take(rest, pattern) {
    const found = new RegExp(`(^|[\\s,])(?:${pattern})(?=$|[\\s,.;!?])`, 'i').exec(rest);
    if (!found) return null;
    const groups = found.slice(2).map(word => word?.toLowerCase());
    const start = found.index + found[1].length;
    return {
      groups: ['', ...groups],
      words: found[0].slice(found[1].length),
      rest: `${rest.slice(0, start)}\u0000${rest.slice(found.index + found[0].length)}`
    };
  }
  function timeOf([, hour, minute = '00', half, full, fullMinute, word]) {
    const two = value => String(value).padStart(2, '0');
    if (word) return word === 'midnight' ? '00:00' : '12:00';
    if (full !== undefined) return `${two(full)}:${fullMinute}`;
    const value = Number(hour);
    if (value < 1 || value > 12 || Number(minute) > 59) return null;
    return `${two((value % 12) + (half === 'pm' ? 12 : 0))}:${minute}`;
  }

  // `today` is a day such as 2026-12-20 and `time` is the time now, such as 14:05.
  function understand(title, { today, time = '00:00', isMonthFirst = false } = {}) {
    let rest = String(title);
    const found = { words: [] };
    const keep = hit => {
      rest = hit.rest;
      found.words.push(hit.words);
    };
    for (const [pattern, answer] of REPEATS) {
      const hit = take(rest, pattern);
      if (!hit) continue;
      const { repeat, day } = answer(hit.groups, today);
      keep(hit);
      found.repeat = repeat;
      if (day) found.dueDate = day;
      break;
    }
    if (!found.dueDate)
      for (const [pattern, answer] of dates(isMonthFirst)) {
        const hit = take(rest, pattern);
        const day = hit && answer(hit.groups, today);
        if (!day) continue;
        keep(hit);
        found.dueDate = day;
        break;
      }
    const clock = take(rest, `(?:at |by )?${TIME}`);
    const hour = clock && timeOf(clock.groups);
    if (hour) {
      keep(clock);
      // A time on its own is today, or tomorrow when it is already past.
      found.dueDate ||= hour > time ? today : later(today, 1);
      found.remindAt = `${found.dueDate}T${hour}`;
    } else if (/\btonight\b/i.test(found.words.join(' '))) found.remindAt = `${found.dueDate}T20:00`;
    if (found.repeat && !found.dueDate) found.dueDate = today;
    const left = rest
      .replace(/[\s,]*\u0000[\s,]*/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s,]+|[\s,]+$/g, '');
    // A task needs a name, so words that are only a date stay as they are.
    if (!found.words.length || !left) return { title: String(title).trim(), words: [] };
    return { ...found, title: left };
  }

  return Object.freeze({ understand });
});
