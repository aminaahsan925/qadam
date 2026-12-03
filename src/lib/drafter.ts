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
 * Offline drafter. It builds a personal statement from the student's own
 * profile and the opportunity prompt. The output is specific and factual,
 * never invented, so the student can review it quickly.
 */
export function templateStatement(profile: Profile, opp: Opportunity): string {
  const skills = profile.skills.slice(0, 4);
  const skillLine = skills.length
    ? `My working toolkit includes ${skills.slice(0, -1).join(", ")}${skills.length > 1 ? " and " : ""}${skills[skills.length - 1]}.`
    : "I am building my technical and professional toolkit step by step.";
  const achievement = profile.achievements.trim()
    ? `A concrete example of my work is this: ${profile.achievements.trim().replace(/\.?$/, ".")}`
    : "";
  const goals = profile.goals.trim() || "I want to use what I learn to create measurable change where I live.";
  const article = /^[aeiou]/i.test(levelWord[profile.level] ?? "") ? "an" : "a";
  const fieldLine = `I am ${article} ${levelWord[profile.level] ?? ""} student in ${profile.field} based in ${profile.city}, graduating in ${profile.gradYear} with a CGPA of ${profile.cgpa.toFixed(2)}.`;
  const experience = profile.experienceYears > 0
    ? `I have ${profile.experienceYears} year${profile.experienceYears === 1 ? "" : "s"} of hands-on experience in my field.`
    : "";
  const need = profile.financialNeed
    ? `My family's financial circumstances mean that support like ${opp.title} would make the difference between starting and not starting.`
    : "";

  return [
    `Question: ${opp.essayPrompt}`,
    "",
    `${fieldLine} ${experience}`.trim(),
    "",
    `${skillLine} ${achievement}`.trim(),
    "",
    `${goals} ${opp.title} is the right step because it connects that goal to ${opp.org}'s work and gives me the structure and network I need.`,
    need ? `\n${need}` : "",
    "",
    `I would bring ${firstName(profile.name)}'s focus on follow-through to ${opp.org}, and I would return that investment to my community.`,
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n")
    .trim();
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
    statement: statement ?? templateStatement(profile, opp),
    documents: opp.documents.map((d) => ({
      name: d,
      status: /cv/i.test(d) && hasCv ? "ready" : "upload needed",
    })),
    checklist: [
      "Read the statement aloud once and change anything that doesn't sound like you",
      "Confirm your CGPA and degree details against your transcript",
      "Attach every document listed above",
      `Submit on the official site before the deadline: ${opp.applyUrl}`,
    ],
    generatedBy: statement ? (model ?? "gemini") : "template",
    generatedAt: generatedAt.toISOString(),
  };
}
