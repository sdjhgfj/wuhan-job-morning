// Only convert explicit single-value thresholds. Keep ambiguous clauses for review.
function requirements(get, evidence) {
  const r = { verify: evidence + "。请核对原公告通用条件。" };
  for (const [key, re] of [
    ["bachelor", /^本科专业(?:要求)?$/],
    ["master", /^(?:硕士|研究生)专业(?:要求)?$/],
  ]) {
    const s = get(re);
    if (s && !/不限|相关|相近|类|等|方向|或|\d/.test(s))
      r[key] = s
        .split(/[、，,；;]/)
        .map((x) => x.trim())
        .filter(Boolean);
  }
  const year = get(/毕业届别|毕业年份/);
  if (/^20\d{2}届?$/.test(year)) r.year = Number(year.slice(0, 4));
  const degree = get(/^学历(?:要求)?$/);
  if (/硕士|研究生/.test(degree) && !/本科|博士/.test(degree))
    r.degree = "硕士研究生";
  const cert = get(/^教师资格(?:证)?(?:要求)?$/),
    stage = cert.match(/小学|初中|高中|高级中学|初级中学/);
  if (stage && cert.includes("英语"))
    r.cert = {
      level: { 高级中学: "高中", 初级中学: "初中" }[stage[0]] || stage[0],
      subject: "英语",
      flexible: /原则|可在|入职前/.test(cert),
      by: cert.match(/\d{4}年\d+月\d+日前/)?.[0] || "",
    };
  const mandarin = get(/普通话/)
    .replace("级", "")
    .replace("等", "")
    .match(/一甲|一乙|二甲|二乙|三甲|三乙/);
  if (mandarin) r.mandarin = mandarin[0];
  const eng = get(/外语|英语/);
  if (/英语六级|CET-?6/i.test(eng) && !/或/.test(eng)) {
    r.english = "英语六级";
    const score = eng.match(/(\d{3})分/);
    if (score) r.score = Number(score[1]);
  }
  const start = get(/全职到岗|全职入职/).match(
    /(20\d{2})[-年](\d{1,2})[-月](\d{1,2})/,
  );
  if (start)
    r.fullTimeBy = [
      start[1],
      start[2].padStart(2, "0"),
      start[3].padStart(2, "0"),
    ].join("-");
  return r;
}
module.exports = requirements;
