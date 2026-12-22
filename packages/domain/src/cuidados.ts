import { z } from "zod";
import { lisbonToUtc, type Shift } from "./escalas";

/**
 * Care inside the shelter ("Cuidados"): where each cat lives, its medication,
 * vet appointments and the notes volunteers leave after each visit.
 * Team-only data: never sent to the public site.
 */

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data no formato AAAA-MM-DD");
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use uma hora no formato HH:MM");

/** Who made a change. accountId links to a volunteer account once the back office has per-person login. */
export const authorSchema = z.object({
  name: z.string({ required_error: "Indique o seu nome" }).trim().min(2, "Indique o seu nome"),
  accountId: z.string().optional(),
});
export type Author = z.infer<typeof authorSchema>;

// ---------- where each cat lives ----------

/** The shelter has three containers and the colony; "fora" covers foster homes and clinic stays. */
export const shelterAreaSchema = z.enum(["paquito", "caramelo", "carlota", "colonia", "fora"]);
export type ShelterArea = z.infer<typeof shelterAreaSchema>;
export const shelterAreas: ShelterArea[] = ["paquito", "caramelo", "carlota", "colonia", "fora"];
export const shelterAreaLabel: Record<ShelterArea, string> = {
  paquito: "Contentor Paquito",
  caramelo: "Contentor Caramelo",
  carlota: "Contentor Carlota",
  colonia: "Colónia",
  fora: "Fora do gatil",
};
/** Only the containers have cages. */
export const hasCages = (area: ShelterArea) => area === "paquito" || area === "caramelo" || area === "carlota";

export const catLocationSchema = z
  .object({
    area: shelterAreaSchema,
    /** In a container a cat is loose, or in a cage while sick or on medication. */
    spot: z.enum(["solto", "jaula"]).default("solto"),
    /** Cage name or number, e.g. "2". */
    cage: z.string().trim().max(20).optional(),
    /** Why it is there, e.g. "Em jaula enquanto toma antibiótico". */
    reason: z.string().trim().max(200).optional(),
  })
  .refine((l) => l.spot === "solto" || hasCages(l.area), { message: "Só os contentores têm jaulas", path: ["spot"] });
export type CatLocation = z.infer<typeof catLocationSchema>;

export const catCareSchema = z.object({
  catId: z.string(),
  location: catLocationSchema,
  since: z.string().datetime(),
  updatedBy: authorSchema,
});
export type CatCare = z.infer<typeof catCareSchema>;

export function locationLabel(l: Pick<CatLocation, "area" | "spot" | "cage">): string {
  const area = shelterAreaLabel[l.area];
  if (l.spot !== "jaula") return hasCages(l.area) ? `${area}, solto` : area;
  return l.cage ? `${area}, jaula ${l.cage}` : `${area}, em jaula`;
}

const sameLocation = (a: CatLocation, b: CatLocation) => a.area === b.area && a.spot === b.spot && (a.cage ?? "") === (b.cage ?? "");

// ---------- medication ----------

export const medicationInputSchema = z
  .object({
    catId: z.string(),
    name: z.string({ required_error: "Indique o medicamento" }).trim().min(2, "Indique o medicamento"),
    /** As the vet wrote it: "1/2 comprimido", "0,3 ml". */
    dose: z.string({ required_error: "Indique a dose" }).trim().min(1, "Indique a dose"),
    /** Times of day in Lisbon. Empty means "only when needed". */
    times: z.array(timeSchema).max(6).default([]),
    withFood: z.boolean().default(false),
    instructions: z.string().trim().max(500).optional(),
    startDate: dateSchema,
    endDate: dateSchema.optional(),
  })
  .refine((m) => !m.endDate || m.endDate >= m.startDate, { message: "O fim tem de ser depois do início", path: ["endDate"] });
export type MedicationInput = z.infer<typeof medicationInputSchema>;

export const medicationSchema = z
  .object({
    id: z.string(),
    catId: z.string(),
    name: z.string().min(2),
    dose: z.string().min(1),
    times: z.array(timeSchema).default([]),
    withFood: z.boolean().default(false),
    instructions: z.string().optional(),
    startDate: dateSchema,
    endDate: dateSchema.optional(),
    /** Set when the team stops the treatment early. */
    stoppedAt: z.string().datetime().optional(),
    createdBy: authorSchema,
    updatedAt: z.string().datetime(),
  });
export type Medication = z.infer<typeof medicationSchema>;

/** A dose given, so nobody gives it twice. */
export const doseSchema = z.object({
  id: z.string(),
  medicationId: z.string(),
  catId: z.string(),
  date: dateSchema,
  time: timeSchema,
  givenAt: z.string().datetime(),
  by: authorSchema,
});
export type Dose = z.infer<typeof doseSchema>;

export function isMedicationActive(m: Pick<Medication, "startDate" | "endDate" | "stoppedAt">, date: string): boolean {
  if (m.stoppedAt && m.stoppedAt.slice(0, 10) <= date) return false;
  return m.startDate <= date && (!m.endDate || date <= m.endDate);
}

export function timesLabel(m: Pick<Medication, "times" | "withFood">): string {
  const times = [...m.times].sort();
  const when = times.length === 0 ? "Só quando for preciso" : times.length === 1 ? `Uma vez por dia, às ${times[0]}` : `${times.length} vezes por dia: ${times.join(", ")}`;
  return m.withFood ? `${when}, com comida` : when;
}

export type RoundItem = { medication: Medication; time: string; given?: Dose };

/** "Ronda de medicação": every dose due on a day, by time, with the ones already given. */
export function medicationRound(meds: Medication[], doses: Dose[], date: string): RoundItem[] {
  const given = new Map(doses.filter((d) => d.date === date).map((d) => [`${d.medicationId}@${d.time}`, d]));
  return meds
    .filter((m) => isMedicationActive(m, date))
    .flatMap((m) => [...m.times].sort().map((time) => ({ medication: m, time, given: given.get(`${m.id}@${time}`) })))
    .sort((a, b) => a.time.localeCompare(b.time) || a.medication.name.localeCompare(b.medication.name));
}

/** Doses whose time has passed today and were not given yet. */
export function overdueDoses(round: RoundItem[], nowTime: string): RoundItem[] {
  return round.filter((r) => !r.given && r.time <= nowTime);
}

// ---------- vet appointments ----------

export const appointmentStatusSchema = z.enum(["marcada", "feita", "cancelada"]);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;
export const appointmentStatusLabel: Record<AppointmentStatus, string> = { marcada: "Marcada", feita: "Feita", cancelada: "Cancelada" };

export const appointmentInputSchema = z.object({
  catId: z.string(),
  startsAt: z.string({ required_error: "Indique o dia e a hora" }).datetime({ message: "Indique o dia e a hora" }),
  clinic: z.string({ required_error: "Indique a clínica" }).trim().min(2, "Indique a clínica"),
  reason: z.string({ required_error: "Indique o motivo" }).trim().min(2, "Indique o motivo"),
  notes: z.string().trim().max(500).optional(),
  /** Creates a "Transporte ao veterinário" slot in Escalas so a volunteer can sign up. */
  needsTransport: z.boolean().default(false),
});
export type AppointmentInput = z.infer<typeof appointmentInputSchema>;

export const appointmentSchema = z.object({
  id: z.string(),
  catId: z.string(),
  startsAt: z.string().datetime(),
  clinic: z.string().min(2),
  reason: z.string().min(2),
  notes: z.string().optional(),
  status: appointmentStatusSchema,
  /** What the vet said, written when the appointment is marked as done. */
  outcome: z.string().optional(),
  /** The Escalas transport slot for this appointment, if any. */
  transportShiftId: z.string().optional(),
  createdBy: authorSchema,
  updatedAt: z.string().datetime(),
});
export type Appointment = z.infer<typeof appointmentSchema>;

export function upcomingAppointments(list: Appointment[], now: Date): Appointment[] {
  return list.filter((a) => a.status === "marcada" && a.startsAt >= now.toISOString()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Transport slot for an appointment: leaves 30 minutes before, back about an hour after. */
export function transportWindow(startsAt: string): { startsAt: string; endsAt: string } {
  const t = new Date(startsAt).getTime();
  return { startsAt: new Date(t - 30 * 60_000).toISOString(), endsAt: new Date(t + 60 * 60_000).toISOString() };
}

// ---------- notes after each visit ----------

/** How soon the team needs to know. Urgent comments are sent straight away to every volunteer who has not silenced them. */
export const noteUrgencySchema = z.enum(["normal", "importante", "urgente"]);
export type NoteUrgency = z.infer<typeof noteUrgencySchema>;
export const noteUrgencies: NoteUrgency[] = ["normal", "importante", "urgente"];
export const noteUrgencyLabel: Record<NoteUrgency, string> = { normal: "Normal", importante: "Importante", urgente: "Urgente" };
export const noteUrgencyHint: Record<NoteUrgency, string> = {
  normal: "Fica registado na ficha do gato.",
  importante: "Aparece em destaque durante uma semana a quem trata deste gato.",
  urgente: "Avisa já todos os voluntários (exceto quem silenciou).",
};

/** A comment can carry up to 4 photos. */
export const MAX_NOTE_PHOTOS = 4;

export const visitNoteInputSchema = z.object({
  catId: z.string({ required_error: "Escolha o gato" }).min(1, "Escolha o gato"),
  text: z.string({ required_error: "Escreva o comentário" }).trim().min(2, "Escreva o comentário").max(2000),
  /** Set when the note is about a vet appointment. */
  appointmentId: z.string().optional(),
  /** Asks everyone to look: "não comeu", "vomitou". Kept for older notes; follows `urgency` on new ones. */
  important: z.boolean().default(false),
  urgency: noteUrgencySchema.optional(),
  /** Where the cat was when seen: prefilled from its current place. */
  area: shelterAreaSchema.optional(),
  /** When it was seen (Lisbon time); defaults to when the note was written. */
  date: dateSchema.optional(),
  time: timeSchema.optional(),
  /** Uploaded photo addresses. */
  photos: z.array(z.string().min(1).max(3_000_000)).max(MAX_NOTE_PHOTOS, `No máximo ${MAX_NOTE_PHOTOS} fotografias`).optional(),
});
export type VisitNoteInput = z.input<typeof visitNoteInputSchema>;

export const visitNoteSchema = visitNoteInputSchema.extend({
  id: z.string(),
  by: authorSchema,
  createdAt: z.string().datetime(),
});
export type VisitNote = z.infer<typeof visitNoteSchema>;

/** Older notes only have "important". */
export function noteUrgency(n: Pick<VisitNote, "important" | "urgency">): NoteUrgency {
  return n.urgency ?? (n.important ? "importante" : "normal");
}

/** Keeps `important` in step with the urgency, so every screen that only knows "important" still works. */
export function withUrgency<T extends { important?: boolean; urgency?: NoteUrgency }>(input: T): T & { important: boolean; urgency: NoteUrgency } {
  const urgency = input.urgency ?? (input.important ? "importante" : "normal");
  return { ...input, urgency, important: urgency !== "normal" };
}

/** When the cat was seen: the date and time given, or when the note was written. */
export function noteSeenAt(n: Pick<VisitNote, "date" | "time" | "createdAt">): { date: string; time: string } {
  const written = lisbonNow(new Date(n.createdAt));
  return { date: n.date ?? written.date, time: n.time ?? written.time };
}

/** The date and time must come together, not be in the future, and not be more than a week ago. */
export function noteWhenProblem(n: { date?: string; time?: string }, now: Date): string | undefined {
  if (!n.date && !n.time) return undefined;
  if (!n.date || !n.time) return "Indique a data e a hora.";
  const at = Date.parse(lisbonToUtc(n.date, n.time));
  if (at > now.getTime() + 5 * 60_000) return "A data e a hora não podem ser no futuro.";
  if (at < now.getTime() - 7 * 86_400_000) return "Só pode comentar o que viu na última semana.";
  return undefined;
}

// ---------- alerts ("Novidades") ----------

export const careAlertKindSchema = z.enum(["localizacao", "medicacao", "consulta", "nota", "tarefa"]);
export type CareAlertKind = z.infer<typeof careAlertKindSchema>;
export const careAlertKindLabel: Record<CareAlertKind, string> = { localizacao: "Mudou de sítio", medicacao: "Medicação", consulta: "Consulta", nota: "Comentário", tarefa: "Pedido de ajuda" };

/** Raised on every change so the whole team sees what is new. */
export const careAlertSchema = z.object({
  id: z.string(),
  catId: z.string(),
  catName: z.string(),
  kind: careAlertKindSchema,
  message: z.string(),
  important: z.boolean().default(false),
  by: authorSchema,
  createdAt: z.string().datetime(),
  /** Help requests: the alert closes for everyone once someone takes the task. */
  taskId: z.string().optional(),
  /** Urgent comments: every volunteer hears about them, not only those looking after the cat. */
  urgent: z.boolean().optional(),
});
export type CareAlert = z.infer<typeof careAlertSchema>;
export type CareAlertDraft = Pick<CareAlert, "kind" | "message" | "important"> & { urgent?: boolean };

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" }).format(new Date(iso));
const dayMonth = (date: string) => new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/** Returns undefined when nothing really moved, so saving the same place twice raises no alert. */
export function locationChangeAlert(catName: string, from: CatLocation | undefined, to: CatLocation): CareAlertDraft | undefined {
  if (from && sameLocation(from, to)) return undefined;
  const why = to.reason ? ` Motivo: ${to.reason}.` : "";
  const message = from ? `${catName} mudou de ${locationLabel(from)} para ${locationLabel(to)}.${why}` : `${catName} está agora em ${locationLabel(to)}.${why}`;
  return { kind: "localizacao", message, important: to.spot === "jaula" || from?.spot === "jaula" };
}

export function medicationAlert(catName: string, m: Pick<Medication, "name" | "dose" | "times" | "withFood" | "startDate" | "endDate">, change: "nova" | "alterada" | "terminada"): CareAlertDraft {
  if (change === "terminada") return { kind: "medicacao", message: `${catName} deixou de tomar ${m.name}.`, important: true };
  const until = m.endDate ? ` até ${dayMonth(m.endDate)}` : "";
  const what = `${m.name}, ${m.dose}. ${timesLabel(m)}${until}.`;
  return { kind: "medicacao", message: change === "nova" ? `${catName} começa a tomar ${what}` : `A medicação de ${catName} mudou: ${what}`, important: true };
}

export function appointmentAlert(catName: string, a: Pick<Appointment, "startsAt" | "clinic" | "reason" | "status" | "outcome">, change: "marcada" | "alterada" | "feita" | "cancelada"): CareAlertDraft {
  const when = `${shortDate(a.startsAt)}, ${a.clinic}`;
  switch (change) {
    case "marcada": return { kind: "consulta", message: `Consulta marcada para ${catName}: ${a.reason}, ${when}.`, important: false };
    case "alterada": return { kind: "consulta", message: `A consulta de ${catName} mudou: ${a.reason}, ${when}.`, important: true };
    case "cancelada": return { kind: "consulta", message: `A consulta de ${catName} (${a.reason}) foi cancelada.`, important: true };
    case "feita": return { kind: "consulta", message: `${catName} foi à consulta (${a.reason}).${a.outcome ? ` ${a.outcome}` : ""}`, important: false };
  }
}

export function noteAlert(catName: string, note: Pick<VisitNote, "text" | "important" | "urgency" | "area" | "photos">): CareAlertDraft {
  const text = note.text.length > 160 ? `${note.text.slice(0, 157)}…` : note.text;
  const urgency = noteUrgency(note);
  const where = note.area ? ` (${shelterAreaLabel[note.area]})` : "";
  const photos = note.photos?.length ? (note.photos.length === 1 ? " Com 1 fotografia." : ` Com ${note.photos.length} fotografias.`) : "";
  const message = `${urgency === "urgente" ? "URGENTE: " : ""}Sobre ${catName}${where}: “${text}”${photos}`;
  return urgency === "urgente" ? { kind: "nota", message, important: true, urgent: true } : { kind: "nota", message, important: urgency !== "normal" };
}

export function unreadAlerts(alerts: CareAlert[], lastSeenAt: string | undefined): CareAlert[] {
  return lastSeenAt ? alerts.filter((a) => a.createdAt > lastSeenAt) : alerts;
}

/** Lisbon calendar date and wall-clock time for an instant, e.g. { date: "2026-11-02", time: "08:05" }. */
export function lisbonNow(at: Date): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// ---------- volunteers on shift ----------

/**
 * Volunteers who go to the shelter do not use the back office: they see care for their
 * own shift in their account on the site. A shift links to an account by mobile number.
 */
export const GATIL_SHIFT_TYPES = ["limpeza"] as const;
/** How far ahead the next gatil shift is shown, so its cats and doses can be read before the day. */
export const NEXT_SHIFT_DAYS = 31;
export const isGatilShift = (s: Pick<Shift, "type">) => (GATIL_SHIFT_TYPES as readonly string[]).includes(s.type);
const digits = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return d.length === 12 && d.startsWith("351") ? d.slice(3) : d;
};
const signedUp = (s: Pick<Shift, "signups">, phone: string) => s.signups.some((x) => digits(x.phone) === digits(phone));

export type VolunteerDuty = {
  /** In the team (added by a gestor under Equipa › Pessoas com acesso): may see the cats' care and the team's notes. */
  isVolunteer: boolean;
  /** The gatil shift whose care to show: today's, or the next one within a month. */
  shift?: Shift;
  /** True when that shift is today, so doses can be marked as given. */
  isToday: boolean;
  /** Vet transport slots this person is taking. */
  transports: Shift[];
};

/**
 * What this person's gatil page shows. Only people the team added see the cats' medication and notes: signing up
 * for a shift on the public site is open to anyone, so on its own it does not show health data.
 */
export function volunteerDuty(shifts: Shift[], phone: string | undefined, now: Date, inTeam: boolean): VolunteerDuty {
  if (!phone) return { isVolunteer: inTeam, isToday: false, transports: [] };
  const today = lisbonNow(now).date;
  const nowIso = now.toISOString();
  const horizon = new Date(now.getTime() + NEXT_SHIFT_DAYS * 86_400_000).toISOString();
  const mine = shifts.filter((s) => signedUp(s, phone)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const gatil = mine.filter(isGatilShift);
  const todays = gatil.find((s) => lisbonNow(new Date(s.startsAt)).date === today);
  const next = gatil.find((s) => s.startsAt > nowIso && s.startsAt <= horizon);
  const shift = todays ?? next;
  return {
    isVolunteer: inTeam,
    shift,
    isToday: !!shift && lisbonNow(new Date(shift.startsAt)).date === today,
    transports: mine.filter((s) => s.type === "transporte-vet" && s.endsAt >= nowIso),
  };
}

/** Doses due during a shift (an hour either side), and the rest of that day. */
export function splitRoundForShift<T extends { time: string }>(round: T[], shift: Pick<Shift, "startsAt" | "endsAt">): { during: T[]; rest: T[] } {
  const from = lisbonNow(new Date(new Date(shift.startsAt).getTime() - 60 * 60_000)).time;
  const to = lisbonNow(new Date(new Date(shift.endsAt).getTime() + 60 * 60_000)).time;
  const inside = (t: string) => (from <= to ? t >= from && t <= to : t >= from || t <= to);
  return { during: round.filter((r) => inside(r.time)), rest: round.filter((r) => !inside(r.time)) };
}

/** Everyone to tell about a help request: anyone signed up for a shift recently or ahead. */
export function volunteerPhones(shifts: Shift[], now: Date): string[] {
  const since = new Date(now.getTime() - 180 * 86_400_000).toISOString();
  return [...new Set(shifts.filter((s) => s.endsAt >= since).flatMap((s) => s.signups.map((x) => digits(x.phone))))];
}

// ---------- help requests ("Não consigo dar") ----------

export const careTaskStatusSchema = z.enum(["aberta", "aceite", "feita", "cancelada"]);
export type CareTaskStatus = z.infer<typeof careTaskStatusSchema>;

/** A volunteer could not give a dose: the task goes to everyone until someone takes it. */
export const careTaskSchema = z.object({
  id: z.string(),
  catId: z.string(),
  catName: z.string(),
  medicationId: z.string().optional(),
  /** "Dar Insulina (1 unidade)" */
  what: z.string(),
  date: dateSchema,
  time: timeSchema.optional(),
  /** Why the first person could not do it. */
  comment: z.string(),
  status: careTaskStatusSchema,
  createdBy: authorSchema,
  createdAt: z.string().datetime(),
  acceptedBy: authorSchema.optional(),
  acceptedAt: z.string().datetime().optional(),
  closedBy: authorSchema.optional(),
  closedAt: z.string().datetime().optional(),
});
export type CareTask = z.infer<typeof careTaskSchema>;

export const cantGiveInputSchema = z.object({
  medicationId: z.string(),
  date: dateSchema,
  time: timeSchema,
  comment: z.string({ required_error: "Diga porque não conseguiu" }).trim().min(3, "Diga porque não conseguiu").max(500),
});
export type CantGiveInput = z.infer<typeof cantGiveInputSchema>;

const whenLabel = (t: Pick<CareTask, "date" | "time">, today?: string) => `${t.date === today ? "hoje" : `dia ${dayMonth(t.date)}`}${t.time ? ` às ${t.time}` : ""}`;

export function taskAlert(task: CareTask, change: "pedida" | "aceite" | "devolvida" | "feita" | "cancelada", today?: string): CareAlertDraft {
  const what = task.what.charAt(0).toLowerCase() + task.what.slice(1);
  const when = whenLabel(task, today);
  switch (change) {
    case "pedida": return { kind: "tarefa", message: `Precisa-se de quem possa ${what} a ${task.catName} ${when}. ${task.createdBy.name} não conseguiu: “${task.comment}”`, important: true };
    case "aceite": return { kind: "tarefa", message: `Resolvido: ${task.acceptedBy!.name} vai ${what} a ${task.catName} ${when}. Obrigado!`, important: false };
    case "devolvida": return { kind: "tarefa", message: `${task.catName} volta a precisar de quem possa ${what} ${when}.`, important: true };
    case "feita": return { kind: "tarefa", message: `Feito: ${task.closedBy!.name} conseguiu ${what} a ${task.catName}.`, important: false };
    case "cancelada": return { kind: "tarefa", message: `Já não é preciso ${what} a ${task.catName} ${when}.`, important: false };
  }
}

/** Each volunteer's notification settings: what they have seen, and what they chose to silence. */
export const careNotificationPrefsSchema = z.object({
  lastSeenAt: z.string().datetime().optional(),
  muteAll: z.boolean().default(false),
  mutedKinds: z.array(careAlertKindSchema).default([]),
  mutedCats: z.array(z.string()).default([]),
});
export type CareNotificationPrefs = z.infer<typeof careNotificationPrefsSchema>;
export const defaultCarePrefs: CareNotificationPrefs = { muteAll: false, mutedKinds: [], mutedCats: [] };

/**
 * What a volunteer is told about: help requests (each one as a single line with its latest news,
 * so "resolvido por Rui" replaces "precisa-se"), and changes to the cats they look after or take to the vet.
 */
export function relevantAlerts(alerts: CareAlert[], ctx: { catIds: Set<string>; tasks: CareTask[]; since: string }): CareAlert[] {
  const known = new Set(ctx.tasks.map((t) => t.id));
  const latestForTask = new Map<string, string>();
  for (const a of alerts) if (a.taskId && (latestForTask.get(a.taskId) ?? "") < a.createdAt) latestForTask.set(a.taskId, a.createdAt);
  return alerts.filter((a) => {
    if (a.createdAt < ctx.since) return false;
    if (a.taskId) return known.has(a.taskId) && latestForTask.get(a.taskId) === a.createdAt;
    return a.urgent || ctx.catIds.has(a.catId);
  });
}

export function isMuted(a: Pick<CareAlert, "kind" | "catId">, prefs: CareNotificationPrefs): boolean {
  return prefs.muteAll || prefs.mutedKinds.includes(a.kind) || prefs.mutedCats.includes(a.catId);
}

/** The count on the bell: relevant, not silenced, and newer than the last look. */
export function unreadForVolunteer(alerts: CareAlert[], prefs: CareNotificationPrefs): CareAlert[] {
  return alerts.filter((a) => !isMuted(a, prefs) && (!prefs.lastSeenAt || a.createdAt > prefs.lastSeenAt));
}

/** Several changes about the same cat read as one line: "Estrela: 3 novidades". */
export function groupAlertsByCat(alerts: CareAlert[]): { catId: string; catName: string; alerts: CareAlert[]; important: boolean; latestAt: string }[] {
  const groups = new Map<string, CareAlert[]>();
  for (const a of alerts) groups.set(a.catId, [...(groups.get(a.catId) ?? []), a]);
  return [...groups.entries()]
    .map(([catId, list]) => {
      const sorted = [...list].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
      return { catId, catName: sorted[0]!.catName, alerts: sorted, important: sorted.some((x) => x.important), latestAt: sorted[0]!.createdAt };
    })
    .sort((a, b) => b.latestAt.localeCompare(a.latestAt));
}
