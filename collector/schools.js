"use strict";
// 只读公开栏目上的岗位标题、卡片摘要、日期和链接，不跟随公告链接。
const crypto = require("node:crypto");
const idFor = (s) =>
  crypto.createHash("sha256").update(s).digest("hex").slice(0, 28);
const tidy = (s) =>
  String(s || "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();
const closed =
  /岗位取消|取消招聘|取消该岗位|报名结束|已截止|已结束|已招满|停止招聘|停止报名|已关闭/;
const progress =
  /拟聘|体检|成绩|入围|名单|复审|(?:笔试|面试)(?:安排|公告|通知|时间|地点|须知)|招聘结果|录用公示|取消|报名结束|已截止|已结束|已招满|停止招聘|停止报名|已关闭/;
const hiring =
  /招聘|招募|诚聘|急聘|急招|招教|选聘|聘请|招录|代课|临聘|顶岗|招考|招贤|储备教师|加入我们|join\s*us/i;
const stages = /小学|附小|初中|中学|高中|幼儿园|中职|学前/;
const unrelated =
  /幼儿园|学前|初中|初级中学|高级中学|高中|中职|高校|大学英语|招生简章|培训机构|考研|竞赛|教材|教研活动|培训通知|教资考试/;
const subject =
  /数学|语文|物理|化学|生物|历史|政治|信息科技|科学|体育|美术|音乐|道德与法治/;
function roleOf(text, unit = "") {
  const t = tidy(text).replace(/\s/g, "");
  if (
    progress.test(t) ||
    /英语培训|小学英语教材|小学英语教研活动|英语竞赛|招生简章/.test(t)
  )
    return "";
  const parts = t.split(
    /[。；;\n|]|(?=初中|高中|幼儿园|学前|初级中学|高级中学|中职)/,
  );
  const hit = parts.find(
    (p) =>
      !unrelated.test(p) &&
      !/不招.*英语|英语不招|英语已满/.test(p) &&
      (/小学(?:部|段|学段|组)?(?:[一二三四五六1-6至年级\-]{2,8})?(?:双语|代课|兼职|专职|实习|临聘|短期|全职|教辅|学科|老师|教师|招聘|诚聘|急招|招聘岗位|岗位|[:(、,\/\-]){0,6}英语/.test(
        p,
      ) ||
        /英语(?:学科|教师|老师|师资|代课|实习|助教|岗位|岗|专职|兼职|双语|[(\-\/:]){0,5}小学/.test(
          p,
        ) ||
        /(?:小学部?|附小).{0,12}(?:招聘|诚聘|急聘|选聘|招募|招|聘).{0,5}英语(?:老师|教师|助教|代课|实习)/.test(
          p,
        ) ||
        /小学(?:部|学段)?[:(]?(?:语文|数学|体育|美术|科学|音乐|信息科技|[、,\/]){1,18}英语/.test(
          p,
        ) ||
        /(?:primary|elementary)(?:school)?english(?:teacher|assistant)/i.test(
          p,
        ) ||
        (/小学$|附小$/.test(unit) &&
          !stages.test(t) &&
          /英语(?:教师|老师|助教|代课)/.test(p))),
  );
  if (!hit) return "";
  if (/助教|教学助理|assistant/i.test(hit)) return "助教";
  if (/实习|顶岗实习/.test(hit)) return "实习教师";
  if (/代课|代岗|顶岗|短期|临聘|临时/.test(hit)) return "代课或临聘";
  return "教师";
}
function possible(text) {
  const t = tidy(text);
  if (/幼儿教师|幼教|幼师|早教/.test(t) && !/小学|附小/.test(t)) return false;
  if (/招聘网$|人才网$|招聘平台$|招聘系统$/.test(t)) return false;
  if (/大学|学院|高职|高等专科/.test(t) && !/附属|附小|小学|义务教育/.test(t))
    return false;
  if (
    progress.test(t) ||
    /保安|食堂|校医|保洁|招生简章|财务人员|教辅人员|幼儿园专场|培训机构/.test(t)
  )
    return false;
  if (!/小学|附小|教育局|教育系统|义务教育|九年一贯|学校|教师|师资/.test(t))
    return false;
  if (
    !/小学|教育局|教育系统|全学段|各学段/.test(t) &&
    (unrelated.test(t) || /中学|附中/.test(t))
  )
    return false;
  if (/小学.{0,4}(?:数学|语文|体育|美术|音乐).{0,8}(?:初中|高中)英语/.test(t))
    return false;
  return !subject.test(t) || /各学科|多学科|全学科|等学科|多个岗位/.test(t);
}
function dateOf(text) {
  const m = tidy(text).match(
    /(20\d\d)[年.\/-](\d{1,2})[月.\/-](\d{1,2})|(?:^|\s)(\d{2})\s*(20\d\d)-(\d\d)\b/,
  );
  if (!m) return "";
  const date = [m[1] || m[5], m[2] || m[6], m[3] || m[4]]
    .map((x) => x.padStart(2, "0"))
    .join("-");
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date)
    ? date
    : "";
}
function deadlineOf(text) {
  const m = tidy(text).match(
    /(?:报名截止(?:时间)?|报名时间截止|简历投递截止|截止至|截止日期|截止时间|截止)[:\s至为]*(20\d\d[年.\/-]\d{1,2}[月.\/-]\d{1,2}日?)(?:\s*(\d{1,2})(?:[:时](\d\d)?)?)?/,
  );
  const date = m && dateOf(m[1]);
  if (!date) return "";
  const end =
    date +
    "T" +
    (m[2] || "23").padStart(2, "0") +
    ":" +
    (m[3] || (m[2] ? "00" : "59")) +
    (m[2] ? ":00" : ":59") +
    "+08:00";
  return Number.isFinite(Date.parse(end)) ? end : "";
}
function canonical(href) {
  const u = new URL(href);
  u.hash = "";
  for (const k of [...u.searchParams.keys()])
    if (/^utm_|^from$|^spm$/i.test(k)) u.searchParams.delete(k);
  return u.href;
}
function distinctLeads(leads) {
  const clean = (l) =>
    tidy(l.title)
      .replace(/^\d{1,2}\s*20\d\d-\d\d\s*/, "")
      .replace(/\s*了解详情$/, "");
  const key = (l) =>
    (l.city || "武汉") +
    "|" +
    clean(l)
      .replace(/^20\d\d年(?:度)?/, "")
      .replace(/\(转载线索.*?\)$/, "")
      .replace(/\s+/g, "");
  const repost = (l) =>
    /转载线索|公考雷达/.test(l.title + (l.sourceName || "")) ||
    /gongkaoleida\.cn\//.test(l.url);
  const originals = new Set(leads.filter((l) => !repost(l)).map(key));
  return leads
    .filter((l) => !(repost(l) && originals.has(key(l)) && key(l).length >= 14))
    .map((l) => ({
      ...l,
      title: clean(l) || l.title,
      primaryCandidate:
        !!l.primaryCandidate && (possible(l.title) || !!roleOf(l.title)),
    }));
}
function listing($, src, day) {
  const [name, root, , mode, city = "武汉", type] = src;
  const privateSchool = type === "private";
  const jobs = new Map(),
    leads = new Map(),
    handled = new Set(),
    ended = new Map();
  if (mode === "civil") return { jobs: [], leads: [], handled, ended };
  function read(title, href, snippet = "", publishedDate = "", inline = false) {
    title = tidy(title);
    const text = tidy(title + " " + snippet);
    if (!title || title.length > 240 || !/^https?:\/\//i.test(href)) return;
    const end = deadlineOf(text);
    if (
      !inline &&
      (closed.test(text) || (end && end < day + "T00:00:00+08:00"))
    ) {
      handled.add(href);
      ended.set(canonical(href), end);
      return;
    }
    const role = roleOf(title) || roleOf(snippet);
    const general = !role && possible(text);
    if (!role && !general) return;
    if (
      !hiring.test(text) &&
      !privateSchool &&
      !/教师|老师|助教|实习岗/.test(title)
    )
      return;
    if (
      !role &&
      !hiring.test(text) &&
      !(privateSchool && /小学教师|小学部教师/.test(title))
    )
      return;
    if (
      /^(?:教师招聘|教师招聘信息|招聘信息|招聘公告|学校招聘|中小学教师招聘|教师招聘系统|招聘岗位)$/.test(
        title,
      )
    )
      return;
    if (
      !privateSchool &&
      !role &&
      !/小学|教育局|教育系统|义务教育|学校|全学段|各学段|中小学|公开招聘教师/.test(
        title,
      )
    )
      return;
    handled.add(href);
    if (
      progress.test(text) ||
      (publishedDate && (publishedDate < "2026-01-01" || publishedDate > day))
    )
      return;
    if (end && end < day + "T00:00:00+08:00") return;
    if (
      !publishedDate &&
      /20(?:1\d|2[0-5])年(?:春季|秋季)?(?:教师)?招聘/.test(title)
    )
      return;
    const cities = ["武汉", "南京"].filter((c) => text.includes(c));
    if (cities.length === 1 && cities[0] !== city) return;
    if (
      /工作地(?:点)?[:为](?!武汉|南京|湖北武汉|江苏南京)[\u4e00-\u9fa5]{2,5}市/.test(
        text,
      ) &&
      !cities.length
    )
      return;
    const key = canonical(href);
    const uncertain =
      cities.length > 1 ||
      /全国分配|待分配|地点待定|省内分配|多地招聘/.test(text);
    if (
      !role ||
      uncertain ||
      name.startsWith("公考雷达") ||
      (!cities.length &&
        !privateSchool &&
        mode !== "school" &&
        !/武汉市|南京市/.test(name))
    ) {
      leads.set(key, {
        title,
        url: href,
        city,
        school: true,
        primaryCandidate: true,
        sourceName: name,
        publishedDate,
        end,
        note: uncertain
          ? "工作城市待核实"
          : role
            ? "请核对原始来源和工作地"
            : "学段或学科尚未明确",
      });
      return;
    }
    const unit = privateSchool
      ? name
      : title.match(
          /(?:^|[|｜\s])((?:武汉|南京)[^|｜,，。\s]{0,28}?(?:学校|小学|附小|学院|教育局))/,
        )?.[1] || "";
    const years = [
      ...new Set(
        [...text.matchAll(/(20\d\d)(?:届|年(?:普通高校)?(?:应届)?毕业)/g)].map(
          (m) => Number(m[1]),
        ),
      ),
    ];
    const intake =
      years.length === 1 && !/不招|不含|不接受|除外/.test(text)
        ? years[0]
        : null;
    const count =
      text.match(
        /(?:小学(?:部)?英语(?:学科)?(?:教师|老师|助教|代课|实习)?|英语教师\(小学\))\s*[:(]?\s*(\d+|若干)\s*[人名]/,
      )?.[1] || "";
    const district =
      text.match(
        /江岸区|江汉区|武昌区|洪山区|江夏区|江宁区|雨花台区|秦淮区|栖霞区|玄武区|高淳区|溧水区|鼓楼区|建邺区|六合区|浦口区/,
      )?.[0] || "";
    const confirmed = privateSchool || cities.length === 1;
    const id = idFor(
      ["school", city, key, role, inline ? title : ""].join("|"),
    );
    jobs.set(id, {
      id,
      city,
      source: href,
      sourceName: name,
      title,
      unit: unit || name,
      category: "教师",
      school: true,
      primary: role,
      listingOnly: true,
      inline,
      manualListing: false,
      schoolType: privateSchool
        ? "民办"
        : /民办|私立/.test(text)
          ? "民办"
          : /公办/.test(text)
            ? "公办"
            : "",
      cityConfirmed: confirmed,
      location:
        city + (confirmed ? district || "（校区待核实）" : "工作地点待确认"),
      district,
      intake,
      publishedDate,
      end,
      count,
      nature:
        text.match(/劳务派遣|合同制|聘期制|临聘|代课|实习|兼职/)?.[0] ||
        "见原公告",
      rules: {
        year: intake,
        verify:
          "仅据公开列表识别，请在原公告核对教资、专业、到岗日期和报名条件。",
      },
    });
  }
  $("a[href]").each((_, el) => {
    const a = $(el),
      raw = tidy(a.attr("href"));
    if (!raw || /^#|^javascript:|^mailto:|^tel:/i.test(raw)) return;
    let href;
    try {
      href = new URL(raw, root);
    } catch {
      return;
    }
    if (!/^https?:$/.test(href.protocol) || href.username || href.password)
      return;
    href.hash = "";
    const parent = a.closest("li,tr,article,.list-item,.news-item,.job-item");
    const single = parent.length && parent.find("a[href]").length === 1;
    const title = tidy(
      a.attr("title") || a.find("h2,h3,h4,.title").first().text() || a.text(),
    );
    const snippet = tidy(
      (single ? parent : a)
        .find(".summary,.abstract,.desc,.intro,p")
        .first()
        .text(),
    ).slice(0, 220);
    const dates = single
      ? parent.find("time,.date,.time,.pubdate,span").first()
      : a.find("time,.date,.time").first();
    const date =
      dateOf(dates.attr("datetime") || dates.text()) ||
      dateOf(title.slice(0, 16)) ||
      dateOf(href.pathname.replace(/t(20\d\d)(\d\d)(\d\d)_/, "$1-$2-$3"));
    read(title, href.href, snippet, date);
  });
  if (privateSchool) {
    $(
      "h2,h3,h4,h5,li,p,.job-title,.position-title,.job-name,.zhaopin-item-right-info,td",
    ).each((_, el) => {
      const item = $(el);
      // 已从带链接的公告摘要读取的岗位，不再当作无链接的独立岗位。
      if (
        item
          .closest("li,tr,article,.list-item,.news-item,.job-item")
          .find("a[href]").length
      )
        return;
      if (item.closest("a").length || item.find("a,h2,h3,h4,h5,p,li").length)
        return;
      const t = tidy(item.text());
      if (
        t.length > 100 ||
        !roleOf(t) ||
        /例如|示例|应聘邮件|岗位职责|任职要求|如[：:]|具备|具有|资格证|曾任|履历|简历|经验/.test(
          t,
        )
      )
        return;
      read(t, root, "", "", true);
    });
  }
  const exact = new Set([...jobs.values()].map((j) => canonical(j.source)));
  return {
    jobs: [...jobs.values()],
    leads: [...leads.values()].filter((l) => !exact.has(canonical(l.url))),
    handled,
    ended,
  };
}
module.exports = {
  roleOf,
  possible,
  listing,
  canonical,
  idFor,
  deadlineOf,
  distinctLeads,
};
