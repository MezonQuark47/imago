import { useState } from "react";
import { Field } from "./fields.tsx";
import { dayOf, hourOf, readHour } from "./words.ts";

const DAYS = 14;
const HOURS = ["09:00", "12:00", "18:00", "21:00"];

const midnight = (first: number, days: number) => {
  const date = new Date(first * 1000);
  return date.setDate(date.getDate() + days) / 1000;
};
const name = (time: number, format: Intl.DateTimeFormatOptions) => new Date(time * 1000).toLocaleDateString("en-GB", format);

/** Tomorrow at noon, which nobody has to change to see how it works. */
export const soon = (now: number) => midnight(dayOf(now), 1) + 43_200;

/** Two weeks to choose a day from, and the time of the day. */
export function Moment({ value, now, onChange }: { value: number; now: number; onChange: (time: number) => void }) {
  const [hour, setHour] = useState(hourOf(value));
  const first = dayOf(now);
  const days = Array.from({ length: DAYS }, (_, i) => midnight(first, i));
  const chosen = dayOf(value);
  const enter = (text: string) => {
    setHour(text);
    const time = readHour(text);
    if (time !== undefined) onChange(chosen + time);
  };
  return (
    <div className="moment">
      <div className="moment-days" role="group" aria-label="Day">
        {days.slice(0, 7).map((time) => <span key={time} aria-hidden>{name(time, { weekday: "short" })}</span>)}
        {days.map((time, i) => (
          <button key={time} type="button" aria-pressed={time === chosen} aria-label={name(time, { weekday: "long", day: "numeric", month: "long" })} onClick={() => onChange(time + (value - chosen))}>
            {new Date(time * 1000).getDate()}{(i === 0 || new Date(time * 1000).getDate() === 1) && <small>{name(time, { month: "short" })}</small>}
          </button>
        ))}
      </div>
      <Field label="Time" note={value <= now ? "This moment is over, so it would open right away." : undefined}>
        <input inputMode="numeric" value={hour} maxLength={5} aria-invalid={readHour(hour) === undefined} onChange={(event) => enter(event.target.value)} onBlur={() => setHour(hourOf(value))} />
      </Field>
      <div className="hints">{HOURS.map((text) => <button key={text} type="button" onClick={() => enter(text)}><b>{text}</b></button>)}</div>
    </div>
  );
}
