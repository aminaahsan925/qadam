import type { Agent } from "./types.ts";
import { scout } from "./scout.ts";
import { curator } from "./curator.ts";
import { matcher } from "./matcher-agent.ts";
import { strategist } from "./strategist.ts";
import { scribe } from "./scribe.ts";

export const CREW: Agent[] = [scout, curator, matcher, strategist, scribe];
export { scout, curator, matcher, strategist, scribe };
export { runCrew } from "./runner.ts";
