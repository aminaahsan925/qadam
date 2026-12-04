import type { Opportunity, Profile } from "./types";

export interface ApplicationPack {
  opportunity: { id: string; title: string; org: string; deadline: string | null; applyUrl: string; deadlineNote?: string; lastVerifiedAt?: string };
  applicant: { name: string; level: string; field: string; cgpa: string; city: string; country: string };
  statement: string;
  documents: { name: string; status: "ready" | "upload needed" }[];
  checklist: string[];
  generatedBy: "template" | "gemini";
  generatedAt: string;
}

const levelWord: Record<string, string> = { bachelor: "undergraduate", master: "master's", phd: "doctoral" };

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * A plan for the personal statement, not the statement itself. Admissions panels
 * increasingly reject AI-written essays, and a student's own voice is what gets
 * remembered, so Qadam lays out what each paragraph should do and which of the
 * student's real facts belong there, and the student writes it.
 */
export function statementOutline(profile: Profile, opp: Opportunity): string {
  const level = levelWord[profile.level] ?? "";
  const facts = (xs: (string | false | undefined)[]) => xs.filter(Boolean).join("; ");
  const parts: string[] = [
    `Question: ${opp.essayPrompt}`,
    "",
    "1. Answer the question in your first two sentences.",
    `   Your facts: ${facts([`${level} in ${profile.field}${profile.university ? ` at ${profile.university}` : ""}`, profile.city && `based in ${profile.city}`, `graduating ${profile.gradYear}`, `CGPA ${profile.cgpa.toFixed(2)}`])}`,
    "   Write: what you want to do, and why now.",
    "",
    "2. Show one thing you did, with a result.",
    profile.achievements.trim()
      ? `   Your facts: ${profile.achievements.trim()}`
      : "   Your facts: none in your profile yet. Pick one project, job, competition or responsibility you are proud of.",
    "   Write: what you did yourself, what changed because of it, and what you learned. Add a number if you have one.",
    "",
    "3. Your skills and experience.",
    `   Your facts: ${facts([profile.skills.length > 0 && profile.skills.slice(0, 5).join(", "), profile.experienceYears > 0 && `${profile.experienceYears} year${profile.experienceYears === 1 ? "" : "s"} of experience`]) || "add your skills to your profile"}`,
    "   Write: one example of each skill in use, not a list.",
    "",
    `4. Why ${opp.title}, and why ${opp.org}.`,
    `   Your facts: ${profile.goals.trim() || "your goals aren't in your profile yet"}`,
    `   Find on the official page: one course, person or project at ${opp.org} that fits your goal, and name it.`,
  ];
  if (profile.financialNeed) {
    parts.push("", "5. Your circumstances (optional, one or two sentences).", "   Write: plainly, without apology, what this support makes possible.");
  }
  parts.push(
    "",
    `${profile.financialNeed ? 6 : 5}. Close with what you will do afterwards, and who it helps.`,
    "",
    "Aim for about 300 words. Write it yourself, then read it aloud: if a sentence doesn't sound like you, change it.",
  );
  return parts.join("\n");
}

export function buildPack(profile: Profile, opp: Opportunity, generatedAt: Date, statement?: string, model?: ApplicationPack["generatedBy"]): ApplicationPack {
  const hasCv = Boolean(profile.cvText && profile.cvText.trim().length > 0);
  return {
    opportunity: {
      id: opp.id,
      title: opp.title,
      org: opp.org,
      deadline: opp.deadline,
      applyUrl: opp.applyUrl,
      deadlineNote: opp.deadlineNote,
      lastVerifiedAt: opp.lastVerifiedAt,
    },
    applicant: {
      name: profile.name,
      level: profile.level,
      field: profile.field,
      cgpa: profile.cgpa.toFixed(2),
      city: profile.city,
      country: profile.country,
    },
    statement: statement ?? statementOutline(profile, opp),
    documents: opp.documents.map((d) => ({
      name: d,
      status: /cv/i.test(d) && hasCv ? "ready" : "upload needed",
    })),
    checklist: [
      "Write your statement yourself from the plan, then read it aloud",
      "Confirm your CGPA and degree details against your transcript",
      "Attach every document listed above",
      `Submit on the official site before the deadline: ${opp.applyUrl}`,
    ],
    generatedBy: statement ? (model ?? "gemini") : "template",
    generatedAt: generatedAt.toISOString(),
  };
}
