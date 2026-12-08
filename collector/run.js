const fs = require("node:fs");
const path = require("node:path");
const { collect } = require("./collect");
const file = path.join(__dirname, "../web/issue.js");
const prefix = "window.MORNING_ISSUE = ";
function nextIssue(previous, result, now) {
  if (!result.sources.some((source) => source.ok)) return null;
  const ids = new Set(previous.jobs.map((job) => job.id));
  const newIds = result.jobs
    .filter((job) => !ids.has(job.id))
    .map((job) => job.id);
  const sameDay = previous.date === result.date ? previous.newIds || [] : [];
  return {
    ...result,
    cityUpdated: Object.fromEntries(
      ["武汉", "南京"].map((city) => [
        city,
        result.sources.some((s) => s.ok && (s.city || "武汉") === city)
          ? now.toISOString()
          : previous.cityUpdated?.[city] ||
            (city === "武汉" ? previous.publishedAt : null),
      ]),
    ),
    leads: [
      ...result.leads,
      ...["武汉", "南京"]
        .filter(
          (city) =>
            !result.sources.some((s) => s.ok && (s.city || "武汉") === city),
        )
        .flatMap((city) =>
          (previous.leads || []).filter((l) => (l.city || "武汉") === city),
        ),
    ],
    publishedAt: now.toISOString(),
    newIds: [...new Set([...sameDay, ...newIds])],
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
  if (!issue) throw Error("全部来源均未成功核验，保留上一期及其更新时间");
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
