"use client";
import { useUiText } from "./UiText";

/** What a day holds. `tone`: "open" (something to join), "full" (nothing left to join), "mine" (the viewer is on it). */
export type CalendarDay = { summary: string; short?: string; tone?: "open" | "full" | "mine" };

/** "2026-11" + n months. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** The cells of a month, Monday first: null for the blanks before the 1st. */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
}

const at = (date: string) => new Date(`${date}T12:00:00Z`);

/**
 * A month on one screen, Monday first. A day with something on it is a big button; pressing it calls
 * `onSelectDay`, which usually opens a window with that day's details. Content-agnostic: the page says what
 * each day holds in `days` (a sentence for screen readers, a short label for wide screens, and a tone).
 * On phones each busy day shows a dot; on computers it shows the short label.
 * `allowEmpty`: empty days can be pressed too (for example to create something on that day).
 */
export function MonthCalendar({
  month, onMonthChange, today, days, onSelectDay, locale = "pt-PT", allowEmpty, minMonth, maxMonth, legend, label,
}: {
  month: string;
  onMonthChange: (month: string) => void;
  today: string;
  days: Record<string, CalendarDay>;
  onSelectDay: (date: string) => void;
  locale?: string;
  allowEmpty?: boolean;
  minMonth?: string;
  maxMonth?: string;
  legend?: { tone: NonNullable<CalendarDay["tone"]>; label: string }[];
  /** Names the calendar for screen readers, e.g. "Calendário dos turnos". */
  label: string;
}) {
  const text = useUiText();
  const monthName = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(at(`${month}-01`));
  const dayName = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const narrow = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  // 2 Nov 2026 is a Monday.
  const weekdays = Array.from({ length: 7 }, (_, i) => narrow.format(at(`2026-11-0${2 + i}`)).replace(".", "").slice(0, 3));
  const thisMonth = today.slice(0, 7);
  const canPrev = !minMonth || month > minMonth;
  const canNext = !maxMonth || month < maxMonth;

  return (
    <div className="gn-cal" role="group" aria-label={label}>
      <div className="gn-cal__head">
        <button type="button" className="gn-cal__nav" onClick={() => onMonthChange(addMonths(month, -1))} disabled={!canPrev} aria-label={text.previousMonth} title={text.previousMonth}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <div className="gn-cal__title-wrap">
          <p className="gn-cal__title" aria-live="polite">{monthName.charAt(0).toUpperCase() + monthName.slice(1)}</p>
          {month !== thisMonth ? <button type="button" className="gn-cal__today" onClick={() => onMonthChange(thisMonth)}>{text.thisMonth}</button> : null}
        </div>
        <button type="button" className="gn-cal__nav" onClick={() => onMonthChange(addMonths(month, 1))} disabled={!canNext} aria-label={text.nextMonth} title={text.nextMonth}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <div className="gn-cal__weekdays" aria-hidden="true">{weekdays.map((w, i) => <span key={i}>{w}</span>)}</div>
      <ol className="gn-cal__days">
        {monthCells(month).map((date, i) => {
          if (!date) return <li key={`b${i}`} aria-hidden="true" />;
          const day = days[date];
          const isToday = date === today;
          const num = <span className="gn-cal__num">{Number(date.slice(8))}</span>;
          const name = `${dayName.format(at(date))}${isToday ? `, ${text.today}` : ""}`;
          if (!day && !allowEmpty) {
            return <li key={date}><span className={isToday ? "gn-cal__day gn-cal__day--empty gn-cal__day--today" : "gn-cal__day gn-cal__day--empty"}><span aria-hidden="true">{num}</span><span className="gn-sr-only">{name}</span></span></li>;
          }
          const cls = ["gn-cal__day", day ? `gn-cal__day--${day.tone ?? "open"}` : "gn-cal__day--free", isToday && "gn-cal__day--today"].filter(Boolean).join(" ");
          return (
            <li key={date}>
              <button type="button" className={cls} onClick={() => onSelectDay(date)} aria-label={day ? `${name}: ${day.summary}` : name} aria-current={isToday ? "date" : undefined} aria-haspopup="dialog">
                {num}
                {day ? <span className="gn-cal__mark" aria-hidden="true"><span className="gn-cal__dot" /><span className="gn-cal__short">{day.short ?? day.summary}</span></span> : null}
              </button>
            </li>
          );
        })}
      </ol>
      {legend && legend.length > 0 ? (
        <ul className="gn-cal__legend">
          {legend.map((l) => <li key={l.tone}><span className={`gn-cal__key gn-cal__key--${l.tone}`} aria-hidden="true" />{l.label}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
