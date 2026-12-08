const cheerio = require("cheerio"),
  Excel = require("exceljs"),
  crypto = require("crypto");
const sources = require("./sources");
const school =
  /中小学|附小|附中|小学|初中|中学|高中|教育系统|教师招聘|校招教师/;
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
  const code = error.status || error.cause?.code || (typeof error.code === "string" ? error.code : error.name);
  if (code === 404 || code === 410 || code === "ENOTFOUND")
    return ["入口失效", code];
  if ([401, 403, 429].includes(code)) return ["访问受限", code];
  if (/timeout|timedout/i.test(code)) return ["访问超时", code];
  if (/^E(?:CONN|PIPE|HOST|NET)|UND_ERR_SOCKET/.test(code))
    return ["连接失败", code];
  return [typeof code === "number" ? "网站返回错误" : "读取或解析失败", code];
}
async function fetchBytes(link) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(link, { signal: AbortSignal.timeout(9000) });
      if (!r.ok)
        throw Object.assign(Error("HTTP " + r.status), { status: r.status });
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length > 12e6) throw Error("附件过大");
      return b;
    } catch (error) {
      const [reason, code] = failure(error);
      if (
        attempt ||
        !(code >= 500 || reason === "连接失败" || reason === "访问超时")
      )
        throw error;
      console.warn("[重试]", link, code);
    }
  }
}
function logFailure(stage, link, error) {
  const [reason, code] = failure(error);
  console.warn(stage, link, code, error.message);
  return reason + "（" + code + "）";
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
function publicExam(get, base, location, employment) {
  if (
    !official(base.source) ||
    !/武汉|^(江岸|江汉|硚口|汉阳|武昌|青山|洪山|东西湖|汉南|蔡甸|江夏|黄陂|新洲)区/.test(
      location,
    ) ||
    /待确认|待定|省内|分配|或|外派/.test(location)
  )
    return null;
  const explicit =
    /事业编制|事业编$/.test(employment) &&
    !/非事业编|不纳入|不占/.test(employment);
  const unified =
    /事业单位.{0,12}公开招聘/.test(base.title) &&
    !/编外|非事业编|合同制|派遣|聘期制|人事代理/.test(base.title + employment);
  if (!explicit && !unified) return null;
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
        /^(岗位名称|招聘岗位|职位名称|岗位名称及类别|岗位|招聘岗位名称)$/.test(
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
      /^(岗位名称|招聘岗位|职位名称|岗位名称及类别|岗位|招聘岗位名称)$/,
    );
    if (!title || /合计|小计/.test(title)) continue;
    const unit =
      get(/^(用人单位|招聘单位|单位名称|招聘单位名称)$/) || base.unit;
    const code = get(/岗位代码|职位代码/),
      count = get(
        /^(招聘人数|计划数|招聘计划数|岗位人数|计划人数|招聘数量|招聘计划)$/,
      );
    let location = get(/工作地点|工作地址|工作区县/) || base.location;
    const employment = get(/用工|编制|聘用/);
    if (
      /湖北/.test(location) &&
      !/武汉/.test(location) &&
      /省内|分配|待定/.test(location)
    )
      location += "（武汉地点待确认）";
    if (
      location &&
      !/武汉|待确认|江岸|江汉|硚口|汉阳|武昌|青山|洪山|东西湖|汉南|蔡甸|江夏|黄陂|新洲|东湖/.test(
        location,
      )
    )
      continue;
    const evidence = header
      .map((h, i) => (h && row[i] ? h + "：" + row[i] : ""))
      .filter(Boolean)
      .join("；")
      .slice(0, 1800);
    jobs.push({
      ...base,
      id: hash(base.source + "|" + unit + "|" + (code || title)),
      title,
      unit,
      code,
      count,
      location,
      publicExam: publicExam(get, base, location, employment),
      school: school.test(unit + title + base.title),
      nature:
        nature(get(/用工|编制|聘用/)) === "见原公告"
          ? base.nature
          : nature(get(/用工|编制|聘用/)),
      district:
        (location.match(
          /江岸区|江汉区|硚口区|汉阳区|武昌区|青山区|洪山区|东西湖区|汉南区|蔡甸区|江夏区|黄陂区|新洲区/,
        ) || [])[0] || "",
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
  const base = {
    source: a.url,
    unit: src[0],
    title: a.name,
    category: /教师/.test(a.name) ? "教师" : src[2],
    location: /武汉/.test(src[0]) ? "武汉地点待确认" : "武汉工作地点待确认",
    attachments,
    apply:
      anchors($, a.url).find((x) => /报名入口|在线报名|立即申请/.test(x.name))
        ?.url || "",
    nature: nature(a.name + plain),
    school: school.test(a.name),
  };
  const end = plain.match(
    /(?:报名截止(?:时间)?|报名时间截止|请于|报名时间为)[：:\s至为]*(20\d\d)年(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2})[:：](\d{2}))?/,
  );
  if (end)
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
    .filter((f) => /\.xlsx(?:$|\?)/i.test(f.url))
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
    lead: { title: a.name, url: a.url, attachments },
    notice: require("./notice")($, a.name),
    links: body
      .find("a[href]")
      .toArray()
      .map((el) => url(a.url, $(el).attr("href"))),
    plain,
  };
}
async function collect(day, previous) {
  const notices = Object.assign({}, previous?.notices);
  const jobs = new Map((previous?.jobs || []).map((j) => [j.id, j])),
    leads = [],
    states = [];
  await Promise.all(
    sources.map(async (src) => {
      const state = { name: src[0], url: src[1], time: "", status: "待核验" };
      states.push(state);
      try {
        const $ = cheerio.load((await fetchBytes(src[1])).toString()),
          all = anchors($, src[1]).filter(
            (a) =>
              /招聘|招考|面试|复审|笔试|核减|延期|取消|更正|勘误/.test(
                a.name,
              ) &&
              a.name.length >= 9 &&
              (src[3] !== "school" ||
                school.test(a.name) ||
                (official(a.url) && /事业单位/.test(a.name))),
          );
        const links = [...new Map(all.map((a) => [a.url, a])).values()].slice(
          0,
          12,
        );
        let failed = 0;
        for (const a of links) {
          try {
            const x = await article(a, src);
            if (
              x.notice &&
              !/名单|成绩|公示|面试|资格复审|笔试安排/.test(a.name)
            )
              notices[a.url] = x.notice;
            x.lead.school = school.test(a.name);
            if (src[0].startsWith("公考雷达")) {
              leads.push({
                ...x.lead,
                title: a.name + "（转载线索，待核原公告）",
              });
              continue;
            }
            if (
              /面试|资格复审|笔试安排|延期|核减|取消|更正|勘误/.test(a.name)
            ) {
              for (const j of jobs.values()) {
                const identifier =
                  j.code && j.code !== "未公布" ? j.code : j.title;
                if (
                  /更正|勘误/.test(a.name) &&
                  j.publicExam &&
                  (x.links.includes(j.source) ||
                    (j.code && j.code !== "未公布" && x.plain.includes(j.code)))
                ) {
                  j.professionReview = a.url;
                }
                if (
                  !x.links.includes(j.source) ||
                  !x.plain.includes(identifier)
                )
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
            const verified = x.jobs.filter(
              (j) =>
                j.end &&
                Date.parse(j.end) >= Date.parse(day + "T00:00:00+08:00") &&
                j.category !== "待核实" &&
                (src[3] !== "school" || j.school || j.publicExam),
            );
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
              verified.some((j) => j.publicExam && !j.publicExam.unrestricted)
            )
              leads.push(x.lead);
            for (const j of verified) {
              const same =
                jobs.get(j.id) ||
                (j.code &&
                  j.unit &&
                  [...jobs.values()].find(
                    (old) =>
                      old.code === j.code &&
                      old.unit === j.unit &&
                      old.title === j.title &&
                      old.end === j.end,
                  ));
              const id = same ? same.id : j.id;
              jobs.set(id, {
                ...same,
                ...j,
                id,
                firstSeen: same?.firstSeen || day,
              });
            }
          } catch (error) {
            logFailure("[正文或附件]", a.url, error);
            failed++;
            leads.push({ title: a.name + "（原文读取待重试）", url: a.url });
          }
        }
        state.status = links.length
          ? "发现 " + links.length + " 篇，正文或附件读取失败 " + failed + " 篇"
          : "未读取到公告（未找到可解析入口）";
        state.ok = links.length > failed;
        state.time = state.ok
          ? day
          : previous?.sources?.find((s) => s.name === src[0])?.time || "";
      } catch (e) {
        state.time =
          previous?.sources?.find((s) => s.name === src[0])?.time || "";
        state.status = logFailure("[公告列表]", src[1], e);
      }
    }),
  );
  for (const job of jobs.values()) {
    if (!job.professionReview) continue;
    leads.push({
      title: job.title + "（专业条件更正待复核）",
      url: job.professionReview,
    });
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
