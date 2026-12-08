import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hashText, normalizeTable, pairsFromTable, pairsFromSummary, cardsFromPairs,
  keyQuestions, columnQuestions, needQuestions, questionsFromTable, classifyTable, tableHint,
  buildOptions, shuffle, MAX_CHOICES,
} from "../public/assets/deck-core.mjs";

const ctx = { sectionHash: "iam", track: "AWS Global Infrastructure fundamentals", domain: "security" };
const componentTable = {
  headers: ["Thành phần", "Ý nghĩa"],
  rows: [
    ["Region", "Khu vực địa lý đặt hạ tầng AWS."],
    ["Availability Zone (AZ)", "Một hoặc nhiều data center độc lập trong Region."],
    ["Edge Location", "Đưa nội dung đến gần người dùng."],
  ],
};
const compareTable = {
  headers: ["Tiêu chí", "Multi-AZ", "Multi-Region"],
  rows: [
    ["Triển khai", "Nhiều AZ cùng Region", "Nhiều Region"],
    ["Mục đích", "High Availability", "Disaster Recovery"],
    ["Chi phí", "Thấp", "Thấp"],
  ],
};
const seeded = (seed = 1) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

test("hashText is deterministic and distinguishes inputs", () => {
  assert.equal(hashText("abc"), hashText("abc"));
  assert.notEqual(hashText("abc"), hashText("abd"));
});

test("normalizeTable trims whitespace and drops misaligned or keyless rows", () => {
  const table = normalizeTable({ headers: [" A ", "B"], rows: [["  x\n y ", "1"], ["", "2"], ["only-one"]] });
  assert.deepEqual(table, { headers: ["A", "B"], rows: [["x y", "1"]] });
});

test("pairsFromTable maps each row to a key with labelled fields", () => {
  const pairs = pairsFromTable(componentTable);
  assert.equal(pairs.length, 3);
  assert.deepEqual(pairs[0], { key: "Region", fields: [{ label: "Ý nghĩa", value: "Khu vực địa lý đặt hạ tầng AWS." }] });
});

test("pairsFromTable returns nothing for single-column tables", () => {
  assert.deepEqual(pairsFromTable({ headers: ["A"], rows: [["x"]] }), []);
});

test("cardsFromPairs produces stable unique ids", () => {
  const first = cardsFromPairs(pairsFromTable(componentTable), ctx);
  const second = cardsFromPairs(pairsFromTable(componentTable), ctx);
  assert.deepEqual(first.map(c => c.id), second.map(c => c.id));
  assert.equal(new Set(first.map(c => c.id)).size, first.length);
  assert.equal(first[0].front, "Region");
});

test("keyQuestions asks for the row key with other keys as distractors", () => {
  const questions = keyQuestions(pairsFromTable(componentTable), ctx, { keyLabel: "Thành phần" });
  assert.equal(questions.length, 3);
  for (const q of questions) {
    assert.ok(!q.pool.includes(q.answer));
    assert.equal(q.pool.length, 2);
  }
});

test("keyQuestions skips rows whose description reveals the answer", () => {
  const questions = keyQuestions(pairsFromTable(componentTable), ctx);
  assert.ok(questions.every(q => !q.fields.some(f => f.value.toLowerCase().includes(q.answer.toLowerCase()))));
});

test("keyQuestions needs at least three distinct keys", () => {
  const twoRows = { ...componentTable, rows: componentTable.rows.slice(0, 2) };
  assert.deepEqual(keyQuestions(pairsFromTable(twoRows), ctx), []);
  const dup = { ...componentTable, rows: [...componentTable.rows, ["region", "dup"]] };
  assert.deepEqual(keyQuestions(pairsFromTable(dup), ctx), []);
});

const threeWay = {
  headers: ["Tiêu chí", "Multi-AZ Instance", "Multi-AZ Cluster", "Read Replica"],
  rows: [
    ["Mục đích", "High Availability", "HA + Read Scaling", "Read Scaling"],
    ["Đọc được", "Không đọc Standby", "Đọc từ 2 Standby", "Đọc từ Replica"],
    ["Chi phí", "Cao", "Cao", "Thấp"],
  ],
};

test("classifyTable recognises compare, need and entity tables", () => {
  assert.equal(classifyTable(["Tiêu chí", "A", "B"]), "compare");
  assert.equal(classifyTable(["Criteria (summary)", "A", "B"]), "compare");
  assert.equal(classifyTable(["Nhu cầu", "Lựa chọn"]), "need");
  assert.equal(classifyTable(["Situation", "What to use?"]), "need");
  assert.equal(classifyTable(["Thành phần", "Ý nghĩa"]), "entity");
});

test("compare tables never produce 'which criterion' questions", () => {
  const questions = questionsFromTable(threeWay, ctx);
  assert.ok(questions.length > 0);
  assert.ok(questions.every(q => q.kind === "column"));
  assert.ok(questions.every(q => threeWay.headers.slice(1).includes(q.answer)));
});

test("columnQuestions skips 50/50 tables, short cells and duplicated cells", () => {
  assert.deepEqual(columnQuestions(compareTable, ctx), [], "only two options");
  const answers = columnQuestions(threeWay, ctx).map(q => `${q.rowLabel}:${q.answer}`);
  assert.ok(answers.includes("Mục đích:Multi-AZ Cluster"));
  assert.ok(!answers.some(a => a.startsWith("Chi phí")), "short / duplicated cells are skipped");
});

test("columnQuestions explains every option for the same criterion", () => {
  const q = columnQuestions(threeWay, ctx).find(x => x.rowLabel === "Mục đích" && x.answer === "Read Replica");
  assert.deepEqual(q.explain.map(e => e.key), threeWay.headers.slice(1));
  assert.equal(q.explain[2].text, "Read Scaling");
});

test("columnQuestions skips cells that spell out their own column", () => {
  const table = { ...threeWay, rows: [["Ví dụ", "RDS Multi-AZ Instance standby", "Two readable standbys", "Cross-region copy"]] };
  assert.deepEqual(columnQuestions(table, ctx).map(q => q.answer), ["Multi-AZ Cluster", "Read Replica"]);
});

const needTable = {
  headers: ["Nhu cầu", "Lựa chọn"],
  rows: [
    ["Boot Disk cho EC2", "EBS gp3"],
    ["Database cần IOPS cao", "EBS io2"],
    ["Nhiều EC2 chạy WordPress dùng chung ảnh", "EFS"],
    ["Nhiều ECS Task cần dùng chung File", "EFS"],
  ],
};

test("needQuestions maps a requirement to a solution with distinct distractors", () => {
  const questions = needQuestions(needTable, ctx);
  assert.equal(questions.length, 4);
  const wp = questions.find(q => q.fields[0].value.includes("WordPress"));
  assert.equal(wp.answer, "EFS");
  assert.deepEqual(wp.pool.sort(), ["EBS gp3", "EBS io2"]);
  assert.equal(wp.explain.find(e => e.key === "EFS").text, "Nhiều EC2 chạy WordPress dùng chung ảnh; Nhiều ECS Task cần dùng chung File");
});

test("needQuestions requires at least three distinct solutions", () => {
  assert.deepEqual(needQuestions({ ...needTable, rows: needTable.rows.slice(2) }, ctx), []);
});

test("entity tables with a 'use when' column yield scenario and fact questions", () => {
  const table = {
    headers: ["Strategy", "Cách bố trí", "Dùng khi"],
    rows: [
      ["Cluster", "Các máy gần nhau trong một AZ", "HPC, Latency thấp, Throughput cao"],
      ["Spread", "Các máy nằm trên Hardware riêng biệt", "Máy quan trọng cần cách ly lỗi phần cứng"],
      ["Partition", "Chia thành các nhóm Rack độc lập", "Kafka, HDFS, Cassandra trên nhiều rack"],
    ],
  };
  const questions = questionsFromTable(table, ctx);
  const scenarios = questions.filter(q => q.kind === "scenario");
  const facts = questions.filter(q => q.kind === "key");
  assert.equal(scenarios.length, 3);
  assert.equal(facts.length, 3);
  assert.ok(scenarios.every(q => q.fields.length === 1 && q.fields[0].label === "Dùng khi"));
  assert.ok(facts.every(q => q.fields.every(f => f.label !== "Dùng khi")));
  assert.match(scenarios[0].explain[0].text, /Dùng khi/);
});

test("keyQuestions drops prompts with too little information", () => {
  const table = { headers: ["Lựa chọn", "Giảm giá", "Giữ Capacity"], rows: [["Regional RI", "Có", "Không"], ["Zonal RI", "Có", "Có"], ["Capacity Reservation", "Không", "Có"]] };
  assert.deepEqual(questionsFromTable(table, ctx), []);
});

test("keyQuestions skips tables whose keys are sentences, not names", () => {
  const table = { headers: ["Mô tả", "Ví dụ"], rows: [
    ["Hỗ trợ đăng nhập SSO.", "SAML 2.0 với IdP doanh nghiệp"],
    ["Đồng bộ người dùng tự động.", "SCIM provisioning từ Okta"],
    ["Xử lý đăng nhập.", "Custom Identity Broker gọi STS"],
  ] };
  assert.deepEqual(questionsFromTable(table, ctx), []);
});

test("tableHint names the compared options for compare tables", () => {
  assert.equal(tableHint(threeWay, "So sánh"), "Multi-AZ Instance vs Multi-AZ Cluster vs Read Replica");
  assert.equal(tableHint(componentTable, "Tổng quan"), "Tổng quan");
});

test("pairsFromSummary keeps labelled bullet points", () => {
  const pairs = pairsFromSummary([{ label: "IAM Policy", text: "Explicit Deny luôn thắng." }, { label: "", text: "x" }]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].key, "IAM Policy");
});

test("buildOptions contains the answer once and at most MAX_CHOICES options", () => {
  const question = { answer: "B", pool: ["A", "C", "D", "E", "b"] };
  const options = buildOptions(question, seeded(7));
  assert.equal(options.length, MAX_CHOICES);
  assert.equal(options.filter(o => o.toLowerCase() === "b").length, 1);
});

test("shuffle returns a permutation without mutating input", () => {
  const input = Object.freeze([1, 2, 3, 4, 5]);
  const out = shuffle(input, seeded(3));
  assert.deepEqual([...out].sort(), [1, 2, 3, 4, 5]);
});
