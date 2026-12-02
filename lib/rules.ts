// Title rules. Pure functions: no network, no AI.

export const MAX_TITLE = 100; // YouTube's own limit
const COMFORT_LENGTH = 60;
const PHONE_LENGTH = 50; // approximation: real cut-off depends on screen and font

const VAGUE = [
  "amazing", "awesome", "best", "cool", "crazy", "epic", "incredible", "insane",
  "interesting", "nice", "really", "something", "stuff", "thing", "things", "very",
];

export type Finding = { id: string; label: string; ok: boolean; note: string };
export type Report = { score: number; total: number; findings: Finding[] };

export function checkTitle(raw: string): Report {
  const title = raw.trim().replace(/\s+/g, " ");
  const chars = Array.from(title);
  const words = title.match(/[\p{L}\p{N}']+/gu) ?? [];

  const vague = [...new Set(words.map((w) => w.toLowerCase()).filter((w) => VAGUE.includes(w)))];
  const shouting = words.filter((w) => /^\p{Lu}{4,}$/u.test(w));
  const noisyMarks = /[!?]{2,}/.test(title);

  // A number, or a capitalised word inside a sentence-case title (a name or a place).
  // In Title Case every word is capitalised, so only numbers can be trusted there.
  const rest = words.slice(1);
  const capitalised = rest.filter((w) => /^\p{Lu}\p{Ll}/u.test(w));
  const titleCase = rest.length > 0 && capitalised.length > rest.length / 2;
  const specific = /\p{N}/u.test(title) || (!titleCase && capitalised.length > 0);

  const findings: Finding[] = [
    {
      id: "length",
      label: "Length",
      ok: chars.length <= COMFORT_LENGTH,
      note: `${chars.length} characters. Aim for ${COMFORT_LENGTH} or fewer.`,
    },
    {
      id: "phone",
      label: "On a phone",
      ok: chars.length <= PHONE_LENGTH,
      note:
        chars.length <= PHONE_LENGTH
          ? "The whole title should be visible."
          : `Viewers may only see: "${chars.slice(0, PHONE_LENGTH).join("").trimEnd()}…"`,
    },
    {
      id: "vague",
      label: "Vague words",
      ok: vague.length === 0,
      note: vague.length ? `Replace: ${vague.join(", ")}.` : "No filler words found.",
    },
    {
      id: "shouting",
      label: "Caps and punctuation",
      ok: shouting.length <= 1 && !noisyMarks,
      note:
        shouting.length > 1
          ? `Too many words in capitals: ${shouting.join(", ")}.`
          : noisyMarks
            ? "Use one ! or ? at most."
            : "Reads calmly.",
    },
    {
      id: "specific",
      label: "Specifics",
      ok: specific,
      note: specific ? "Has a number or a name." : "Add a number, a place or a name.",
    },
  ];

  return { score: findings.filter((f) => f.ok).length, total: findings.length, findings };
}
