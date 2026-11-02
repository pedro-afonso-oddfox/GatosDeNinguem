import { noteSeenAt, noteUrgency, noteUrgencyLabel, shelterAreaLabel, type VisitNote } from "@gn/domain";
import { Badge } from "@gn/ui";
import { dayLabel } from "../lib/dates";
import { photoSrc } from "../lib/photos";

const tone = { normal: "neutral", importante: "warning", urgente: "error" } as const;

/** One comment: how urgent, where the cat was, when it was seen, who wrote it, and its photos. */
export function NoteItem({ note, cat }: { note: VisitNote; cat?: { id: string; name: string } }) {
  const u = noteUrgency(note);
  const seen = noteSeenAt(note);
  return (
    <li className={`note note--${u}${u !== "normal" ? " note--important" : ""}`}>
      <div className="action-row">
        {cat ? <a href={`/cuidados/${cat.id}`}><strong>{cat.name}</strong></a> : null}
        {u !== "normal" ? <Badge tone={tone[u]}>{noteUrgencyLabel[u]}</Badge> : null}
        {note.area ? <span className="small">{shelterAreaLabel[note.area]}</span> : null}
      </div>
      <p>{note.text}</p>
      {note.photos?.length ? (
        <ul className="note__photos">
          {note.photos.map((url, i) => (
            <li key={url}><a href={photoSrc(url)} target="_blank" rel="noopener"><img src={photoSrc(url)} alt={`Fotografia ${i + 1}${cat ? ` de ${cat.name}` : ""}`} loading="lazy" /></a></li>
          ))}
        </ul>
      ) : null}
      <p className="small muted"><span className="day-heading">{dayLabel(`${seen.date}T12:00:00.000Z`)}</span>, {seen.time} · {note.by.name}</p>
    </li>
  );
}
