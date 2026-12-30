import { HANDOFF_MODES } from "./catalog.js";

// Read the same bounded English scheduling cues for a board veto and an
// invitation. Keep each place with its own day. Never use a repair appointment
// to schedule the group handoff.
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map(day => ({
  day,
  mention: new RegExp("\\b" + day + "\\b", "i"),
  required: new RegExp("\\b(?:only (?:meet )?(?:on )?" + day + "|" + day + " only)\\b", "i"),
}));

export function requiredDay(want) {
  return DAYS.find(({ required }) => required.test(want?.text || ""))?.day;
}

const venues = [
  [/\b(?:front|library) steps\b/i, "Library Front Steps"],
  [/\blibrary parking lot\b/i, "Library Parking Lot"],
  [/\b(?:campus )?library plaza\b|\bplaza outside the library\b/i, "Campus Library Plaza"],
  [/\boutside the library\b/i, "Outside the library"],
  [/\bpublic market\b/i, "Public Market"],
  [/\bfixit cafe\b/i, "Fixit Cafe"],
  [/\bstudent union\b/i, "Student Union"],
  [/\boak street (?:desk|counter)\b/i, "Oak Street counter"],
];
const times = { morning: "10:00 AM", afternoon: "2:00 PM", evening: "6:00 PM" };
const onDays = text => DAYS.filter(d => d.mention.test(text));
const unavailable = /\b(?:no|not|never|unavailable|cannot|can['’]t|won['’]t|don['’]t|unable)\b/i;
const publicSpot = /\b(?:public|library|plaza|market|park|station|square|student union|fixit cafe)\b/i;
const privateSpot = /\b(?:porch|doorstep|at home|dorm pickup)\b/i;

function clockTime(text) {
  const clock = text.match(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (clock) return clock[1] + ":" + (clock[2] || "00") + " " + clock[3].toUpperCase();
  const periods = text.toLowerCase().match(/\b(?:morning|afternoon|evening)\b/g) || [];
  return periods.length === 1 ? times[periods[0]] : null;
}

// A denial scopes over a list ("can't meet Saturday or Sunday"). Only
// split it when the speaker introduces an alternative explicitly.
function options(sentence) {
  return sentence.split(/\s+(?:but|though|instead|whereas)\s+/i).flatMap(part =>
    unavailable.test(part) ? [part]
      : part.split(/\s+or\s+|,\s*(?=(?:on )?(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b)/i));
}

export function handoffPlan(from, to, terms) {
  const required = requiredDay(to?.want);
  const publicOnly = to?.rules?.publicSpotOnly;
  // Unconstrained exact swaps use the usual suggested meetup. A required
  // weekday still applies when identical item tags bypass board checks.
  if (!terms) return { day: required || "Saturday", time: "2:00 PM", place: "Campus Library Plaza" };

  const alternatives = [];
  for (const sentence of terms.split(/[.!?;\n]+/)) {
    let previousDay;
    for (const part of options(sentence)) {
      const dates = onDays(part);
      const day = dates.length === 1 ? dates[0].day
        : /\b(?:that|same) (?:day|morning|afternoon|evening)\b/i.test(part) ? previousDay : undefined;
      // "I can't leave Saturday morning, but I can meet that afternoon."
      if (dates.length) previousDay = day;
      if (dates.length > 1 || unavailable.test(part)) continue;
      const place = venues.find(([pattern]) => pattern.test(part))?.[1];
      const isPublic = !!place || publicSpot.test(part)
        || (from?.handoff === HANDOFF_MODES.PUBLIC_SPOT && !privateSpot.test(part));
      if (publicOnly && !isPublic) continue;
      if (required && day !== required) continue;
      if (day || place || publicSpot.test(part)) alternatives.push({ day, place, time: clockTime(part) });
    }
  }
  const dayConflict = !!required && !alternatives.length;
  // When the text leaves choices open, do not manufacture a specific plan.
  const slot = alternatives.length === 1 ? alternatives[0] : null;
  return { day: slot?.day || required, time: slot?.time, place: slot?.place, dayConflict };
}
