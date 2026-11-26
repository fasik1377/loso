/**
 * The short "what this worker does" line shown under their name (cards, home page, profile).
 * Uses the best information they gave, in this order:
 *   headline → service title → service category → skill → occupation in their bio
 *   ("I am a … Makeup Artist") → most common work-photo caption → fallback.
 */
export interface WorkerTitleInput {
  headline?: string | null;
  services?: { title?: string | null; category?: { name: string } | null }[];
  skills?: { skill: { name: string } }[];
  bio?: string | null;
  portfolio?: { title: string }[];
}

const GENERIC = new Set(["work photo", "photo", "my work", "image", "picture", "my service"]);

export function workerTitle(w: WorkerTitleInput, fallback = "Service provider"): string {
  const clean = (s: string | null | undefined) => s?.replace(/\s+/g, " ").trim() || "";
  const headline = clean(w.headline);
  if (headline) return headline;
  const service = w.services?.find((s) => clean(s.title) && !GENERIC.has(clean(s.title).toLowerCase()));
  if (service) return clean(service.title);
  const category = w.services?.find((s) => s.category?.name)?.category?.name;
  if (category) return category;
  const skill = w.skills?.[0]?.skill.name;
  if (skill) return skill;
  const fromBio = occupationFromBio(w.bio);
  if (fromBio) return fromBio;
  const caption = mostCommon((w.portfolio ?? []).map((p) => clean(p.title)).filter((t) => t && !GENERIC.has(t.toLowerCase())));
  if (caption) return caption;
  return fallback;
}

/**
 * "I am a passionate and professional Makeup Artist with…" → "Makeup Artist".
 * Takes the capitalised words that follow "I am a/an" / "I'm a/an" / "I work as a/an".
 */
export function occupationFromBio(bio: string | null | undefined): string | null {
  if (!bio) return null;
  const m = bio.match(/\b(?:I\s+am|I['’]m|I\s+work\s+as)\s+(?:an?|the)\s+([^.,;:!?\n]{2,80})/i);
  if (!m) return null;
  const words = m[1].split(/\s+/).slice(0, 8);
  // The last run of Capitalised words, e.g. "passionate and professional Makeup Artist with" → "Makeup Artist".
  let best: string[] = [];
  let run: string[] = [];
  for (const word of words) {
    if (/^[A-Z][\p{L}-]*$/u.test(word)) run.push(word);
    else {
      if (run.length) best = run;
      run = [];
    }
  }
  if (run.length) best = run;
  const title = best.join(" ");
  return title.length >= 3 && title.length <= 40 ? title : null;
}

function mostCommon(items: string[]): string | null {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i, (counts.get(i) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [k, c] of counts) if (c > n) [best, n] = [k, c];
  return best;
}
