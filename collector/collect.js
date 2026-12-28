const cheerio = require("cheerio"),
  Excel = require("exceljs"),
  crypto = require("crypto");
const sources = require("./sources");
const {
  listing,
  roleOf,
  possible,
  deadlineOf,
  canonical,
} = require("./schools");
const { publicFetch, sameSite } = require("./public");
const school =
  /中小学|附小|附中|小学|初中|中学|高中|教育系统|教师招聘|校招教师/;
const districts = {
  武汉: /江岸区|江汉区|硚口区|汉阳区|武昌区|青山区|洪山区|东西湖区|汉南区|蔡甸区|江夏区|黄陂区|新洲区|东湖高新区/,
  南京: /玄武区|秦淮区|建邺区|鼓楼区|浦口区|栖霞区|雨花台区|江宁区|六合区|溧水区|高淳区|江北新区/,
};
function locationCity(location, city) {
  if (!location || /待确认|待定|分配|外派|或|及其他|全国/.test(location))
    return "";
  if (/武汉/.test(location) && /南京/.test(location)) return "";
  return /武汉/.test(location)
    ? "武汉"
    : /南京/.test(location)
      ? "南京"
      : districts[city]?.test(location)
        ? city
        : "";
}
function cohort(text) {
  const years = [
    ...text.matchAll(/(20\d{2})(?:年(?:普通高校|国内|应届)?毕业|届)/g),
  ].map((m) => m[1]);
  return years.includes("2027") ? 2027 : years.length ? Number(years[0]) : null;
}
function publication($, source) {
  const metadata = $(
    'meta[name="PubDate"],meta[name="pubdate"],meta[property="article:published_time"]',
  )
    .first()
    .attr("content");
  const raw =
    metadata ||
    $("time[datetime]").first().attr("datetime") ||
    $("body")
      .text()
      .match(
        /(?:发布时间|发布日期|发布于)[：:\s]*(20\d{2}[-年]\d{1,2}[-月]\d{1,2})/,
      )?.[1];
  const parts =
    raw?.match(/(20\d{2})[-年](\d{1,2})[-月](\d{1,2})/) ||
    source.match(/t(20\d{2})(\d{2})(\d{2})_/);
  return parts
    ? parts[1] +
        "-" +
        parts[2].padStart(2, "0") +
        "-" +
        parts[3].padStart(2, "0")
    : "";
}
function nature(text) {
  const types = [
    ["劳务派遣", /劳务派遣/],
    ["聘期制", /聘期制/],
    ["合同制", /合同制|聘用制|人事代理/],
    ["事业编", /纳入.{0,12}事业编制|事业编制教师|事业单位公开招聘/],
  ];
  const matches = types.filter(([, pattern]) => pattern.test(text));
  return matches.length === 1 ? matches[0][0] : "见原公告";
}
const hash = (s) =>
  crypto.createHash("sha256").update(s).digest("hex").slice(0, 28);
function url(base, path) {
  try {
    const u = new URL(path, base);
    if (["https:", "http:"].includes(u.protocol)) return u.href.split("#")[0];
  } catch {}
  return "";
}
function failure(error) {
  const code =
    error.status ||
    error.cause?.code ||
    (typeof error.code === "string" ? error.code : error.name);
  if (code === 404 || code === 410 || code === "ENOTFOUND")
    return ["入口失效", code];
  if ([401, 403, 429].includes(code)) return ["访问受限", code];
  if (/timeout|timedout/i.test(code)) return ["访问超时", code];
  if (/CERT|TLS|SSL/.test(code)) return ["网站证书校验失败", code];
  if (/^E(?:CONN|PIPE|HOST|NET)|UND_ERR_SOCKET/.test(code))
    return ["连接失败", code];
  return [typeof code === "number" ? "网站返回错误" : "读取或解析失败", code];
}
async function fetchBytes(link) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await publicFetch(link);
      if (!r.ok)
        throw Object.assign(Error("HTTP " + r.status), { status: r.status });
      if (Number(r.headers.get("content-length")) > 12e6)
        throw Error("附件过大");
      const b = Buffer.from(await r.arrayBuffer());
      if (
        /请完成验证|请输入验证码|<title>[^<]*(?:访问受限|登录|安全验证|Access Denied|Just a moment)/i.test(
          b.toString("utf8", 0, 8192),
        )
      )
        throw Object.assign(Error("仅保留公开入口"), { status: 403 });
      if (b.length > 12e6) throw Error("附件过大");
      return b;
    } catch (error) {
      const [reason, code] = failure(error);
      if (
        attempt ||
        !(code >= 500 || reason === "连接失败" || reason === "访问超时")
      )
        throw error;
      console.warn("[重试]", error.stage || "页面", link, code);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
}
function logFailure(stage, link, error) {
  const [reason, code] = failure(error);
  console.warn(stage, error.stage || "", link, code, error.message);
  return (error.stage ? error.stage + " · " : "") + reason + "（" + code + "）";
}
function anchors($, base) {
  return $("a[href]")
    .toArray()
    .map((el) => ({
      name: ($(el).attr("title") || $(el).text()).trim(),
      url: url(base, $(el).attr("href")),
    }))
    .filter((a) => a.url && a.name)
    .map((a) => ({
      ...a,
      name: a.name.replace(/^\d{2}20\d{2}-\d{2}\s+/, "").replace(/\s+/g, " "),
    }));
}
function official(source) {
  const host = URL.canParse(source) ? new URL(source).hostname : "";
  return /(?:^|\.)gov\.cn$|(?:^|\.)edu\.cn$|(?:^|\.)whptc\.org$/.test(host);
}
function publicExam(get, base, location, employment, civil = false) {
  if (!official(base.source) || !locationCity(location, base.city)) return null;
  const explicit =
    /事业编制|事业编$/.test(employment) &&
    !/非事业编|不纳入|不占/.test(employment);
  const unified =
    /事业单位.{0,12}公开招聘/.test(base.title) &&
    !/编外|非事业编|合同制|派遣|聘期制|人事代理/.test(base.title + employment);
  if (!civil && !explicit && !unified) return null;
  const bachelor = get(/^本科(?:阶段)?(?:专业(?:名称)?(?:及代码)?(?:要求)?)$/);
  const master = get(
    /^(?:硕士|研究生)(?:阶段)?专业(?:名称)?(?:及代码)?(?:要求)?$/,
  );
  const general = get(/^(?:所学)?专业(?:名称)?(?:要求|限制)?$/);
  const unrestricted = /^(?:专业)?不限$/.test(general) && !bachelor && !master;
  const stages = { bachelor, master };
  if (general && !unrestricted && !/^(?:专业)?不限$/.test(general)) {
    const stage = get(/^学历(?:要求)?$/);
    if (/^(?:硕士|硕士研究生|研究生)(?:及以上)?$/.test(stage) && !stages.master)
      stages.master = general;
    else if (/^本科$/.test(stage) && !stages.bachelor)
      stages.bachelor = general;
    else
      return {
        table: base.table || base.source,
        stages: {},
        unrestricted: false,
      };
  }
  return { table: base.table || base.source, stages, unrestricted };
}
function rowsToJobs(rows, base) {
  const jobs = [];
  let header;
  for (const cells of rows) {
    const row = cells.map((c) => String(c || "").trim());
    if (
      row.some((c) =>
        /^(岗位名称|招聘岗位|职位名称|岗位名称及类别|岗位|招聘岗位名称|职位|招录职位|职位名称及代码)$/.test(
          c,
        ),
      )
    ) {
      header = row;
      continue;
    }
    if (!header) continue;
    const get = (re) => row[header.findIndex((c) => re.test(c))] || "";
    const title = get(
      /^(岗位名称|招聘岗位|职位名称|岗位名称及类别|岗位|招聘岗位名称|职位|招录职位|职位名称及代码)$/,
    );
    if (!title || /合计|小计/.test(title)) continue;
    const unit =
      get(
        /^(用人单位|招聘单位|单位名称|招聘单位名称|招录机关|招录单位|单位)$/,
      ) || base.unit;
    const code = get(/岗位代码|职位代码|职位编号/),
      count = get(
        /^(招聘人数|计划数|招聘计划数|岗位人数|计划人数|招聘数量|招聘计划|招录人数|录用人数|招考人数|招录计划|拟招录人数)$/,
      );
    let location =
      get(/工作地点|工作地址|工作区县|职位所在地|工作地区|职位地区/) ||
      base.location;
    const employment = get(/用工|编制|聘用/);
    if (
      /湖北/.test(location) &&
      !/武汉/.test(location) &&
      /省内|分配|待定/.test(location)
    )
      location += "（武汉地点待确认）";
    const city = locationCity(location, base.city);
    const rules = require("./requirements")(get, "");
    const intake = get(/招聘对象|招录对象|招考对象|毕业届别|毕业年份|招聘范围/);
    const civil = base.category === "省考";
    const conditions = header
      .map((h, i) =>
        /户籍|生源|基层|政治面貌|其他条件|其他要求|备注/.test(h) && row[i]
          ? h + "：" + row[i]
          : "",
      )
      .filter(Boolean);
    const civilText = [intake, ...conditions].join(" ");
    const civilIntake = cohort(civilText);
    const excludesGraduates =
      /限(?:往届|社会人员)|不(?:接受|招录)应届|服务期满|退役士兵|基层工作[经历经验]*[须满需]?\s*[一二三四五1-9]/.test(
        civilText,
      );
    const eligible = civil
      ? excludesGraduates
        ? null
        : civilIntake
      : rules.year || cohort(intake) || (!intake ? base.intake : null);
    const evidence = header
      .map((h, i) => (h && row[i] ? h + "：" + row[i] : ""))
      .filter(Boolean)
      .join("；")
      .slice(0, 1800);
    jobs.push({
      ...base,
      id: hash(
        base.source +
          "|" +
          unit +
          "|" +
          (code || title) +
          (city === "南京" ? "|南京" : ""),
      ),
      title,
      unit,
      code,
      count,
      location,
      city: city || base.city,
      cityConfirmed: Boolean(city),
      intake: eligible,
      publicExam: civil
        ? null
        : publicExam(get, { ...base, city }, location, employment),
      civilExam: civil
        ? publicExam(get, { ...base, city }, location, employment, true)
        : null,
      conditions: civil ? conditions : [],
      school: school.test(unit + title + base.title),
      nature:
        nature(get(/用工|编制|聘用/)) === "见原公告"
          ? base.nature
          : nature(get(/用工|编制|聘用/)),
      district: location.match(districts[city || base.city] || /$^/)?.[0] || "",
      rules: require("./requirements")(get, evidence),
    });
  }
  return jobs;
}
async function article(a, src) {
  const $ = cheerio.load((await fetchBytes(a.url)).toString()),
    main = $("article,.TRS_Editor,.v_news_content,.wp_articlecontent").first(),
    body = main.length ? main : $("body"),
    plain = body.text().replace(/\s+/g, " ");
  const attachments = anchors($, a.url).filter((x) =>
    /\.(xlsx?|pdf|docx?)(?:$|\?)/i.test(x.url),
  );
  const city = src[4] || "武汉";
  const eligibility = body
    .find("p,li")
    .map((_, node) => $(node).text().trim())
    .get()
    .filter(
      (line) =>
        /招聘对象|面向|限报|限招|^\d+[.．、]\s*2027年普通高校毕业生/.test(
          line,
        ) &&
        /2027届|2027年(?:普通高校)?毕业/.test(line) &&
        !/境外|国（境）外|部分岗位|符合岗位表/.test(line),
    );
  const base = {
    city,
    publishedDate: publication($, a.url),
    intake: eligibility.some((line) =>
      /面向.{0,28}2027届|招聘对象.{0,25}2027届|限招.{0,15}2027届|^\d+[.．、]\s*2027年普通高校毕业生/.test(
        line,
      ),
    )
      ? 2027
      : null,
    source: a.url,
    unit: src[0],
    title: a.name,
    category:
      src[3] === "civil" ? "省考" : /教师/.test(a.name) ? "教师" : src[2],
    location: city + "工作地点待确认",
    attachments,
    apply:
      anchors($, a.url).find((x) => /报名入口|在线报名|立即申请/.test(x.name))
        ?.url || "",
    nature: nature(a.name + plain),
    school: school.test(a.name),
  };
  const range = plain.match(
    /报名(?:、材料及照片上传)?时间[为：:\s]*(20\d{2})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})\s*至\s*(?:(20\d{2})年)?(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})/,
  );
  const iso = (year, month, date, hour, minute) =>
    year +
    "-" +
    [month, date].map((v) => v.padStart(2, "0")).join("-") +
    "T" +
    hour.padStart(2, "0") +
    ":" +
    minute +
    ":00+08:00";
  if (range) {
    const [, year, m, d, h, min, endYear, em, ed, eh, emin] = range;
    base.start = iso(year, m, d, h, min);
    base.end = iso(endYear || year, em, ed, eh, emin);
  }
  const end = plain.match(
    /(?:报名截止(?:时间)?|报名时间截止|请于|报名时间为)[：:\s至为]*(20\d\d)年(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2})[:：](\d{2}))?/,
  );
  if (end && !range)
    base.end =
      end[1] +
      "-" +
      end[2].padStart(2, "0") +
      "-" +
      end[3].padStart(2, "0") +
      "T" +
      (end[4] || "23").padStart(2, "0") +
      ":" +
      (end[5] || "59") +
      ":59+08:00";
  if (src[3] === "civil") {
    const period = plain.match(
      /(?:报名时间|报名起止时间|网上报名时间)[：:\s为]*(20\d{2})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2})[:：](\d{2})\s*(?:至|—|－|～)\s*(?:(20\d{2})年)?(\d{1,2})月(\d{1,2})日\s*(\d{1,2})[:：](\d{2})/,
    );
    base.end = period ? iso(period[6] || period[1], ...period.slice(7)) : "";
    if (period) base.start = iso(...period.slice(1, 6));
  }
  let jobs = require("./structured")($, base, hash);
  body.find("table").each((_, t) => {
    const rows = $(t)
      .find("tr")
      .toArray()
      .map((tr) =>
        $(tr)
          .children("th,td")
          .toArray()
          .map((c) => $(c).text()),
      );
    jobs.push(...rowsToJobs(rows, base));
  });
  if (!jobs.length && src[3] === "school" && base.school) {
    const inline = plain.matchAll(
      /((?:小学|初中|高中)(?:英语|语文|数学|信息技术|信息科技|体育|音乐|美术|物理|化学|科学)教师)\s*[：:（(]?\s*(\d+|若干)\s*(?:名|人)/g,
    );
    for (const [, title, count] of inline) {
      const unit =
        a.name.split(/(?:20\d{2}|公开招聘|招聘)/)[0].trim() || src[0];
      const id = hash(a.url + "|" + title);
      if (!jobs.some((j) => j.id === id))
        jobs.push({
          ...base,
          id,
          title,
          count,
          unit,
          rules: { verify: "专业、教资和通用条件见原公告" },
        });
    }
  }
  for (const f of attachments
    .filter((f) => /\.xlsx(?:$|\?)/i.test(f.url) && sameSite(a.url, f.url))
    .slice(0, 4)) {
    const wb = new Excel.Workbook();
    try {
      await wb.xlsx.load(await fetchBytes(f.url));
    } catch (error) {
      logFailure("[岗位表附件]", f.url, error);
      throw error;
    }
    wb.eachSheet((sh) => {
      const rows = [];
      sh.eachRow((r) => rows.push(r.values.slice(1).map((v) => v?.text || v)));
      jobs.push(...rowsToJobs(rows, { ...base, table: f.url }));
    });
  }
  return {
    jobs,
    lead: {
      civil: src[3] === "civil",
      end: base.end,
      title: a.name,
      url: a.url,
      attachments,
      city,
      publishedDate: base.publishedDate,
    },
    notice: require("./notice")($, a.name),
    links: body
      .find("a[href]")
      .toArray()
      .map((el) => url(a.url, $(el).attr("href"))),
    plain,
  };
}
async function collect(day, previous, inputs = sources) {
  const notices = Object.assign({}, previous?.notices);
  const jobs = new Map(
      (previous?.jobs || []).map((j) => [
        j.id,
        j.source === "https://www.whu.edu.cn/info/5231/279054.htm" &&
        j.id === "whu-2027-young-en"
          ? {
              ...j,
              city: "武汉",
              cityConfirmed: true,
              publishedDate: "2026-11-30",
              intake: 2027,
            }
          : j,
      ]),
    ),
    leads = [],
    states = [];
  async function checkSource(src) {
    const state = {
      city: src[4] || "武汉",
      name: src[0],
      url: src[1],
      school: src[3] === "school" || src[2] === "教师",
      schoolType: src[5] === "private" ? "民办" : "",
      ok: false,
      time: "",
      status: "待核验",
    };
    states.push(state);
    try {
      const $ = cheerio.load((await fetchBytes(src[1])).toString());
      const listed = listing($, src, day);
      for (const j of jobs.values()) {
        if (
          j.sourceName !== state.name ||
          !j.listingOnly ||
          !listed.ended.has(canonical(j.source))
        )
          continue;
        j.closed = true;
        j.end = listed.ended.get(canonical(j.source)) || j.end;
      }
      if (listed.ended.size) state.closedUrls = [...listed.ended.keys()];
      for (const j of listed.jobs) {
        const old = jobs.get(j.id);
        jobs.set(j.id, {
          ...old,
          ...j,
          closed: false,
          firstSeen: old?.firstSeen || day,
          lastSeen: day,
          end: j.end || old?.end || "",
          publishedDate: j.publishedDate || old?.publishedDate || "",
        });
      }
      leads.push(...listed.leads);
      const all = anchors($, src[1]).filter(
        (a) =>
          !listed.handled.has(a.url) &&
          src[5] !== "private" &&
          /招聘|招考|面试|复审|笔试|核减|延期|取消|更正|勘误/.test(a.name) &&
          a.name.length >= 9 &&
          (src[3] !== "civil" ||
            (/公务员/.test(a.name) &&
              /公告|简章|职位表|职位简介表/.test(a.name))) &&
          (src[3] !== "school" ||
            school.test(a.name) ||
            (official(a.url) && /事业单位/.test(a.name))),
      );
      const remaining = [...new Map(all.map((a) => [a.url, a])).values()];
      const links = [];
      let indexed = listed.jobs.length + listed.leads.length;
      for (const a of remaining) {
        if (
          src[5] === "district" ||
          /小学|教师|学校|教育系统|教育局|附中|附小/.test(a.name) ||
          !sameSite(src[1], a.url) ||
          src[0].startsWith("公考雷达")
        ) {
          if (src[5] === "district" && !/教师|小学|学校|教育|中学/.test(a.name))
            continue;
          const end = deadlineOf(a.name);
          if (end && end < day + "T00:00:00+08:00") continue;
          leads.push({
            title: a.name,
            url: a.url,
            city: state.city,
            sourceName: state.name,
            school: school.test(a.name),
            civil: src[3] === "civil",
            end,
            primaryCandidate: possible(a.name) && /招聘|招考|选聘/.test(a.name),
          });
          indexed++;
        } else if (links.length < 12) links.push(a);
      }
      let failed = 0;
      for (const a of links) {
        try {
          const x = await article(a, src);
          x.lead.sourceName = state.name;
          if (x.notice && !/名单|成绩|公示|面试|资格复审|笔试安排/.test(a.name))
            notices[a.url] = x.notice;
          if (x.lead.publishedDate && x.lead.publishedDate < "2026-01-01")
            continue;
          x.lead.school = school.test(a.name);
          if (/面试|资格复审|笔试安排|延期|核减|取消|更正|勘误/.test(a.name)) {
            for (const j of jobs.values()) {
              const identifier =
                j.code && j.code !== "未公布" ? j.code : j.title;
              if (
                /更正|勘误/.test(a.name) &&
                (j.publicExam || j.civilExam) &&
                (x.links.includes(j.source) ||
                  (j.code && j.code !== "未公布" && x.plain.includes(j.code)))
              ) {
                j.professionReview = a.url;
              }
              if (!x.links.includes(j.source) || !x.plain.includes(identifier))
                continue;
              j.update = a.name + "（入围范围见公告）";
              j.updateUrl = a.url;
              const details = x.plain.match(
                /(?:面试时间|笔试时间|复审时间|面试地点|笔试地点|入围条件)[：:][^。；]{1,95}/g,
              );
              j.examInfo = details ? details.slice(0, 4).join("；") : "";
              const extension = x.plain.match(
                /(?:延期至|延长至)(20\d{2})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2})[:：](\d{2})/,
              );
              if (extension && /报名/.test(a.name))
                j.end =
                  extension[1] +
                  "-" +
                  extension[2].padStart(2, "0") +
                  "-" +
                  extension[3].padStart(2, "0") +
                  "T" +
                  extension[4].padStart(2, "0") +
                  ":" +
                  extension[5] +
                  ":00+08:00";
              if (
                /取消/.test(a.name) &&
                j.code &&
                x.plain.includes(j.code + "岗位取消")
              )
                j.cancelled = true;
            }
            leads.push(x.lead);
            continue;
          }
          if (
            x.lead.civil &&
            x.lead.end &&
            Date.parse(x.lead.end) < Date.parse(day + "T00:00:00+08:00")
          )
            continue;
          const verified = x.jobs.filter(
            (j) =>
              j.publishedDate >= "2026-01-01" &&
              j.intake === 2027 &&
              j.cityConfirmed &&
              j.end &&
              Date.parse(j.end) >= Date.parse(day + "T00:00:00+08:00") &&
              j.category !== "待核实" &&
              (src[3] !== "school" || j.school || j.publicExam),
          );
          for (const j of x.jobs) {
            if (
              src[3] === "civil" ||
              (j.publishedDate && j.publishedDate < "2026-01-01") ||
              (j.end && Date.parse(j.end) < Date.parse(day + "T00:00:00+08:00"))
            )
              continue;
            const role = roleOf(j.title, j.unit);
            if (!role) continue;
            if (!j.cityConfirmed) {
              x.lead.primaryCandidate = true;
              x.lead.note = "小学英语岗位工作地点待核实";
              continue;
            }
            j.primary = role;
            j.school = true;
            j.sourceName = state.name;
            j.lastSeen = day;
            if (!verified.includes(j)) {
              j.primaryOnly = true;
              verified.push(j);
            }
          }
          if (
            !verified.length &&
            !x.jobs.some(
              (j) =>
                j.end &&
                Date.parse(j.end) < Date.parse(day + "T00:00:00+08:00"),
            )
          )
            leads.push(x.lead);
          if (
            verified.some(
              (j) =>
                (j.publicExam || j.civilExam) &&
                !(j.publicExam || j.civilExam).unrestricted,
            )
          )
            leads.push(x.lead);
          for (const j of verified) {
            const same =
              jobs.get(j.id) ||
              (j.code &&
                j.unit &&
                [...jobs.values()].find(
                  (old) =>
                    (old.city || "武汉") === j.city &&
                    old.code === j.code &&
                    old.unit === j.unit &&
                    old.title === j.title &&
                    old.end === j.end,
                ));
            const id = same ? same.id : j.id;
            jobs.set(id, {
              ...same,
              ...j,
              primaryOnly: !!j.primaryOnly,
              id,
              firstSeen: same?.firstSeen || day,
            });
          }
        } catch (error) {
          logFailure("[正文或附件]", a.url, error);
          failed++;
          leads.push({
            title: a.name + "（原文读取待重试）",
            url: a.url,
            sourceName: state.name,
            city: state.city,
          });
        }
      }
      const recognizable =
        src[5] === "private" &&
        $("h3,h4,.job-item,a[href]")
          .toArray()
          .some(
            (el) =>
              /教师|助教|招聘公告/.test($(el).text()) &&
              $(el).text().length < 110,
          );
      state.ok =
        indexed > 0 ||
        links.length > failed ||
        recognizable ||
        listed.ended.size > 0;
      // 无独立网址的岗位随学校当前列表变化。只有确实读到同类岗位卡片时才判断下架。
      if (
        src[5] === "private" &&
        state.ok &&
        $("h4,.job-title,.position-title,.job-name,.zhaopin-item-right-info")
          .toArray()
          .some((el) => /教师|助教|小学[:：]|小学部[:：]/.test($(el).text()))
      ) {
        const present = new Set(listed.jobs.map((j) => j.id));
        for (const j of jobs.values()) {
          if (j.sourceName === state.name && j.inline && !present.has(j.id))
            j.closed = true;
        }
      }
      state.partial = failed > 0;
      state.status =
        indexed || links.length || recognizable || listed.ended.size
          ? "列表收录 " +
            indexed +
            " 条，含小学英语 " +
            listed.jobs.length +
            " 条" +
            (links.length
              ? "，另查 " +
                links.length +
                " 篇，正文或附件失败 " +
                failed +
                " 篇"
              : "")
          : "未找到公告入口，请人工查看";
      state.time = state.ok
        ? day
        : previous?.sources?.find((s) => s.name === src[0])?.time || "";
    } catch (e) {
      state.time =
        previous?.sources?.find((s) => s.name === src[0])?.time || "";
      state.status = logFailure("[公告列表]", src[1], e);
    }
  }
  // 限制并发，避免大量站点同时建连。每个站点内部仍顺序访问。
  const queue = inputs.values();
  await Promise.all(
    Array.from({ length: Math.min(inputs.length, 8) }, async () => {
      for (const src of queue) await checkSource(src);
    }),
  );
  for (const job of jobs.values()) {
    if (!job.professionReview) continue;
    leads.push({
      city: job.city || "武汉",
      title: job.title + "（专业条件更正待复核）",
      url: job.professionReview,
    });
  }
  const sample =
    "https://rsj.nanjing.gov.cn/njsrlzyhshbzj/202612/t20261203_6054590.html";
  if (
    day <= "2026-12-15" &&
    ![...jobs.values()].some((j) => j.source === sample)
  ) {
    const lead = {
      city: "南京",
      school: true,
      publishedDate: "2026-12-03",
      end: "2026-12-15T16:00:00+08:00",
      url: sample,
      title:
        "南京市教育系统2026年12月教师招聘（接受2027届，12月10日08:00至15日16:00报名，具体专业和岗位人数见官方附件）",
    };
    const index = leads.findIndex((l) => l.url === sample);
    if (index < 0) leads.push(lead);
    else leads[index] = lead;
  }
  const referenced = new Set(
    [...jobs.values()].map((j) => j.source).concat(leads.map((l) => l.url)),
  );
  for (const url of Object.keys(notices))
    if (!referenced.has(url)) delete notices[url];
  return {
    date: day,
    jobs: [...jobs.values()],
    sources: states,
    leads,
    notices,
  };
}
module.exports = { collect, rowsToJobs };
