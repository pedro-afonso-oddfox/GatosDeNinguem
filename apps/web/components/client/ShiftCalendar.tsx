"use client";
import { useMemo, useState } from "react";
import type { ShiftType } from "@gn/domain";
import { Badge, Button, Card, Modal, MonthCalendar, useModalHistory, type CalendarDay } from "@gn/ui";
import { ShiftSignUpForm } from "@/components/client/ShiftSignUp";
import { useI18n } from "@/lib/i18n/client";
import { shiftTypeLabel } from "@/lib/i18n/labels";
import type { PublicShift } from "@/lib/content";

const tz = { timeZone: "Europe/Lisbon" } as const;
const dayKey = new Intl.DateTimeFormat("en-CA", { ...tz, year: "numeric", month: "2-digit", day: "2-digit" });
const typeTone: Record<ShiftType, "info" | "success" | "warning" | "neutral"> = { limpeza: "success", "transporte-vet": "info", evento: "warning", outro: "neutral" };

/**
 * /ajudar/turnos: the shifts with free places on a month calendar. Pressing a day opens a window with that
 * day's shifts; "Quero ajudar neste turno" turns the window into the short sign-up form.
 */
export function ShiftCalendar({ shifts, today }: { shifts: PublicShift[]; today: string }) {
  const { t, lang, locale } = useI18n();
  const modal = useModalHistory();
  const byDay = useMemo(() => {
    const days = new Map<string, PublicShift[]>();
    for (const s of shifts) {
      const key = dayKey.format(new Date(s.startsAt));
      days.set(key, [...(days.get(key) ?? []), s]);
    }
    return days;
  }, [shifts]);
  const dates = [...byDay.keys()].sort();
  const thisMonth = today.slice(0, 7);
  // Open on this month, unless every shift is later.
  const firstMonth = dates.some((d) => d.startsWith(thisMonth)) || dates.length === 0 ? thisMonth : dates[0]!.slice(0, 7);
  const lastMonth = dates.length > 0 ? dates[dates.length - 1]!.slice(0, 7) : thisMonth;
  const [month, setMonth] = useState(firstMonth);
  const [selected, setSelected] = useState<string>();
  const [chosen, setChosen] = useState<string>();

  const dayFormat = new Intl.DateTimeFormat(locale, { ...tz, weekday: "long", day: "numeric", month: "long" });
  const timeFormat = new Intl.DateTimeFormat(locale, { ...tz, hour: "2-digit", minute: "2-digit" });
  const timeRange = (s: PublicShift) => {
    const [a, b] = [timeFormat.format(new Date(s.startsAt)), timeFormat.format(new Date(s.endsAt))];
    return t({ pt: `das ${a} às ${b}`, en: `${a} to ${b}`, es: `de ${a} a ${b}`, fr: `de ${a} à ${b}` });
  };
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  const needed = (free: number) => (free === 1
    ? t({ pt: "Falta 1 pessoa", en: "1 more person needed", es: "Falta 1 persona", fr: "Il manque 1 personne" })
    : t({ pt: `Faltam ${free} pessoas`, en: `${free} more people needed`, es: `Faltan ${free} personas`, fr: `Il manque ${free} personnes` }));
  // Shift titles, places and notes are written by the team in the back office, in Portuguese.
  const teamText = lang === "pt" ? undefined : "pt-PT";

  const days: Record<string, CalendarDay> = {};
  for (const [date, list] of byDay) {
    const count = list.length;
    days[date] = {
      tone: "open",
      short: count === 1 ? t({ pt: "1 turno", en: "1 shift", es: "1 turno", fr: "1 créneau" }) : t({ pt: `${count} turnos`, en: `${count} shifts`, es: `${count} turnos`, fr: `${count} créneaux` }),
      summary: count === 1 ? t({ pt: "1 turno com lugar", en: "1 shift with room", es: "1 turno con plazas", fr: "1 créneau avec de la place" }) : t({ pt: `${count} turnos com lugar`, en: `${count} shifts with room`, es: `${count} turnos con plazas`, fr: `${count} créneaux avec de la place` }),
    };
  }

  const open = (date: string) => { setSelected(date); setChosen(undefined); modal.show(); };
  const dayShifts = selected ? byDay.get(selected) ?? [] : [];
  const heading = selected ? capital(dayFormat.format(new Date(`${selected}T12:00:00Z`))) : "";
  const pick = dayShifts.find((s) => s.id === chosen);

  if (dates.length === 0) return null;
  return (
    <div className="gn-stack gn-stack--m">
      <p className="muted">{t({ pt: "Os dias assinalados têm turnos com lugar. Toque num dia para ver os turnos e inscrever-se.", en: "Marked days have shifts with room. Tap a day to see its shifts and sign up.", es: "Los días marcados tienen turnos con plazas. Toque un día para ver los turnos e inscribirse.", fr: "Les jours signalés ont des créneaux avec de la place. Touchez un jour pour voir les créneaux et vous inscrire." })}</p>
      <MonthCalendar
        label={t({ pt: "Calendário dos turnos", en: "Shifts calendar", es: "Calendario de turnos", fr: "Calendrier des créneaux" })}
        month={month}
        onMonthChange={setMonth}
        today={today}
        days={days}
        onSelectDay={open}
        locale={locale}
        minMonth={thisMonth}
        maxMonth={lastMonth}
      />
      <Modal open={modal.open} onClose={modal.hide} title={heading} intro={pick ? <p><strong lang={teamText}>{pick.title}</strong>, {timeRange(pick)}, {t({ pt: "em", en: "at", es: "en", fr: "à" })} <span lang={teamText}>{pick.location}</span>.</p> : undefined}>
        {pick ? (
          <ShiftSignUpForm
            key={pick.id}
            shift={{ id: pick.id, title: pick.title, startsAt: pick.startsAt, endsAt: pick.endsAt, location: pick.location, when: `${dayFormat.format(new Date(pick.startsAt))}, ${timeRange(pick)}` }}
            onBack={() => setChosen(undefined)}
          />
        ) : (
          <div className="gn-stack gn-stack--m">
            {dayShifts.map((s) => (
              <Card
                key={s.id}
                titleAs="h3"
                title={<span lang={teamText}>{s.title}</span>}
                eyebrow={timeRange(s)}
                badges={
                  <>
                    <Badge tone={typeTone[s.type]}>{shiftTypeLabel[lang][s.type]}</Badge>
                    <Badge tone={s.free === 1 ? "warning" : "neutral"}>{needed(s.free)}</Badge>
                  </>
                }
                meta={[{ label: t({ pt: "Onde", en: "Where", es: "Dónde", fr: "Où" }), value: <span lang={teamText}>{s.location}</span> }, ...(s.eventName ? [{ label: t({ pt: "Evento", en: "Event", es: "Evento", fr: "Événement" }), value: s.eventName }] : [])]}
                actions={<Button onClick={() => setChosen(s.id)} block>{t({ pt: "Quero ajudar neste turno", en: "I want to help on this shift", es: "Quiero ayudar en este turno", fr: "Je veux aider sur ce créneau" })}</Button>}
              >
                {s.type === "transporte-vet" ? <p>{t({ pt: "Precisa de carro. Levamos a transportadora e explicamos tudo.", en: "You need a car. We bring the carrier and explain everything.", es: "Necesita coche. Llevamos el transportín y se lo explicamos todo.", fr: "Il faut une voiture. Nous fournissons la caisse de transport et expliquons tout." })}</p> : null}
                {s.notes ? <p lang={teamText}>{s.notes}</p> : null}
              </Card>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
