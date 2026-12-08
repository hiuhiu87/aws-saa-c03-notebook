// Beginner learning path: the order in which to study the handbook. Pure; no DOM.
export const DAILY_GOAL = 3;
/** Study pace (reading tables and diagrams carefully), slower than skim reading. */
const WORDS_PER_MINUTE = 110;
const DAY_MS = 86_400_000;

/**
 * Six stages from fundamentals to exam polish. Each section appears exactly once.
 * Order follows what a newcomer needs first: identity and compute, then how apps scale,
 * storage and delivery, networking and security, modern architectures, and finally ops/exam topics.
 */
export const STAGES = Object.freeze([
  { id: "foundation", sections: ["iam", "ec2", "ebs"] },
  { id: "scale", sections: ["alb", "rdsauroraelasticcache", "route53"] },
  { id: "storage", sections: ["s3", "cloudfrontawsglobalaccel", "awsstorageextras"] },
  { id: "network", sections: ["networkingvpc", "awssecurityencryptionkms", "iamadvanced"] },
  { id: "modern", sections: ["sqssnskinesisactivemq", "ecsfargateecreks", "severlessoverview", "databases"] },
  { id: "ops", sections: ["awsmonitoringauditcloudw", "dataanalytics", "machinelearning", "disasterrecoverymigratio", "whitepaperandarchitectur", "otherservices"] },
]);

export const readingMinutes = words => Math.max(1, Math.round(words / WORDS_PER_MINUTE));

/**
 * sections: [{ hash, name, topics: [{ track, title, words }] }] in any order.
 * Returns lessons in path order, numbered from 1. Sections missing from STAGES are appended last.
 */
export function buildPath(sections) {
  const byHash = new Map(sections.map(section => [section.hash, section]));
  const staged = STAGES.flatMap(stage => stage.sections.filter(hash => byHash.has(hash)).map(hash => ({ stage: stage.id, section: byHash.get(hash) })));
  const leftovers = sections.filter(s => !STAGES.some(stage => stage.sections.includes(s.hash))).map(section => ({ stage: STAGES.at(-1).id, section }));
  let number = 0;
  return [...staged, ...leftovers].flatMap(({ stage, section }) => section.topics.map(topic => {
    number += 1;
    return { number, stage, hash: section.hash, sectionName: section.name, track: topic.track, title: topic.title, minutes: readingMinutes(topic.words) };
  }));
}

/** The first lesson (in path order) that is not learned yet, or null when everything is done. */
export const nextLesson = (path, learned) => path.find(lesson => !(lesson.track in learned)) ?? null;

/** The lesson that follows `track` in the path, or null at the end. */
export function lessonAfter(path, track) {
  const index = path.findIndex(lesson => lesson.track === track);
  return index >= 0 ? path[index + 1] ?? null : null;
}

/** Per-stage progress: [{ id, sections, total, learned, minutes, status: "done"|"current"|"todo" }]. */
export function stageSummary(path, learned) {
  const current = nextLesson(path, learned)?.stage ?? null;
  return STAGES.map(stage => {
    const lessons = path.filter(lesson => lesson.stage === stage.id);
    const done = lessons.filter(lesson => lesson.track in learned).length;
    const status = lessons.length && done === lessons.length ? "done" : stage.id === current ? "current" : "todo";
    return { id: stage.id, sections: stage.sections, total: lessons.length, learned: done, minutes: lessons.reduce((sum, l) => sum + l.minutes, 0), status };
  });
}

/** Lessons marked learned on the same local day as `now` (for the daily goal). */
export function learnedToday(learned, now) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const from = start.getTime();
  return Object.values(learned).filter(ts => ts >= from && ts < from + DAY_MS).length;
}
