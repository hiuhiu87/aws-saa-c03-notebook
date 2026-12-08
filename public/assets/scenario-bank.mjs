// Turns the hand-written scenario bank into quiz questions. Pure: no DOM access.
import { SCENARIOS_A } from "./scenarios-a.mjs";
import { SCENARIOS_B } from "./scenarios-b.mjs";

export const SCENARIOS = Object.freeze([...SCENARIOS_A, ...SCENARIOS_B]);
/** The four SAA-C03 domains and their share of the real exam. */
export const EXAM_DOMAINS = Object.freeze({ secure: 0.30, resilient: 0.26, performance: 0.24, cost: 0.20 });

/** Exam domain used for questions generated from tables of a section. */
export const SECTION_EXAM_DOMAIN = Object.freeze({
  iam: "secure", iamadvanced: "secure", awssecurityencryptionkms: "secure", networkingvpc: "secure", awsmonitoringauditcloudw: "secure",
  alb: "resilient", rdsauroraelasticcache: "resilient", route53: "resilient", sqssnskinesisactivemq: "resilient",
  disasterrecoverymigratio: "resilient", whitepaperandarchitectur: "resilient",
  ec2: "performance", ebs: "performance", s3: "performance", cloudfrontawsglobalaccel: "performance", awsstorageextras: "performance",
  ecsfargateecreks: "performance", severlessoverview: "performance", databases: "performance", dataanalytics: "performance",
  machinelearning: "performance",
  otherservices: "cost",
});

export const examDomainOf = question => question.examDomain ?? SECTION_EXAM_DOMAIN[question.ctx?.sectionHash] ?? "performance";

/**
 * sections: catalog entries ({hash, name, domain}); label: context text shown above each question.
 * Questions share the generated-question shape so the quiz UI needs no special case.
 */
export function scenarioQuestions(language, sections, label = "") {
  const byHash = new Map(sections.map(section => [section.hash, section]));
  return SCENARIOS.flatMap(item => {
    const section = byHash.get(item.section);
    const text = item[language] ?? item.en;
    if (!section || !text) return [];
    const answer = text.o[item.answer];
    return [{
      id: `s-${item.id}`, kind: "exam", source: "bank", examDomain: item.domain,
      fields: [{ label: "", value: text.q }],
      answer, pool: text.o.filter((_, i) => i !== item.answer),
      explain: [{ key: answer, text: text.why }],
      ctx: { sectionHash: section.hash, sectionName: section.name, domain: section.domain, track: null, topicTitle: label },
    }];
  });
}
