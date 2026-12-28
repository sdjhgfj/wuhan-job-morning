"use strict";
const {
  examMajor,
  blank,
  match,
  levels,
  categories,
  districts,
  deadline,
  day,
} = window.jobModel;
const issue = window.MORNING_ISSUE;
const main = document.querySelector("#app");
const escapes = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const e = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => escapes[c]);
function url(value) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
}
function link(value, label) {
  const href = url(value);
  return href
    ? '<a target="_blank" rel="noopener noreferrer" href="' +
        e(href) +
        '">' +
        e(label) +
        "</a>"
    : "";
}
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("wh-morning:" + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function store(key, value) {
  localStorage.setItem("wh-morning:" + key, JSON.stringify(value));
}
let profile = read("profile", null),
  marks = read("marks", {}),
  tab = "全部",
  draft = null;
function say(s) {
  const el = document.querySelector("#message");
  el.textContent = s;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => (el.textContent = ""), 3200);
}
const badge = (s, n = 0) => '<span class="pill r' + n + '">' + e(s) + "</span>";
const fact = (k, v) =>
  "<div><span>" + e(k) + "</span>" + e(v || "待公布") + "</div>";
const route = (j) => "#job/" + encodeURIComponent(j.id);
const back = '<a class="back" href="#">← 返回早报</a>';
function dateText(value) {
  return value
    ? new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(value))
    : issue.date + "（初始快照）";
}
function facts(j) {
  return (
    '<div class="facts">' +
    fact("工作地点", j.location) +
    fact("公告发布日期", j.publishedDate) +
    fact("接受届别", j.intake ? j.intake + "届" : "未明确，需核实") +
    fact("招聘人数", j.count ? j.count + " 人" : "本岗位人数未公布") +
    fact("用工性质", j.nature) +
    fact(
      "报名截止 · 北京时间",
      j.end ? deadline(j.end) : "未明确，请核实是否在招",
    ) +
    "</div>"
  );
}
function card(j) {
  const m = match(profile, j);
  return (
    '<article class="card"><div class="heading"><small>' +
    e(
      j.primary
        ? [j.schoolType, "小学英语", j.primary].filter(Boolean).join(" · ")
        : j.category,
    ) +
    "</small>" +
    (issue.date === day() && issue.newIds?.includes(j.id)
      ? badge("今日新增")
      : "") +
    badge(m.label, m.rank) +
    '</div><h3><a href="' +
    route(j) +
    '">' +
    e(j.title) +
    "</a></h3><p>" +
    e(j.unit) +
    "</p>" +
    facts(j) +
    (marks[j.id]?.applied && j.update ? "<p>" + e(j.update) + "</p>" : "") +
    '<p class="summary"><b>' +
    e(m.summary.title) +
    "</b>　" +
    e(m.summary.requirement) +
    (m.rank === 2 ? " · 我的档案 " + e(m.summary.mine) : "") +
    "</p>" +
    (j.listingOnly
      ? '<p class="muted">' +
        e(
          j.manualListing
            ? "来自学校公开招聘栏目，本次自动检查未能确认，请点开核对是否仍在招"
            : j.lastSeen && j.lastSeen !== day()
              ? "上次发现于 " + j.lastSeen + "，请确认是否仍在招"
              : "仅据公开列表整理，具体要求以发布方为准",
        ) +
        "</p>"
      : "") +
    (j.primary
      ? link(j.source, j.inline ? "查看学校招聘栏目 ↗" : "查看招聘原文 ↗") +
        "　"
      : "") +
    '<a href="' +
    route(j) +
    '">查看岗位与资格对比 →</a></article>'
  );
}
// The Beijing calendar week ends at the following Monday 00:00 (UTC+8).
function endOfBeijingWeek(now) {
  const local = new Date(now + 8 * 3600000);
  local.setUTCHours(0, 0, 0, 0);
  const daysUntilMonday = (8 - local.getUTCDay()) % 7 || 7;
  local.setUTCDate(local.getUTCDate() + daysUntilMonday);
  return local.getTime() - 8 * 3600000;
}
function group(j) {
  if (marks[j.id]?.applied && j.update) return "已报名岗位进展";
  if (!window.jobModel.active(j)) return "已截止或取消";
  if (!j.location || /待确认/.test(j.location)) return "工作地点待确认";
  if (Date.parse(j.end) < endOfBeijingWeek(Date.now())) return "本周截止";
  if (issue.date === day() && issue.newIds?.includes(j.id)) return "今日新增";
  return "其他在招岗位";
}
function isSchool(job) {
  return (
    job.school ??
    (job.category === "教师" &&
      /小学|附小|初中|高中|中学|附中|教育系统/.test(job.title + job.unit))
  );
}
function schoolPriority(job) {
  return /英语/.test(job.title) &&
    /小学|初中/.test(job.title + (job.rules?.cert?.level || ""))
    ? 0
    : 1;
}
let city = read("city", "武汉") === "南京" ? "南京" : "武汉";
const cityOf = (item) => item.city || "武汉";
const nanjingDistricts = [
  "南京全市",
  "玄武区",
  "秦淮区",
  "建邺区",
  "鼓楼区",
  "浦口区",
  "栖霞区",
  "雨花台区",
  "江宁区",
  "六合区",
  "溧水区",
  "高淳区",
  "江北新区",
];
function dashboard() {
  const d = window.jobModel.daily(issue, city);
  const checked = d.check?.checkedAt;
  return (
    '<section class="hero daily"><div class="heading"><h1>小陈求职早报</h1><small>每天 07:15 计划检查 · 北京时间</small></div>' +
    '<div class="city-line"><div class="tabs">' +
    ["武汉", "南京"]
      .map(
        (c) =>
          '<button data-city="' +
          c +
          '" aria-pressed="' +
          (c === city) +
          '" class="' +
          (c === city ? "active" : "") +
          '">' +
          c +
          "</button>",
      )
      .join("") +
    "</div>" +
    badge(
      d.status,
      d.fresh ? (d.check.partial ? 1 : 0) : d.check?.success === 0 ? 2 : 1,
    ) +
    "</div>" +
    '<div class="check-line"><b>' +
    e(d.summary) +
    "</b>" +
    (d.check
      ? '<a href="#sources" id="coverage">已读取 ' +
        d.check.success +
        " / " +
        d.check.total +
        " 个来源</a>"
      : "") +
    "</div>" +
    '<div class="check-line date"><small>最近检查　' +
    e(checked ? dateText(checked) : "暂无记录") +
    "</small>" +
    "<small>最近成功更新　" +
    e(d.updated ? dateText(d.updated) : "暂无成功记录") +
    "</small></div></section>"
  );
}
function primaryGroup(j) {
  const m = match(profile, j);
  if (m.rank === 2) return "已知条件不符";
  if (
    !profile ||
    !j.intake ||
    !j.cityConfirmed ||
    !j.end ||
    (m.rank === 1 && !m.rows.some((r) => r.rank === 0))
  )
    return "需要核实条件";
  return "优先查看";
}
function candidatesPanel(leads) {
  const options = leads.filter((l) => l.primaryCandidate);
  const sources = issue.sources.filter(
    (s) => cityOf(s) === city && s.school && (s.schoolType || !s.ok),
  );
  return (
    (options.length
      ? '<section class="section"><h2>可能包含小学英语的招聘公告 <small>' +
        options.length +
        '</small></h2><p class="muted">这些公告还需核对学科或工作地点。</p><div class="panel">' +
        options
          .map(
            (l) =>
              '<div class="source">' +
              link(l.url, l.title) +
              "<br><small>" +
              e(
                [
                  l.sourceName,
                  l.publishedDate,
                  l.end ? "报名截止 " + deadline(l.end) : "",
                  l.note,
                ]
                  .filter(Boolean)
                  .join(" · "),
              ) +
              "</small></div>",
          )
          .join("") +
        "</div></section>"
      : "") +
    (sources.length
      ? '<details open><summary>学校招聘与人工查看入口</summary><p class="muted">仅供自行查询，入口数量不计入在招岗位。</p>' +
        sources
          .map(
            (s) =>
              '<p class="source">' +
              link(s.url, s.name) +
              "　<small>" +
              e(s.ok ? "公开招聘栏目" : s.status) +
              "</small></p>",
          )
          .join("") +
        "</details>"
      : "")
  );
}
function feed() {
  const primaryTab = tab === "小学英语";
  const cityJobs = issue.jobs.filter((j) => cityOf(j) === city);
  const preferredDistrict =
    city === "南京" ? profile?.nanjingDistrict : profile?.district;
  let rows = cityJobs.filter((j) => {
    if (primaryTab) return !!j.primary && window.jobModel.active(j);
    if (j.primary && (tab === "全部" || tab === "中小学招聘"))
      return window.jobModel.active(j) || (marks[j.id]?.applied && j.update);
    if (
      (tab === "事业编考试" || tab === "省考") &&
      (j.listingOnly ||
        j.primaryOnly ||
        !j.cityConfirmed ||
        j.intake !== 2027 ||
        !(j.publishedDate >= "2026-01-01") ||
        !Number.isFinite(Date.parse(j.end)) ||
        !window.jobModel.active(j))
    )
      return false;
    if (
      tab !== "收藏" &&
      tab !== "已报名" &&
      !(marks[j.id]?.applied && j.update) &&
      (!(j.publishedDate >= "2026-01-01") ||
        j.intake !== 2027 ||
        !j.cityConfirmed)
    )
      return false;
    if (tab === "事业编考试" || tab === "省考") {
      const rule = tab === "省考" ? j.civilExam : j.publicExam;
      return (
        group(j) !== "已截止或取消" && Boolean(rule && examMajor(profile, j))
      );
    }
    if (tab === "中小学招聘" && !isSchool(j)) return false;
    if (tab === "收藏") return marks[j.id]?.saved;
    if (tab === "已报名") return marks[j.id]?.applied;
    if (marks[j.id]?.applied && j.update) return true;
    return (
      group(j) !== "已截止或取消" &&
      (!profile ||
        (profile.categories.includes(j.category) &&
          (!j.district ||
            !preferredDistrict ||
            preferredDistrict.endsWith("全市") ||
            preferredDistrict === j.district)))
    );
  });
  rows.sort(
    (a, b) =>
      (tab === "中小学招聘"
        ? Number(!!b.primary) - Number(!!a.primary) ||
          schoolPriority(a) - schoolPriority(b)
        : 0) ||
      match(profile, a).rank - match(profile, b).rank ||
      (primaryTab
        ? Number(!b.intake || b.intake === 2027) -
            Number(!a.intake || a.intake === 2027) ||
          Number(b.intake === 2027) - Number(a.intake === 2027)
        : 0) ||
      String(a.end || "9999").localeCompare(String(b.end || "9999")),
  );
  const groups = primaryTab
    ? ["优先查看", "需要核实条件", "已知条件不符"]
    : [
        "已报名岗位进展",
        "本周截止",
        "今日新增",
        "其他在招岗位",
        "工作地点待确认",
        "已截止或取消",
      ];
  const leads = [
    ...new Map(
      (issue.leads || [])
        .filter((l) => cityOf(l) === city && window.jobModel.active(l))
        .filter(
          (l) =>
            (tab !== "省考" || l.civil || /公务员/.test(l.title)) &&
            (tab !== "中小学招聘" ||
              l.school ||
              /小学|初中|高中|中学|教师招聘|教育系统/.test(l.title)),
        )
        .map((l) => [l.url, l]),
    ).values(),
  ];
  main.innerHTML =
    dashboard() +
    '<div class="tabs categories">' +
    ["全部", "小学英语", "中小学招聘", "事业编考试", "省考", "收藏", "已报名"]
      .map(
        (t) =>
          '<button data-tab="' +
          t +
          '" class="' +
          (t === tab ? "active" : "") +
          '">' +
          t +
          "</button>",
      )
      .join("") +
    "</div>" +
    (primaryTab
      ? '<p class="focus-note">公办、民办和代课岗位均展示。按你的档案排序，届别或条件不符的也保留。</p>'
      : "") +
    groups
      .map((g) => {
        const jobs = rows.filter(
          (j) => (primaryTab ? primaryGroup(j) : group(j)) === g,
        );
        return jobs.length
          ? '<section class="section"><h2>' +
              g +
              " <small>" +
              jobs.length +
              "</small></h2>" +
              jobs
                .map(
                  (job) =>
                    card(job) +
                    (tab === "事业编考试" || tab === "省考"
                      ? '<p class="summary">' +
                        e(examMajor(profile, job)) +
                        "　" +
                        link(
                          (job.publicExam || job.civilExam).table,
                          "官方职位表",
                        ) +
                        (job.civilExam
                          ? "　" +
                            link(job.source, "官方公告") +
                            "<br>" +
                            e(
                              (job.conditions || []).join("；") ||
                                "户籍、生源、基层经历、政治面貌等条件见原公告",
                            )
                          : "") +
                        "</p>"
                      : ""),
                )
                .join("") +
              "</section>"
          : "";
      })
      .join("") +
    (rows.length
      ? ""
      : '<p class="panel">' +
        (primaryTab
          ? "暂未读到明确写有小学英语的在招通知，可查看下方的综合公告和学校入口。"
          : tab === "事业编考试"
            ? "本期暂无专业条件已确认的事业编岗位。"
            : tab === "省考"
              ? "本期暂无可确认符合专业和届别条件的省考职位。"
              : "当前列表暂无岗位。") +
        "</p>") +
    (tab === "省考"
      ? '<p class="panel">' +
        (city === "武汉"
          ? link(
              "https://rst.hubei.gov.cn/hbrsksw/zlplks/jglyks/",
              "湖北省公务员考试官方入口",
            )
          : link(
              "https://jshrss.jiangsu.gov.cn/art/2026/10/30/art_93730_11852195.html",
              "江苏省2027年度省考公告（报名已结束）",
            ) +
            "　" +
            link(
              "https://zzb.nanjing.gov.cn/gwygz/202610/t20261030_6029496.html",
              "南京市2027年度省考简章（报名已结束）",
            )) +
        "</p>"
      : "") +
    (primaryTab
      ? candidatesPanel(leads)
      : "<details><summary>待核公告 · " +
        leads.length +
        "</summary>" +
        leads
          .map((l) => '<p class="source">' + link(l.url, l.title) + "</p>")
          .join("") +
        "</details>") +
    "<details id='sources'><summary>来源核验记录</summary>" +
    issue.sources
      .filter((source) => cityOf(source) === city)
      .map(
        (s) =>
          '<p class="source"><b>' +
          (link(s.url, s.name) || e(s.name)) +
          "</b>　" +
          e(s.status) +
          " <small>" +
          e(s.time ? "上次成功 " + s.time : "暂无成功记录") +
          "</small></p>",
      )
      .join("") +
    "</details>";
}
function detail(id) {
  const j = issue.jobs.find((item) => item.id === id);
  if (!j) {
    main.innerHTML = back + "<p>本期未找到该岗位。</p>";
    return;
  }
  const m = match(profile, j),
    mark = marks[id] || {},
    notice = issue.notices?.[j.source];
  main.innerHTML =
    back +
    '<section class="hero"><small>' +
    e(j.category) +
    "</small><h1>" +
    e(j.title) +
    "</h1><p>" +
    e(j.unit) +
    "</p></section>" +
    facts(j) +
    '<div class="facts">' +
    fact("岗位代码", j.code) +
    fact("开始报名", j.start) +
    '</div><div class="actions"><button data-mark="saved">' +
    (mark.saved ? "取消收藏" : "收藏") +
    '</button><button data-mark="applied">' +
    (mark.applied ? "撤销已报名" : "标记已报名") +
    '</button><button id="share">分享岗位</button>' +
    link(j.apply, "报名入口") +
    "</div>" +
    (j.update
      ? '<section class="panel"><h2>最新进展</h2><p>' +
        e(j.update) +
        "</p>" +
        fact(
          "时间、地点及入围条件",
          j.examInfo || "请查看进展公告确认本人是否入围",
        ) +
        link(j.updateUrl, "查看进展公告") +
        "</section>"
      : "") +
    '<div class="heading"><h2>我的档案与岗位要求</h2><a href="#profile">编辑档案</a></div>' +
    m.rows
      .map(
        (r) =>
          '<article class="card"><div class="heading"><b>' +
          e(r.title) +
          "</b>" +
          badge(r.status, r.rank) +
          '</div><div class="pair">' +
          fact("我的档案", r.mine) +
          fact("岗位要求", r.requirement) +
          "</div>" +
          (r.note && r.rank ? "<small>" + e(r.note) + "</small>" : "") +
          "</article>",
      )
      .join("") +
    '<details id="notice"><summary>查看公告原文</summary><p>' +
    link(j.source, "前往发布网站") +
    "</p>" +
    (notice
      ? '<div class="notice"></div>'
      : "<p>本期未收录正文，可前往发布网站阅读。</p>") +
    (j.attachments || [])
      .map((a) => "<p>" + link(a.url, a.name) + "</p>")
      .join("") +
    "</details>";
  if (notice) {
    const box = main.querySelector(".notice");
    const doc = new DOMParser().parseFromString(notice.html, "text/html");
    function safe(node) {
      if (node.nodeType === 3) return document.createTextNode(node.textContent);
      const allowed =
        "P DIV SPAN BR STRONG B EM I H1 H2 H3 H4 H5 UL OL LI TABLE THEAD TBODY TR TH TD BLOCKQUOTE".split(
          " ",
        );
      if (!allowed.includes(node.nodeName)) return document.createTextNode("");
      const el = document.createElement(node.nodeName.toLowerCase());
      for (const key of ["rowspan", "colspan"])
        if (/^[1-9][0-9]?$/.test(node.getAttribute(key) || ""))
          el.setAttribute(key, node.getAttribute(key));
      el.append(...Array.from(node.childNodes, safe));
      return el;
    }
    box.append(...Array.from(doc.body.childNodes, safe));
  }
}
const fields = {
  school: "毕业院校",
  degree: "学历",
  graduation: "预计毕业年月",
  bachelor: "本科专业",
  bachelorCode: "本科专业代码（选填）",
  master: "硕士专业",
  masterCode: "硕士专业代码（选填）",
  direction: "研究方向",
  english: "英语证书",
  score: "英语成绩",
  mandarin: "普通话等级",
  district: "武汉意向区",
  nanjingDistrict: "南京意向区",
};
const options = (list, value) =>
  list
    .map(
      (v) =>
        "<option " + (v === value ? "selected" : "") + ">" + e(v) + "</option>",
    )
    .join("");
function validate(raw) {
  if (
    !raw ||
    typeof raw !== "object" ||
    !Array.isArray(raw.certs) ||
    !Array.isArray(raw.categories)
  )
    throw Error("请选择求职档案 JSON 文件");
  const p = blank();
  for (const k of Object.keys(fields)) {
    if (raw[k] != null && typeof raw[k] !== "string")
      throw Error("档案字段格式有误");
    p[k] = raw[k] ?? p[k];
  }
  p.categories = raw.categories.filter((c) => categories.includes(c));
  p.certs = raw.certs.map((c) => {
    if (
      !c ||
      !levels.includes(c.level) ||
      typeof c.subject !== "string" ||
      typeof c.status !== "string"
    )
      throw Error("教资记录格式有误");
    return { level: c.level, subject: c.subject, status: c.status };
  });
  return p;
}
function form() {
  if (!draft) draft = structuredClone(profile || blank());
  const select = {
    degree: ["", "本科", "硕士研究生", "博士研究生"],
    district: districts,
    nanjingDistrict: nanjingDistricts,
    mandarin: ["", "三乙", "三甲", "二乙", "二甲", "一乙", "一甲"],
  };
  main.innerHTML =
    back +
    '<section class="hero"><h1>我的求职档案</h1><p>档案和报名记录保存在当前浏览器。首次使用可导入私人档案。</p></section><form id="profileform"><div class="panel"><label>导入档案 JSON<input type="file" id="import" accept=".json,application/json"></label></div><div class="panel formgrid">' +
    Object.entries(fields)
      .map(
        ([k, v]) =>
          "<label><span>" +
          v +
          "</span>" +
          (select[k]
            ? '<select name="' +
              k +
              '">' +
              options(select[k], draft[k]) +
              "</select>"
            : '<input name="' +
              k +
              '" type="' +
              (k === "graduation"
                ? "month"
                : k === "score"
                  ? "number"
                  : "text") +
              '" value="' +
              e(draft[k]) +
              '">') +
          "</label>",
      )
      .join("") +
    '</div><div class="panel"><h2>教师资格证</h2>' +
    draft.certs
      .map(
        (c, i) =>
          '<div class="cert"><select aria-label="学段" data-cert="' +
          i +
          '" data-key="level">' +
          options(levels, c.level) +
          '</select><input aria-label="教资学科" required data-cert="' +
          i +
          '" data-key="subject" value="' +
          e(c.subject) +
          '"><select aria-label="证书状态" data-cert="' +
          i +
          '" data-key="status">' +
          options(["已取得", "待面试", "待认定", "备考中"], c.status) +
          '</select><button type="button" data-remove="' +
          i +
          '">删除</button></div>',
      )
      .join("") +
    '<button type="button" id="add">添加教资</button></div><div class="panel"><h2>岗位类别</h2>' +
    categories
      .map(
        (c) =>
          '<label><input type="checkbox" name="category" value="' +
          c +
          '" ' +
          (draft.categories.includes(c) ? "checked" : "") +
          "> " +
          c +
          "　</label>",
      )
      .join("") +
    '</div><div class="actions"><button class="solid">保存档案</button><a href="#">取消</a></div></form>';
}
function render() {
  const hash = location.hash.slice(1);
  if (hash === "profile") form();
  else {
    draft = null;
    if (hash.startsWith("job/")) detail(decodeURIComponent(hash.slice(4)));
    else feed();
  }
}
main.addEventListener("input", (event) => {
  const t = event.target;
  if (!draft) return;
  if (t.dataset.cert !== undefined)
    draft.certs[t.dataset.cert][t.dataset.key] = t.value;
  else if (t.name === "category")
    draft.categories = Array.from(
      main.querySelectorAll("[name=category]:checked"),
      (x) => x.value,
    );
  else if (Object.hasOwn(fields, t.name)) draft[t.name] = t.value;
});
main.addEventListener("change", async (event) => {
  if (event.target.id !== "import") return;
  const file = event.target.files[0];
  if (!file) return;
  try {
    draft = validate(JSON.parse(await file.text()));
    form();
    say("档案已载入，请保存");
  } catch (err) {
    say(err.message);
  }
});
main.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const next = validate(draft);
    store("profile", next);
    profile = next;
    location.hash = "";
    say("已保存并重新匹配");
  } catch (err) {
    say(err.message);
  }
});
main.addEventListener("click", async (event) => {
  if (event.target.closest("#coverage")) {
    event.preventDefault();
    const panel = document.querySelector("#sources");
    panel.open = true;
    panel.scrollIntoView();
    return;
  }
  const t = event.target.closest("button");
  if (!t) return;
  if (t.dataset.city) {
    city = t.dataset.city;
    try {
      store("city", city);
    } catch {}
    feed();
  }
  if (t.dataset.tab) {
    tab = t.dataset.tab;
    feed();
  }
  if (t.dataset.remove !== undefined) {
    draft.certs.splice(Number(t.dataset.remove), 1);
    form();
  }
  if (t.id === "add") {
    draft.certs.push({ level: "小学", subject: "", status: "备考中" });
    form();
  }
  if (t.dataset.mark) {
    const id = decodeURIComponent(location.hash.slice(5)),
      m = { ...marks[id] };
    m[t.dataset.mark] = !m[t.dataset.mark];
    const next = { ...marks, [id]: m };
    try {
      store("marks", next);
      marks = next;
      detail(id);
    } catch {
      say("浏览器存储不可用");
    }
  }
  if (t.id === "share") {
    if (location.protocol === "file:") return say("上线后可分享固定岗位网址");
    try {
      await navigator.clipboard.writeText(location.href);
      say("岗位链接已复制");
    } catch {
      prompt("复制岗位链接", location.href);
    }
  }
});
document.querySelector("#calendar").onclick = () => {
  const now = Date.now();
  const next = new Date(now);
  next.setUTCHours(0, 0, 0, 0);
  next.setUTCDate(next.getUTCDate() + ((8 - next.getUTCDay()) % 7));
  if (+next <= now) next.setUTCDate(next.getUTCDate() + 7);
  const stamp = (d) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const base = location.href.split("#")[0],
    remote = /^https?:/.test(base);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Wuhan Morning//CN",
    "BEGIN:VEVENT",
    "UID:wuhan-job-morning-monday-0800@weekly",
    "DTSTAMP:" + stamp(new Date()),
    "DTSTART:" + stamp(next),
    "DURATION:PT5M",
    "RRULE:FREQ=WEEKLY;BYDAY=MO",
    "SUMMARY:查看小陈求职早报",
    ...(remote
      ? ["URL:" + base, "DESCRIPTION:打开本期早报 " + base]
      : ["DESCRIPTION:打开小陈求职早报"]),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:PT0M",
    "DESCRIPTION:查看本期岗位",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ];
  const object = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = object;
  a.download = "小陈求职早报-周一8点.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(object), 1000);
  say("请导入周一提醒；已添加每日提醒的用户请删除旧的重复事件");
};
window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
});
render();
