// Preserve article order and table structure using only reader-safe markup.
function extractNotice($, title) {
  const content = $(".v_news_content,.TRS_Editor,.wp_articlecontent").first();
  const body = (content.length ? content : $("article").first()).clone();
  if (!body.length) return null;
  body
    .find("script,style,noscript,iframe,form,button,nav,svg,template")
    .remove();
  const allowed = new Set(
    "p div span br strong b em i h1 h2 h3 h4 h5 ul ol li table thead tbody tr th td blockquote".split(
      " ",
    ),
  );
  body
    .find("*")
    .toArray()
    .reverse()
    .forEach((el) => {
      const node = $(el);
      if (!allowed.has(el.name)) {
        node.replaceWith(node.contents());
        return;
      }
      for (const key of Object.keys(el.attribs)) {
        if (!(
          /^(td|th)$/.test(el.name) &&
          /^(colspan|rowspan)$/.test(key) &&
          /^\d{1,2}$/.test(el.attribs[key])
        ))
          node.removeAttr(key);
      }
      if (el.name === "table")
        node.attr("style", "width:100%;border-collapse:collapse;");
      if (el.name === "td" || el.name === "th")
        node.attr(
          "style",
          "border:1px solid #cbd8cf;padding:4px;vertical-align:top;",
        );
    });
  if (!body.text().trim()) return null;
  return { title, html: body.html(), capturedAt: new Date().toISOString() };
}
module.exports = extractNotice;
