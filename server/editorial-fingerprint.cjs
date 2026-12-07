// Inputs are the site's own server-rendered templates, not user-supplied HTML.
function editorialFingerprint(html) {
  const links = [];
  const images = [];
  const body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|header|footer|script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  for (const match of body.matchAll(/<(a|img)\b[^>]*>/gi)) {
    const [,tag] = match;
    const attributes = Object.fromEntries([...match[0].matchAll(/\b(href|src|alt)="([^"]*)"/g)]
      .map(([,name,value]) => [name,value]));
    if (tag === 'a' && attributes.href && !attributes.href.startsWith('#')) links.push(attributes.href);
    if (tag === 'img' && attributes.src) images.push([attributes.src, attributes.alt ?? '']);
  }
  const visible = body.replace(/<[^>]*>/g, ' ').replace(/\s+/gu, ' ').trim();
  return JSON.stringify([visible, links, images]);
}
module.exports = { editorialFingerprint };
