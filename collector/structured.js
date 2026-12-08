// Accept employer-published Schema.org JobPosting objects with a Wuhan location.
function postings($, base, hash) {
  const jobs = [];
  function visit(x) {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) {
      x.forEach(visit);
      return;
    }
    if (x["@graph"]) visit(x["@graph"]);
    if (![].concat(x["@type"] || []).includes("JobPosting") || !x.title) return;
    for (const l of [].concat(x.jobLocation || [])) {
      const a = l.address || {},
        location = [a.addressRegion, a.addressLocality, a.streetAddress]
          .filter(Boolean)
          .join(" ");
      const city = ["武汉", "南京"].filter((c) => location.includes(c));
      if (city.length !== 1) continue;
      const unit = x.hiringOrganization?.name || base.unit,
        code = x.identifier?.value || "";
      const raw = x.validThrough || "";
      const end = /^\d{4}-\d{2}-\d{2}$/.test(raw)
        ? raw + "T23:59:59+08:00"
        : raw;
      if (!Number.isFinite(Date.parse(end))) continue;
      jobs.push({
        ...base,
        id: hash(
          [unit, code || x.title, location, x.datePosted || ""].join("|"),
        ),
        unit,
        code,
        title: x.title,
        location,
        city: city[0],
        cityConfirmed: true,
        start: x.datePosted || "",
        end,
        count: x.totalJobOpenings ? String(x.totalJobOpenings) : "",
        apply: base.source,
        rules: {
          verify: String(
            x.qualifications ||
              x.experienceRequirements ||
              "请核对原文中的专业、学历及经历要求",
          )
            .replace(/<[^>]*>/g, " ")
            .slice(0, 1200),
        },
      });
    }
  }
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      visit(JSON.parse($(s).text()));
    } catch {}
  });
  return jobs;
}
module.exports = postings;
