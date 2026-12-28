const fs = require("node:fs");
const path = require("node:path");
const { collect } = require("./collect");
const file = path.join(__dirname, "../web/issue.js");
const prefix = "window.MORNING_ISSUE = ";
const { canonical, roleOf, possible, distinctLeads } = require("./schools");
const cityOf = (item) => item.city || "武汉";
const keyFor = (item) =>
  cityOf(item) + "|" + canonical(item.url || item.source);
function nextIssue(previous, result, now) {
  const stamp = now.toISOString();
  const checks = {},
    cityUpdated = {};
  for (const city of ["武汉", "南京"]) {
    const records = result.sources.filter((s) => cityOf(s) === city);
    const success = records.filter((s) => s.ok).length;
    const partial = records.some((s) => s.partial || !s.ok);
    checks[city] = {
      checkedAt: stamp,
      success,
      total: records.length,
      partial,
    };
    cityUpdated[city] = success
      ? stamp
      : previous.cityUpdated?.[city] ||
        (city === "武汉" && !previous.cityUpdated
          ? previous.publishedAt
          : null);
  }
  // 即使所有网站均无法读取，也发布本次检查状态，保留上期成功时间及数据。
  const any = result.sources.some((s) => s.ok);
  const map = new Map((previous.jobs || []).map((j) => [j.id, j]));
  const known = new Set(map.keys());
  for (const j of result.jobs) if (checks[cityOf(j)]?.success) map.set(j.id, j);
  const structured = new Set(
    [...map.values()]
      .filter((j) => j.primary && !j.listingOnly)
      .map((j) => keyFor(j) + "|" + j.primary),
  );
  const jobs = [...map.values()].filter(
    (j) =>
      !j.listingOnly ||
      known.has(j.id) ||
      !structured.has(keyFor(j) + "|" + j.primary),
  );
  const primary = new Set();
  for (const j of jobs) {
    if (!j.civilExam && !j.primary && j.category !== "省考") {
      const role = roleOf(j.title, j.unit);
      if (role) j.primary = role;
    }
    if (j.primary) primary.add(keyFor(j));
  }
  const today = previous.date === result.date;
  const newIds = new Set(today ? previous.newIds || [] : []);
  for (const j of jobs) if (!known.has(j.id)) newIds.add(j.id);
  const oldLeads = new Map((previous.leads || []).map((l) => [keyFor(l), l]));
  const retained = new Map();
  for (const [key, l] of oldLeads) {
    const city = cityOf(l);
    const record = result.sources.find(
      (s) => s.name === l.sourceName && cityOf(s) === city,
    );
    if (record?.closedUrls?.includes(canonical(l.url))) continue;
    if (
      !checks[city]?.success ||
      !record?.ok ||
      record.partial ||
      l.primaryCandidate ||
      l.end
    )
      retained.set(key, l);
  }
  for (const l of result.leads) {
    if (!checks[cityOf(l)]?.success) continue;
    const key = keyFor(l);
    const prior = oldLeads.get(key);
    if (retained.get(key)?.primaryCandidate && !l.primaryCandidate) continue;
    retained.set(key, {
      ...prior,
      ...l,
      end: l.end || prior?.end || "",
      firstSeen: prior ? prior.firstSeen || previous.date : result.date,
      lastSeen: result.date,
    });
  }
  const leads = [];
  for (const [key, l] of retained) {
    if (l.end && Date.parse(l.end) < now.getTime()) continue;
    if (/招聘网$|招聘平台$|人才网$|招聘系统$/.test(l.title)) continue;
    if (l.primaryCandidate && !possible(l.title) && !roleOf(l.title))
      l.primaryCandidate = false;
    if (
      !l.primaryCandidate &&
      l.school &&
      possible(l.title) &&
      /招聘|招考|选聘/.test(l.title)
    )
      l.primaryCandidate = true;
    if (l.primaryCandidate && primary.has(key)) continue;
    leads.push(l);
  }
  const sources = result.sources.map(({ closedUrls, ...s }) => s);
  return {
    ...result,
    sources,
    checks,
    cityUpdated,
    jobs,
    leads: distinctLeads(leads),
    newIds: [...newIds],
    notices: any ? result.notices : previous.notices,
    publishedAt: any ? stamp : previous.publishedAt || null,
  };
}
async function run() {
  const raw = fs.readFileSync(file, "utf8").trim();
  if (!raw.startsWith(prefix)) throw Error("上一期数据格式有误");
  const previous = JSON.parse(raw.slice(prefix.length, -1));
  const day = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  const result = await collect(day, previous);
  console.table(result.sources);
  const issue = nextIssue(previous, result, new Date());
  console.table(issue.checks);
  if (!result.sources.some((s) => s.ok))
    console.warn(
      "::warning::全部来源读取失败，仅更新检查状态，保留上一期岗位及更新时间",
    );
  fs.writeFileSync(file + ".tmp", prefix + JSON.stringify(issue) + ";\n");
  fs.renameSync(file + ".tmp", file);
  console.log(
    issue.publishedAt,
    "岗位",
    issue.jobs.length,
    "本期新增",
    issue.newIds.length,
    "待核公告",
    issue.leads.length,
  );
}
if (require.main === module)
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
module.exports = { nextIssue };
