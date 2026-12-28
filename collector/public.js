"use strict";
const robots = require("robots-parser");
const agent = "XiaoChenJobBrief";
const headers = {
  "User-Agent": agent + "/1.0 (+https://sdjhgfj.github.io/wuhan-job-morning/)",
};
const policies = new Map();
const lastRequest = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const restricted = () =>
  Object.assign(Error("仅保留公开链接，需人工查看"), { status: 403 });

function sameSite(root, href) {
  try {
    const u = new URL(href);
    const host = (v) => new URL(v).hostname.replace(/^www\./, "");
    return (
      /^https?:$/.test(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.port &&
      host(root) === host(u) &&
      !(new URL(root).protocol === "https:" && u.protocol !== "https:")
    );
  } catch {
    return false;
  }
}
async function rulesFor(origin) {
  const url = origin + "/robots.txt";
  const r = await fetch(url, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(16000),
  });
  if (r.status === 404 || r.status === 410) return robots(url, "");
  if (!r.ok)
    throw Object.assign(Error("访问规则无法读取"), { status: r.status });
  const data = await r.text();
  if (/<html|<!doctype|验证码|访问受限/i.test(data)) throw restricted();
  return robots(url, data);
}
async function publicFetch(href, root = href, redirects = 0) {
  if (!sameSite(root, href) || redirects > 3) throw restricted();
  const origin = new URL(href).origin;
  if (!policies.has(origin)) {
    const loading = rulesFor(origin).catch((error) => {
      policies.delete(origin);
      error.stage = "访问规则";
      throw error;
    });
    policies.set(origin, loading);
  }
  const rules = await policies.get(origin);
  if (!rules.isAllowed(href, agent)) throw restricted();
  const delay = Math.max(1000, 1000 * (rules.getCrawlDelay(agent) || 0));
  if (delay > 30000) throw restricted();
  const start = Math.max(Date.now(), (lastRequest.get(origin) || 0) + delay);
  lastRequest.set(origin, start);
  if (start > Date.now()) await sleep(start - Date.now());
  const r = await fetch(href, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(16000),
  });
  if (
    [301, 302, 303, 307, 308].includes(r.status) &&
    r.headers.get("location")
  ) {
    const next = new URL(r.headers.get("location"), href);
    if (/login|captcha|passport|signin/i.test(next.pathname))
      throw restricted();
    return publicFetch(next.href, root, redirects + 1);
  }
  return r;
}
module.exports = { publicFetch, sameSite };
