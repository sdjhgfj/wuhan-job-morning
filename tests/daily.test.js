"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { listing, roleOf, possible } = require("../collector/schools");
const { collect, rowsToJobs } = require("../collector/collect");
const { nextIssue } = require("../collector/run");
global.window = {};
require("../web/model");
const { active, match, blank, day, daily, examMajor } = window.jobModel;
const today = "2026-12-14";
test("跨网站的同名转载优先保留一手入口，不误删不同城市的招聘", () => {
  const { distinctLeads } = require("../collector/schools");
  const a = {
    title: "武汉市青山区公立小学招聘教师简章（转载线索，待核原公告）",
    city: "武汉",
    url: "https://example.org/repost",
  };
  const b = {
    title: "2026年武汉市青山区公立小学招聘教师简章",
    city: "武汉",
    url: "https://example.org/source",
  };
  assert.deepEqual(
    distinctLeads([a, b]).map((l) => l.url),
    [b.url],
  );
  assert.equal(distinctLeads([a, { ...b, city: "南京" }]).length, 2);
  assert.equal(possible("附属学校幼儿教师公开招聘启事"), false);
});
test("访问规则读取超时后会重新请求，避免复用失败结果", async (t) => {
  const { publicFetch } = require("../collector/public");
  let requests = 0;
  t.mock.method(global, "fetch", async (href) => {
    if (href.endsWith("/robots.txt")) {
      if (++requests === 1) throw new DOMException("temporary", "TimeoutError");
      return new Response("User-agent: *\nAllow: /\n");
    }
    return new Response("ok");
  });
  const site = "https://retry.example/jobs";
  await assert.rejects(publicFetch(site), { name: "TimeoutError" });
  assert.equal((await publicFetch(site)).ok, true);
  assert.equal(requests, 2);
});
test("剔除招聘网站导航、高校和笔试通知", () => {
  for (const t of [
    "中小学教师招聘网",
    "大学学院教师招聘",
    "附属小学教师公开招聘笔试通知",
  ])
    assert.equal(possible(t), false);
});
const now = new Date(today + "T08:12:00+08:00");
const src = [
  "武汉测试学校",
  "https://school.example/jobs",
  "教师",
  "school",
  "武汉",
  "private",
];
const parse = (html) => listing(cheerio.load(html), src, today);
const base = {
  date: "2026-12-13",
  jobs: [],
  leads: [],
  notices: {},
  newIds: [],
  publishedAt: "2026-12-13T00:00:00Z",
  cityUpdated: { 武汉: "2026-12-13T00:00:00Z", 南京: null },
};
const state = (city, ok) => ({ city, ok, name: city });
const result = {
  date: today,
  jobs: [],
  leads: [],
  sources: [state("武汉", true), state("武汉", false), state("南京", false)],
};
test("明确学段与学科，区分助教、短期代课与实习", () => {
  for (const text of [
    "小学英语教师",
    "小学部英语老师",
    "英语教师（小学）",
    "小学部：语文、数学、英语",
    "小学招聘英语教师",
    "小学英语教师2人",
  ])
    assert.equal(roleOf(text), "教师", text);
  assert.equal(roleOf("小学英语代课"), "代课或临聘");
  assert.equal(roleOf("小学英语助教"), "助教");
  assert.equal(roleOf("小学英语实习教师"), "实习教师");
  for (const t of [
    "小学数学、初中英语教师",
    "高中英语教师",
    "小学英语教师拟聘名单",
    "小学英语竞赛",
    "小学英语教师招聘已截止",
  ])
    assert.equal(roleOf(t), "", t);
  assert.ok(possible("学校2027年教师招聘公告"));
  assert.equal(possible("高中英语教师招聘公告"), false);
});
test("学校列表扫描完整页，去重并保留未写届别的在招通知", () => {
  const { jobs, leads } = parse(
    '<a href="/a">教师招聘</a>'.repeat(15) +
      '<a href="/x?utm_source=aa">招聘小学英语教师2人</a><a href="/x">招聘小学英语教师2人</a>' +
      '<a href="/y">南京小学英语教师招聘</a><a href="/z">武汉学校教师招聘公告</a>' +
      '<a href="/old">小学英语代课 报名截止2026年12月13日</a>' +
      '<a href="/old2">2025年教师招聘公告</a><a href="/g">小学英语代课 限2026届</a>' +
      "<h4>小学英语助教</h4><h4>小学英语实习教师</h4>",
  );
  assert.equal(jobs.length, 4);
  assert.equal(jobs[0].count, "2");
  assert.equal(jobs[0].intake, null);
  assert.equal(leads.length, 1);
  assert.ok(leads[0].primaryCandidate);
  const profile = { ...blank(), graduation: "2027-07" };
  assert.equal(match(profile, jobs[0]).rank, 1);
  assert.equal(match(profile, jobs[1]).rank, 2);
  assert.equal(match(profile, jobs[1]).summary.title, "毕业届别");
  assert.ok(
    jobs.every((j) => j.city === "武汉" && !j.publicExam && !j.civilExam),
  );
});
test("同一时刻分别计算成功、部分失败、全失败和未运行，跨北京时间零点清空今日数", () => {
  const job = parse('<a href="/x">小学英语教师</a>').jobs[0];
  const issue = nextIssue(base, { ...result, jobs: [job] }, now);
  assert.equal(daily(issue, "武汉", +now).status, "部分来源失败");
  assert.equal(daily(issue, "武汉", +now).count, 1);
  assert.equal(daily(issue, "南京", +now).summary, "今日新增待确认");
  assert.equal(issue.cityUpdated.南京, null);
  assert.equal(
    daily(issue, "武汉", Date.parse("2026-12-14T16:00:00Z")).status,
    "今日尚未更新",
  );
  assert.equal(day(Date.parse("2026-12-14T16:00:00Z")), "2026-12-15");
  const same = nextIssue(issue, { ...result, jobs: [job] }, now);
  assert.deepEqual(same.newIds, [job.id]);
  const none = nextIssue(
    base,
    { ...result, sources: [state("武汉", true)] },
    now,
  );
  assert.equal(daily(none, "武汉", +now).summary, "今日没有新增");
  const stale = nextIssue(
    issue,
    { ...result, sources: [state("武汉", false), state("南京", false)] },
    new Date(+now + 10000),
  );
  assert.equal(stale.publishedAt, issue.publishedAt);
  assert.equal(stale.jobs.length, 1);
  assert.ok(stale.checks.武汉.checkedAt > issue.checks.武汉.checkedAt);
  assert.equal(active({ end: today + "T08:10:00+08:00" }, +now), false);
  assert.equal(active({ cancelled: true }, +now), false);
});
test("机器访问限制只保留入口，学校列表不请求公告正文", async (t) => {
  const calls = [];
  t.mock.method(global, "fetch", async (href) => {
    calls.push(href);
    if (href.endsWith("/robots.txt"))
      return new Response("User-agent: *\nDisallow: /blocked\n");
    return new Response('<a href="/detail">武汉小学英语代课教师招聘</a>');
  });
  const r = await collect(today, base, [
    src,
    [
      "南京测试学校",
      "https://no.example/blocked",
      "教师",
      "school",
      "南京",
      "private",
    ],
  ]);
  assert.equal(r.jobs.length, 1);
  assert.equal(r.sources.find((s) => s.city === "南京").ok, false);
  assert.ok(!calls.some((c) => /detail|blocked/.test(c)));
});
test("同一岗位表按城市、阶段和专业核对，保持事业编与省考约束", () => {
  const rows = [
    [
      "单位",
      "岗位名称",
      "工作地点",
      "研究生专业",
      "招聘对象",
      "编制",
      "招聘人数",
    ],
    ["学校", "小学英语教师", "武汉市", "计算机", "2027届", "事业编制", "1"],
    ["学校", "小学英语教师", "南京市", "小学教育", "2027届", "事业编制", "2"],
  ];
  const p = { ...blank(), master: "小学教育", bachelor: "计算机" };
  for (const category of ["教师", "省考"]) {
    const [wh, nj] = rowsToJobs(rows, {
      city: "武汉",
      title: "事业单位公开招聘",
      source: "https://school.gov.cn/x",
      category,
    });
    assert.equal(wh.city, "武汉");
    assert.equal(nj.city, "南京");
    assert.notEqual(nj.id, wh.id);
    assert.equal(examMajor(p, wh), null);
    assert.equal(examMajor(p, nj), "硕士匹配：小学教育");
    assert.equal(examMajor(null, nj), null);
  }
});
test("分栏招聘、综合通知摘要和关闭标志", () => {
  const r = parse(
    '<div class="zhaopin-item-right-info"><strong>小学：</strong>语文、数学、英语</div>' +
      '<li><a href="/a">武汉学校招聘简章</a><p class="summary">小学英语教师3名</p></li>' +
      '<a href="/b">小学英语教师招聘已结束</a>',
  );
  assert.equal(r.jobs.length, 2);
  assert.equal(r.jobs.find((j) => j.source.endsWith("/a")).count, "3");
  assert.ok(r.ended.has("https://school.example/b"));
  assert.equal(active({ closed: true }), false);
});
