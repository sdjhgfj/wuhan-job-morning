(() => {
  const categories = ["教师", "央国企", "事业单位", "私企"];
  const levels = ["小学", "初中", "高中"];
  const districts = [
    "武汉全市",
    "江岸区",
    "江汉区",
    "硚口区",
    "汉阳区",
    "武昌区",
    "青山区",
    "洪山区",
    "东西湖区",
    "汉南区",
    "蔡甸区",
    "江夏区",
    "黄陂区",
    "新洲区",
    "东湖高新区",
    "武汉经开区",
  ];
  const blank = () => ({
    school: "",
    degree: "",
    graduation: "",
    bachelor: "",
    bachelorCode: "",
    master: "",
    masterCode: "",
    direction: "",
    certs: [],
    english: "",
    score: "",
    mandarin: "",
    district: "武汉全市",
    nanjingDistrict: "南京全市",
    categories: categories.slice(),
  });
  function match(profile, job) {
    const p = profile || blank(),
      r = job.rules || {},
      rows = [];
    function add(title, mine, requirement, ok, note = "") {
      const rank = !profile || ok == null ? 1 : ok ? 0 : 2;
      rows.push({
        title,
        mine: mine || "尚未填写",
        requirement,
        rank,
        status: ["符合", "需核实", "未满足"][rank],
        note,
      });
    }
    function ordered(title, value, min, order) {
      const a = order.indexOf(value),
        b = order.indexOf(min);
      add(title, value, min + "及以上", a < 0 || b < 0 ? null : a >= b);
    }
    if (r.cert) {
      const certs = p.certs || [],
        target = r.cert.level + r.cert.subject;
      const held = certs.some(
        (c) =>
          c.level === r.cert.level &&
          c.subject === r.cert.subject &&
          c.status === "已取得",
      );
      const mine = certs
        .map((c) => c.level + c.subject + " · " + c.status)
        .join("；");
      add(
        "教师资格证",
        mine,
        (r.cert.flexible ? "原则上须持" : "须持") +
          target +
          "教资" +
          (r.cert.by ? "，取证期限 " + r.cert.by : ""),
        held
          ? true
          : !certs.length || r.cert.flexible || r.cert.by
            ? null
            : false,
        certs.length
          ? (held ? "已取得" : "尚未取得") + target + "教资"
          : "请补充证书及取得状态",
      );
      const relevant = certs.filter(
        (c) => c.level === r.cert.level && c.subject === r.cert.subject,
      );
      if (relevant.length)
        rows[rows.length - 1].shortMine =
          target + "教资 · " + relevant.map((c) => c.status).join("、");
    }
    if (r.relatedMajor)
      add(
        "专业",
        [
          p.bachelor && "本科：" + p.bachelor,
          p.master && "硕士：" + p.master,
          p.direction,
        ]
          .filter(Boolean)
          .join("；"),
        r.relatedMajor + "及相近专业",
        [p.bachelor, p.master].includes(r.relatedMajor) ? true : null,
        "相近专业由招聘单位认定",
      );
    for (const [key, title] of [
      ["bachelor", "本科专业"],
      ["master", "硕士专业"],
    ]) {
      if (r[key])
        add(
          title,
          p[key],
          r[key].join("、"),
          p[key] ? r[key].includes(p[key]) : null,
        );
    }
    if (r.awardBy)
      add(
        "学历学位取得时间",
        p.graduation && "预计 " + p.graduation + " 毕业",
        "原则上须在 " + r.awardBy + " 前取得相应学历学位",
        null,
        "请核对实际取得学历学位的日期",
      );
    if (r.fullTimeBy)
      add(
        "全职到岗时间",
        p.graduation && p.graduation + " 毕业",
        r.fullTimeBy + " 前全职到岗",
        null,
        p.graduation && r.fullTimeBy.slice(0, 7) < p.graduation
          ? "要求在预计毕业前全职到岗，请确认能否提前入职"
          : "请确认可全职到岗日期",
      );
    if (job.primary && !job.intake && !r.year)
      add(
        "毕业届别",
        p.graduation && p.graduation.slice(0, 4) + "届",
        "未明确接受届别，请核对原公告",
        null,
      );
    if (r.year || (job.primary && job.intake))
      add(
        "毕业届别",
        p.graduation && p.graduation.slice(0, 4) + "届",
        (r.year || job.intake) + "届",
        p.graduation
          ? p.graduation.startsWith(String(r.year || job.intake))
          : null,
      );
    if (r.degree)
      ordered("学历", p.degree, r.degree, ["本科", "硕士研究生", "博士研究生"]);
    if (r.mandarin)
      ordered("普通话", p.mandarin, r.mandarin, [
        "三乙",
        "三甲",
        "二乙",
        "二甲",
        "一乙",
        "一甲",
      ]);
    if (r.english)
      add(
        "英语证书",
        p.english,
        r.english,
        p.english ? p.english === r.english : null,
      );
    if (r.score)
      add(
        "英语成绩",
        p.score && p.score + "分",
        r.score + "分及以上",
        p.score ? Number(p.score) >= r.score : null,
      );
    for (const c of r.extra || [])
      add(c.title, "档案未记录", c.requirement, null, c.note);
    if (r.verify || !rows.length)
      add(
        "公告补充条件",
        "需对照原文",
        r.verify || "请查看原公告的完整条件",
        null,
      );
    if (!job.location || /待确认/.test(job.location))
      add(
        "工作地点",
        job.city === "南京" ? p.nanjingDistrict : p.district,
        (job.city || "武汉") + "工作地点待确认",
        null,
      );
    const rank = Math.max(...rows.map((x) => x.rank)),
      summary = rows.find((x) => x.rank === rank);
    return {
      rows,
      summary,
      rank,
      label: profile
        ? ["符合已知条件", "需核实", "条件未满足"][rank]
        : "待填写档案",
      reason: rows.map((x) => x.note || x.title + "：" + x.status).join("；"),
    };
  }
  function deadline(end) {
    if (!end) return "见原公告";
    const instant = Date.parse(end);
    if (!Number.isFinite(instant) || !end.includes("T")) return end;
    return new Date(instant + 28800000)
      .toISOString()
      .slice(0, 16)
      .replace("T", " ");
  }
  function day(t = Date.now()) {
    return new Date(t + 28800000).toISOString().slice(0, 10);
  }
  function examMajor(profile, job) {
    const rule = job.publicExam || job.civilExam;
    if (!rule || job.professionReview) return null;
    if (rule.unrestricted) return "专业不限";
    const requirements = Object.entries(rule.stages).filter(
      ([, value]) => value && !/^(?:专业)?不限$/.test(value),
    );
    if (!profile || !requirements.length) return null;
    const stageNames = { bachelor: "本科", master: "硕士" };
    const matched = [];
    for (const [stage, text] of requirements) {
      if (
        /相关|相近|专业类|等专业|参照|目录|不限|方向|及以上|以外|除外/.test(
          text,
        )
      )
        return null;
      const normalize = (value) =>
        String(value || "")
          .normalize("NFKC")
          .replace(/\s/g, "");
      const options = normalize(text).split(/[、,，;；\n]|或/);
      const hit = options.find((option) => {
        const parts = option.match(
          /^([^()]*?)(?:\(([0-9]{6}(?:[A-Z0-9]{0,2})?)\))?$/,
        );
        if (!parts || !parts[1] || /类$/.test(parts[1])) return false;
        const code =
          parts[2] ||
          (/^[0-9]{6}[A-Z0-9]{0,2}$/.test(parts[1]) ? parts[1] : "");
        const name = parts[1] === code ? "" : parts[1];
        return (
          (!name || normalize(profile[stage]) === name) &&
          (!code || normalize(profile[stage + "Code"]) === code)
        );
      });
      if (!hit) return null;
      matched.push(stageNames[stage] + "匹配：" + hit);
    }
    return matched.join("；");
  }
  function active(j, now = Date.now()) {
    return (
      !j.closed &&
      !j.cancelled &&
      (!j.end ||
        !Number.isFinite(Date.parse(j.end)) ||
        Date.parse(j.end) >= now)
    );
  }
  function daily(issue, city, now = Date.now()) {
    const check = issue.checks?.[city];
    const updated =
      issue.cityUpdated?.[city] ||
      (!issue.cityUpdated && city === "武汉" ? issue.publishedAt : null);
    const today = day(now);
    if (check?.checkedAt && day(Date.parse(check.checkedAt)) > today) {
      return {
        check,
        updated,
        fresh: false,
        count: 0,
        candidates: 0,
        status: "检查日期晚于设备日期",
        summary: "日期不一致，今日新增待确认",
      };
    }
    const attempted =
      !!check?.checkedAt && day(Date.parse(check.checkedAt)) === today;
    const fresh =
      attempted &&
      check.success > 0 &&
      updated &&
      day(Date.parse(updated)) === today;
    const ids = new Set(issue.date === today ? issue.newIds : []);
    const count = issue.jobs.filter(
      (j) =>
        (j.city || "武汉") === city &&
        ids.has(j.id) &&
        active(j, now) &&
        (j.primary ||
          (j.intake === 2027 &&
            j.cityConfirmed &&
            j.publishedDate >= "2026-01-01")),
    ).length;
    const candidates = (issue.leads || []).filter(
      (l) =>
        (l.city || "武汉") === city &&
        active(l, now) &&
        l.primaryCandidate &&
        l.firstSeen === today,
    ).length;
    const priorToday = updated && day(Date.parse(updated)) === today;
    const status = !attempted
      ? "今日尚未更新"
      : !check.success
        ? priorToday
          ? "本次全部来源失败，保留今日上次结果"
          : "今日尚未更新，全部来源读取失败"
        : check.partial
          ? "部分来源失败"
          : "检查完成";
    const summary =
      !fresh && !priorToday
        ? "今日新增待确认"
        : count || candidates
          ? "今日新增 " + count + " 条岗位 · " + candidates + " 条待核线索"
          : !fresh
            ? "上次检查未发现新增"
            : check.partial
              ? "已读取的来源未发现新增"
              : "今日没有新增";
    return { check, updated, status, summary, fresh, count, candidates };
  }
  window.jobModel = {
    daily,
    active,
    examMajor,
    blank,
    match,
    levels,
    categories,
    districts,
    deadline,
    day,
  };
})();
