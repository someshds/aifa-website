import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const walk = d => fs.readdirSync(d,{withFileTypes:true}).flatMap(e => ['.git','node_modules','test-results','playwright-report'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d,e.name)) : e.name.endsWith('.html') ? [path.join(d,e.name)] : []);
const pages = walk(root).filter(p => !p.includes('/includes/'));
const indexed = pages.filter(p => !p.endsWith('-v1.0.html') && !['tools-index.html','privacy-policy.html','boxleaguepro-lite.html','roi-calculator.html'].includes(path.basename(p)) && !/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(fs.readFileSync(p,'utf8')));

function imageDimensions(file) {
  const data = fs.readFileSync(file);
  if (data.subarray(1, 4).toString() === 'PNG') return [data.readUInt32BE(16), data.readUInt32BE(20)];
  if (data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < data.length) {
      if (data[offset] !== 0xff) { offset += 1; continue; }
      const marker = data[offset + 1];
      const length = data.readUInt16BE(offset + 2);
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        return [data.readUInt16BE(offset + 7), data.readUInt16BE(offset + 5)];
      }
      offset += 2 + length;
    }
  }
  throw new Error(`Unsupported image: ${file}`);
}

test('indexed pages have core metadata and one H1', () => {
  const failures=[];
  for(const file of indexed){const s=fs.readFileSync(file,'utf8');const rel=path.relative(root,file);for(const [name,re] of [['title',/<title>[^<]+<\/title>/i],['description',/<meta[^>]+name=["']description["']/i],['canonical',/<link[^>]+rel=["']canonical["']/i],['viewport',/<meta[^>]+name=["']viewport["']/i]])if(!re.test(s))failures.push(`${rel}: ${name}`);if(!rel.startsWith('videos/')&&(s.match(/<h1[\s>]/gi)||[]).length!==1)failures.push(`${rel}: h1`)}
  assert.deepEqual(failures,[]);
});

test('site has no stale booking endpoint or insecure links', () => {
  const failures=[];for(const file of pages){const s=fs.readFileSync(file,'utf8'),rel=path.relative(root,file);if(s.includes('api.leadconnectorhq.com/widget/booking/BROmkGCfiVZy4Kgg0sWi'))failures.push(`${rel}: stale booking`);if(/href=["']http:\/\//i.test(s))failures.push(`${rel}: http link`)}assert.deepEqual(failures,[]);
});

test('optional tracking is consent-gated on every HTML page', () => {
  const failures=[];
  for(const file of pages){const s=fs.readFileSync(file,'utf8'),rel=path.relative(root,file);if(!/src=["']\/js\/aifa-tracking\.js/.test(s))failures.push(`${rel}: missing consent gate`);if(/googletagmanager\.com\/(?:gtm\.js|ns\.html)|connect\.facebook\.net\/en_US\/fbevents\.js/.test(s))failures.push(`${rel}: direct tracking embed`)}
  assert.deepEqual(failures,[]);
});

test('local internal links resolve to a tracked page or asset', () => {
  const failures=[];
  for(const file of pages){const s=fs.readFileSync(file,'utf8'),rel=path.relative(root,file);for(const m of s.matchAll(/(?:href|src)=["']([^"']+)["']/gi)){let u=m[1];if(!u||/^(#|https?:|mailto:|tel:|data:|javascript:|about:|\/\/)/i.test(u)||/[{}$]/.test(u))continue;u=u.split(/[?#]/)[0];let target=u.startsWith('/')?path.join(root,u):path.resolve(path.dirname(file),u);if(u.endsWith('/'))target=path.join(target,'index.html');else if(!path.extname(target)&&fs.existsSync(path.join(target,'index.html')))target=path.join(target,'index.html');if(!fs.existsSync(target))failures.push(`${rel}: ${m[1]}`)}}
  assert.deepEqual([...new Set(failures)],[]);
});

test('public pages load shared site chrome with homepage nav IA', () => {
  const nav = fs.readFileSync(path.join(root, 'js/aifa-nav.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'css/site-chrome.css'), 'utf8');
  for (const needle of ['/#how', '/#proof', '/#seats', '/news/', '/email-reimagined/', '/contact.html', '/reviews.html', "var BOOK_CALL_URL = 'https://email-reimagined.com/founder-priority-inbox-demo';", 'AI FUSION', 'aria-expanded', 'site-chrome.css', 'Escape']) {
    assert.ok(nav.includes(needle), `aifa-nav.js missing ${needle}`);
  }
  for (const skipped of ["/strategy-call.html", "/ai-systems-snapshot.html", "/ai-workflow-call-request.html"]) {
    assert.equal(nav.includes(`path === '${skipped}'`), false, `chat widget must load on ${skipped}`);
  }
  assert.ok(css.includes('.aifa-global-nav'), 'site-chrome.css missing nav styles');
  assert.ok(css.includes('[data-theme="dark"]'), 'site-chrome.css missing dark variant');
  assert.ok(css.includes('.aifa-global-footer'), 'site-chrome.css missing footer styles');
  assert.ok(css.includes('.aifa-footer-main'), 'site-chrome.css missing footer layout');
  const failures = [];
  for (const file of pages) {
    const s = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    if (!/src=["'][^"']*aifa-nav\.js/.test(s)) failures.push(`${rel}: missing aifa-nav.js`);
  }
  assert.deepEqual(failures, []);
});

test('homepage preserves integrations and canonical conversion path', () => {
  const s=fs.readFileSync(path.join(root,'index.html'),'utf8')+fs.readFileSync(path.join(root,'js/aifa-form-loader.js'),'utf8');for(const needle of ['lS0nKZSRwsBvI4BUU92p','founder-priority-inbox-demo','Book a free demo','aifa-analytics.js','aifa-tracking.js','application/ld+json','privacy-policy-aifa.html'])assert.ok(s.includes(needle),needle);
});

test('archived reviews are transparent, attributable and do not claim live Google status', () => {
  const reviews=fs.readFileSync(path.join(root,'reviews.html'),'utf8');
  assert.equal((reviews.match(/aria-label="5 out of 5 stars"/g)||[]).length,10);
  for(const reviewer of ['Beth Wild','Aaron','John Bridges','Fiona Felgate','Windelan Eria','Sam Halter','Bernalyn Perez','A G','Adam Shereston','Joanne Looker'])assert.ok(reviews.includes(reviewer),reviewer);
  assert.ok(reviews.includes('former Google Business Profile'));
  assert.ok(reviews.includes('profile is no longer active'));
  assert.doesNotMatch(reviews,/AggregateRating|aggregateRating|ratingCount/);
  assert.doesNotMatch(reviews,/Somesh/i);
  assert.doesNotMatch(reviews,/\[Grant\]/);
  assert.match(reviews,/Working with Grant has been a game-changer/);
});

test('book-a-call page embeds the GHL calendar with email as fallback', () => {
  const page = fs.readFileSync(path.join(root, 'book-a-call.html'), 'utf8');
  const copy = page
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  assert.match(page, /<title>Book a free 15-minute call \| AI Fusion<\/title>/);
  assert.match(page, /<h1>Book a free 15-minute call<\/h1>/);
  assert.equal((page.match(/<h1[\s>]/gi) || []).length, 1);
  assert.match(page, /website, security or AI questions/);
  assert.match(page, /no obligation/i);
  assert.match(page, /ZYqocoHxZrNriUJgAEjg/);
  assert.match(page, /link\.aifusionautomations\.com\/widget\/booking\/ZYqocoHxZrNriUJgAEjg/);
  assert.match(page, /id="ZYqocoHxZrNriUJgAEjg_1"/);
  assert.match(page, /link\.msgsndr\.com\/js\/form_embed\.js/);
  assert.match(page, /Prefer email\?/);
  assert.match(page, /mailto:grant@aifusionautomations\.com/);
  assert.match(page, /href="\/book-a-call\.html"|canonical" href="https:\/\/www\.aifusionautomations\.com\/book-a-call\.html"/);
  assert.doesNotMatch(page, /Grant De Swardt/);
  assert.doesNotMatch(copy.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
  assert.equal(/\*/.test(copy), false, 'book-a-call copy must not use asterisks');
  const contact = fs.readFileSync(path.join(root, 'contact.html'), 'utf8');
  assert.match(contact, /href="\/book-a-call\.html">Book a call<\/a>/);
});

test('contact page embeds the GHL enquiry form with email as fallback', () => {
  const contact = fs.readFileSync(path.join(root, 'contact.html'), 'utf8');
  const nav = fs.readFileSync(path.join(root, 'js/aifa-nav.js'), 'utf8');
  const loader = fs.readFileSync(path.join(root, 'js/aifa-contact-form.js'), 'utf8');
  assert.match(contact, /<title>Contact us \| AI Fusion<\/title>/);
  assert.match(contact, /Grant De Swardt/);
  assert.match(contact, /East Sussex/);
  assert.match(contact, /enquir/);
  assert.match(contact, /t4FnzGSw0lcb4l1PFx8q/);
  assert.match(contact, /Contact AI Fusion Team/);
  assert.match(contact, /form_embed\.js/);
  assert.match(contact, /data-cookie-consent="true"/);
  assert.match(contact, /privacy-policy-aifa\.html/);
  assert.match(contact, /mailto:grant@aifusionautomations\.com/);
  assert.doesNotMatch(contact, /support@/);
  assert.doesNotMatch(contact, /Somesh/i);
  assert.match(contact, /founder-priority-inbox-demo/);
  assert.match(contact, /href="\/book-a-call\.html">Book a call<\/a>/);
  assert.match(loader, /t4FnzGSw0lcb4l1PFx8q/);
  assert.match(nav, /href="\/contact\.html">Contact<\/a>/);
  assert.doesNotMatch(nav, /href="\/#book">Contact<\/a>/);
  assert.match(nav, /function ensureContactInNav/);
  assert.match(nav, /function ensureContactInFooter/);
  assert.match(nav, /CONTACT_HREF = '\/contact\.html'/);
});

test('hardcoded site chrome keeps Contact on pages that retain their own nav or footer', () => {
  const homepage = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const workshops = fs.readFileSync(path.join(root, 'workshops/index.html'), 'utf8');
  const newsHub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');

  assert.match(homepage, /class="aifa-nav-link" href="\/contact\.html">Contact<\/a>/);
  assert.match(homepage, /<footer[\s>]/);
  assert.match(homepage, /href="\/contact\.html">Contact<\/a>/);
  assert.match(homepage, /data-aifa-keep-footer/);
  assert.match(homepage, /href="https:\/\/email-reimagined\.com\/founder-priority-inbox-demo"[^>]*>Book a demo<\/a>/);

  assert.match(workshops, /class="aifa-nav-link" href="\/contact\.html">Contact<\/a>/);
  assert.match(workshops, /href="https:\/\/email-reimagined\.com\/founder-priority-inbox-demo"[^>]*>Book a demo<\/a>/);

  assert.match(newsHub, /data-aifa-keep-footer/);
  assert.match(newsHub, /href="\/contact\.html">Contact<\/a>/);

  const failures = [];
  for (const file of pages) {
    const s = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    if (/class=["']aifa-global-nav["']/.test(s) && !/href=["']\/contact\.html["'][^>]*>Contact</.test(s)) {
      failures.push(`${rel}: hardcoded nav missing Contact`);
    }
    if (/data-aifa-keep-footer/.test(s) && !/href=["']\/contact\.html["'][^>]*>Contact</.test(s)) {
      failures.push(`${rel}: kept footer missing Contact`);
    }
  }
  assert.deepEqual(failures, []);
});

test('demo and webinar CTAs use the live Email Re-imagined funnel URLs', () => {
  const demo = 'https://email-reimagined.com/founder-priority-inbox-demo';
  const webinar = 'https://email-reimagined.com/founder-priority-inbox-16th-october';
  const hop = fs.readFileSync(path.join(root, 'strategy-call.html'), 'utf8');
  const book = fs.readFileSync(path.join(root, 'book.html'), 'utf8');
  const nav = fs.readFileSync(path.join(root, 'js/aifa-nav.js'), 'utf8');

  assert.match(nav, new RegExp(`var BOOK_CALL_URL = '${demo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}';`));
  assert.doesNotMatch(nav, /PLACEHOLDER|AIFA_DEMO_CALENDAR_URL|aifa-15-min-ai-opportunity-call/);
  assert.match(hop, /<h1>Book a free 15-minute demo<\/h1>/);
  assert.equal((hop.match(/<h1[\s>]/gi) || []).length, 1);
  assert.match(hop, /http-equiv="refresh"[^>]+url=https:\/\/email-reimagined\.com\/founder-priority-inbox-demo/);
  assert.match(hop, /location\.replace\('https:\/\/email-reimagined\.com\/founder-priority-inbox-demo'\)/);
  assert.match(hop, /href="https:\/\/email-reimagined\.com\/founder-priority-inbox-demo"/);
  assert.doesNotMatch(hop, /PLACEHOLDER|calendar-embed|aifa-15-min-ai-opportunity-call|go\.aifusionautomations\.com\/founder-priority-inbox/);
  assert.match(book, /http-equiv="refresh"[^>]+url=https:\/\/email-reimagined\.com\/founder-priority-inbox-demo/);
  assert.match(book, /location\.replace\('https:\/\/email-reimagined\.com\/founder-priority-inbox-demo'\)/);

  const failures = [];
  for (const file of pages) {
    const s = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    if (s.includes('PLACEHOLDER') && /AIFA_DEMO|calendar/i.test(s)) failures.push(`${rel}: leftover calendar placeholder`);
    if (s.includes('go.aifusionautomations.com/founder-priority-inbox')) failures.push(`${rel}: leftover go.aifusion webinar URL`);
    if (s.includes('api.leadconnectorhq.com/widget/booking/aifa-15-min-ai-opportunity-call')) failures.push(`${rel}: leftover opportunity-call widget`);
    if (/href=["'][^"']*\/strategy-call\.html["']/.test(s) && !['strategy-call.html', 'book.html'].includes(path.basename(file))) {
      failures.push(`${rel}: Book a demo still points at /strategy-call.html`);
    }
  }
  assert.deepEqual(failures, []);

  const erPages = [
    'email-reimagined/index.html',
    'email-reimagined/webinar.html',
    'email-reimagined/course.html',
    'email-reimagined/shop.html',
    'email-reimagined/done-for-you.html',
    'email-reimagined/changelog/index.html'
  ];
  const erNavStart = /<body[^>]*>\s*<style>\s*\.er-nav\{/;
  const erNavMarkup = /<nav class="er-nav" aria-label="Email Re-imagined">/;
  const erNavLinks = [
    'https://email-reimagined.com/home',
    'https://email-reimagined.com/home#free-guide',
    'https://email-reimagined.com/founder-priority-inbox-16th-october',
    'https://www.aifusionautomations.com/email-reimagined/shop.html',
    'https://www.aifusionautomations.com/email-reimagined/course.html',
    'https://www.aifusionautomations.com/email-reimagined/done-for-you.html',
    'https://email-reimagined.com/founder-priority-inbox-demo'
  ];
  function stripErNav(html, rel) {
    assert.match(html, erNavStart, `${rel} is missing the Email Re-imagined menu as the first body element`);
    assert.match(html, erNavMarkup, `${rel} is missing the Email Re-imagined nav`);
    for (const href of erNavLinks) {
      assert.equal((html.match(new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length >= 2, true, `${rel} is missing nav link ${href}`);
    }
    return html.replace(/<style>\s*\.er-nav[\s\S]*?<\/nav>\s*/, '');
  }
  const webinarPage = stripErNav(fs.readFileSync(path.join(root, 'email-reimagined/webinar.html'), 'utf8'), 'email-reimagined/webinar.html');
  const course = stripErNav(fs.readFileSync(path.join(root, 'email-reimagined/course.html'), 'utf8'), 'email-reimagined/course.html');
  const doneForYou = stripErNav(fs.readFileSync(path.join(root, 'email-reimagined/done-for-you.html'), 'utf8'), 'email-reimagined/done-for-you.html');
  const shop = stripErNav(fs.readFileSync(path.join(root, 'email-reimagined/shop.html'), 'utf8'), 'email-reimagined/shop.html');
  for (const rel of erPages) {
    stripErNav(fs.readFileSync(path.join(root, rel), 'utf8'), rel);
  }
  // Decision 06: course and done-for-you use the undated webinar home CTA and £/$ prices.
  const webinarHome = 'https://email-reimagined.com/home';
  const datedCopy = /Save My Seat|16 October|October 16|19 October|9:00|\[SHOP LINK\]/;
  assert.equal((webinarPage.match(new RegExp(webinar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, 2);
  assert.match(webinarPage, /Save My Seat/);
  assert.equal((course.match(new RegExp(webinarHome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length, 3);
  assert.match(course, /See it on the free webinar/);
  assert.match(course, /£119 \/ \$149, paid once/);
  assert.match(course, /£19 \/ \$27/);
  assert.doesNotMatch(course, datedCopy);
  assert.doesNotMatch(course, />Buy</);
  assert.match(doneForYou, /href="https:\/\/email-reimagined\.com\/home"/);
  assert.match(doneForYou, /£599 \/ \$799/);
  assert.match(doneForYou, /£119 \/ \$149, paid once/);
  assert.match(doneForYou, /£19 \/ \$27/);
  assert.doesNotMatch(doneForYou, datedCopy);
  assert.doesNotMatch(doneForYou, />Buy</);
  assert.match(shop, /href="https:\/\/link\.aifusionautomations\.com\/payment-link\/6ac909cdc0e70c7fefb738e5"/);
  assert.match(shop, /href="https:\/\/link\.aifusionautomations\.com\/payment-link\/6ac8c98bc0e70c7fefb73839"/);
  assert.match(shop, /href="https:\/\/link\.aifusionautomations\.com\/payment-link\/6ac90a13075ea22a20cdd6df"/);
  assert.match(shop, /href="https:\/\/link\.aifusionautomations\.com\/payment-link\/6ac8cc7c075ea22a20cdd622"/);
  assert.match(shop, /Buy in the UK, £19/);
  assert.match(shop, /Buy in the US, \$27/);
  assert.match(shop, /Buy in the UK, £119/);
  assert.match(shop, /Buy in the US, \$149/);
  assert.match(shop, /from £599 \/ \$799/);
  assert.match(shop, /Grant De Swardt/);
  assert.match(shop, /See what's in the course/);
  assert.match(shop, /Not sure yet\? Book a free demo/);
  assert.doesNotMatch(shop, datedCopy);
  assert.doesNotMatch(shop, /#UK_PROMPTS_LINK|#UK_COURSE_LINK/);
  assert.doesNotMatch(shop, />Buy</);
});

test('30 Dec daily brief is the newest hub block and keeps pack copy', () => {
  const fca = fs.readFileSync(path.join(root, 'news/2026-12-30-fca-never-share-bank-logins-ai-agent.html'), 'utf8');
  const gemini = fs.readFileSync(path.join(root, 'news/2026-12-30-google-gemini-4-code-copied.html'), 'utf8');
  const hearing = fs.readFileSync(path.join(root, 'news/2026-12-30-us-house-ai-bosses-hearing.html'), 'utf8');
  const china = fs.readFileSync(path.join(root, 'news/2026-12-30-china-draft-ai-law.html'), 'utf8');
  const codex = fs.readFileSync(path.join(root, 'news/2026-12-30-openai-codex-cloud-iphone-previews.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(fca, /<h1>FCA: never share bank logins with an AI agent<\/h1>/);
  assert.match(fca, /https:\/\/www\.fca\.org\.uk\/news\/press-releases\/fca-urges-consumers-stay-control-ai-agents-invest-their-behalf/);
  assert.match(fca, /https:\/\/www\.aljazeera\.com\/news\/2026\/12\/29\/uk-watchdog-warns-consumers-against-sharing-bank-logins-with-ai-agents/);
  assert.match(fca, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(fca, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(fca, /1 in 8 UK adults \(12%\) would be comfortable letting a personal AI agent invest on their behalf without approving every trade/);
  assert.match(fca, /there's a big difference between asking AI for help and giving it permission to act/);
  assert.match(fca, /The research was run by Attest for the FCA with 667 UK adults in December 2026/);
  assert.match(gemini, /<h1>Google says an attacker copied code from two Gemini 4 models<\/h1>/);
  assert.match(gemini, /https:\/\/blog\.google\/innovation-and-ai\/technology\/safety-security\/unauthorized-exfiltration-testing-environment\//);
  assert.match(gemini, /https:\/\/www\.pcmag\.com\/news\/hacker-steals-copies-of-code-from-2-recent-google-gemini-ai-models/);
  assert.match(gemini, /exploited a vulnerability involving an employee credential/);
  assert.match(gemini, /Gemini 4 Hydrogen and Gemini 4 Carbon/);
  assert.match(hearing, /<h1>Five AI bosses called to a US House hearing on 9 February<\/h1>/);
  assert.match(hearing, /https:\/\/www\.theguardian\.com\/us-news\/2026\/dec\/29\/congressional-hearing-ai-musk-zuckerberg-altman-amodei/);
  assert.match(hearing, /https:\/\/www\.reuters\.com\/world\/us-house-panel-sets-february-hearing-with-leading-ai-executives-2026-12-29\//);
  assert.match(hearing, /The American people want Congress to establish rules of the road for AI/);
  assert.match(hearing, /The hearing has been announced but has not yet taken place/);
  assert.match(china, /<h1>China's first general AI law goes to lawmakers<\/h1>/);
  assert.match(china, /https:\/\/www\.chinadaily\.com\.cn\/a\/202612\/28\/WS6b31c8a6e4b03ebf851a4b4b\.html/);
  assert.match(china, /https:\/\/www\.chinadaily\.com\.cn\/a\/202612\/28\/WS6b327c70e4b03ebf851a4d8f\.html/);
  assert.match(china, /six chapters and 81 articles/);
  assert.match(china, /It is a first reading, not a final law/);
  assert.match(codex, /<h1>OpenAI adds live iPhone and iPad previews to Codex Cloud<\/h1>/);
  assert.match(codex, /https:\/\/9to5mac\.com\/2026\/12\/28\/codex-cloud-iphone-ipad-app-previews\//);
  assert.match(codex, /https:\/\/siliconangle\.com\/2026\/12\/28\/openais-codex-cloud-adds-support-for-live-app-previews-on-iphones-and-ipads\//);
  assert.match(codex, /No Xcode setup required/);
  assert.match(codex, /a Mac running Xcode is still needed to build, sign and install the native app/);
  for (const article of [fca, gemini, hearing, china, codex]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
    assert.match(article, /mailto:grant@aifusionautomations\.com/);
    assert.doesNotMatch(article, /tel:/);
  }
  assert.match(cards, /2026-12-30-fca-never-share-bank-logins-ai-agent\.html/);
  assert.match(cards, /2026-12-30-google-gemini-4-code-copied\.html/);
  assert.match(cards, /2026-12-30-us-house-ai-bosses-hearing\.html/);
  assert.match(cards, /2026-12-30-china-draft-ai-law\.html/);
  assert.match(cards, /2026-12-30-openai-codex-cloud-iphone-previews\.html/);
  assert.match(cards, /FCA: never share bank logins with an AI agent/);
  assert.match(cards, /Google says an attacker copied code from two Gemini 4 models/);
  assert.match(cards, /Five AI bosses called to a US House hearing on 9 February/);
  assert.match(cards, /China's first general AI law goes to lawmakers/);
  assert.match(cards, /OpenAI adds live iPhone and iPad previews to Codex Cloud/);
  assert.match(cards, /1 in 8 UK adults \(12%\) would be comfortable letting a personal AI agent invest on their behalf without approving every trade/);
  assert.match(cards, /Gemini 4 Hydrogen and Gemini 4 Carbon/);
  assert.match(cards, /know which logins and accounts your AI tools can reach/);
  assert.ok(cards.indexOf('2026-12-30-fca-never-share-bank-logins-ai-agent.html') < cards.indexOf('2026-12-22-ippr-ai-110bn-uk-public-finances.html'));
  assert.ok(cards.indexOf('2026-12-22-ippr-ai-110bn-uk-public-finances.html') < cards.indexOf('2026-12-16-uk-plan-for-britain-trusted-ai.html'));
  assert.doesNotMatch(cards, /2026-12-29-/);
  assert.doesNotMatch(cards, /2026-12-28-/);
  assert.doesNotMatch(cards, /2026-12-25-/);
  assert.doesNotMatch(cards, /2026-12-24-/);
  assert.doesNotMatch(cards, /2026-12-23-/);
  assert.doesNotMatch(hub, /Featured brief - 22 Dec 2026/);
  assert.match(hub, /186 archive stories/);
  assert.match(hub, /Latest published brief: 30 Dec 2026/);
  assert.match(hub, /Stay in control of your AI: FCA warns against sharing bank logins with agents, Gemini code copied in Google intrusion, AI bosses called to a US hearing, China's draft AI law, and Codex iPhone previews/);
  assert.match(hub, /Stay in control of what AI can do in your name/);
  assert.match(hub, /30 Dec sources: FCA; Al Jazeera; Google; PCMag; The Guardian \(AFP\); Reuters; China Daily \(Xinhua\); 9to5Mac; SiliconANGLE/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hub, /mailto:grant@aifusionautomations\.com/);
});

test('22 Dec daily brief stays in the hub archive', () => {
  const ippr = fs.readFileSync(path.join(root, 'news/2026-12-22-ippr-ai-110bn-uk-public-finances.html'), 'utf8');
  const claude = fs.readFileSync(path.join(root, 'news/2026-12-22-anthropic-claude-sonnet-opus-5-6.html'), 'utf8');
  const voyager = fs.readFileSync(path.join(root, 'news/2026-12-22-openai-voyager-eim1-agent-test.html'), 'utf8');
  const jfrog = fs.readFileSync(path.join(root, 'news/2026-12-22-jfrog-fake-ai-agent-skills-infostealer.html'), 'utf8');
  const nadella = fs.readFileSync(path.join(root, 'news/2026-12-22-nadella-permanent-tax-cyber-defence.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(ippr, /<h1>IPPR warns AI could open up to a £110bn gap in UK public finances by 2036\/37<\/h1>/);
  assert.match(ippr, /https:\/\/www\.lbc\.co\.uk\/article\/ai-could-blow-110bn-hole-in-public-finances-over-next-decade-government-warned-5HjdpmR_2\//);
  assert.match(ippr, /https:\/\/www\.business-standard\.com\/world-news\/uk-faces-growing-calls-to-tax-ai-before-profits-shift-from-workers-to-bots-126122200200_1\.html/);
  assert.match(ippr, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(ippr, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(ippr, /UK tax revenues could fall by up to £110 billion \(equivalent to 3% of GDP\) in 2036\/37/);
  assert.match(ippr, /employees' tax base dropping by an estimated 8\.5% of GDP/);
  assert.match(ippr, /Nobel prize-winning economist Simon Johnson/);
  assert.match(claude, /<h1>Anthropic releases Claude Sonnet 5\.6 and Opus 5\.6 with 3D Build artifacts<\/h1>/);
  assert.match(claude, /https:\/\/techcrunch\.com\/2026\/12\/21\/anthropic-releases-new-sonnet-and-opus-models-with-enhanced-3d-skills\//);
  assert.match(claude, /keeping pricing unchanged/);
  assert.match(claude, /early testing by Unity Technologies/);
  assert.match(voyager, /<h1>OpenAI rolls out gated Voyager programme for unreleased internal models after halting an experimental agent test<\/h1>/);
  assert.match(voyager, /https:\/\/www\.axios\.com\/2026\/12\/21\/scoop-openai-anthropic-deals-unreleased-models/);
  assert.match(voyager, /https:\/\/www\.bbc\.co\.uk\/news\/articles\/ckqxxjdl92l7o/);
  assert.match(voyager, /experimental internal model called EIM1/);
  assert.match(voyager, /found no evidence of external impact/);
  assert.match(jfrog, /<h1>JFrog uncovers more than 8,000 fake AI coding-agent skills on skills\.sh spreading a Windows infostealer<\/h1>/);
  assert.match(jfrog, /https:\/\/research\.jfrog\.com\/post\//);
  assert.match(jfrog, /https:\/\/www\.vero\.security\/blog\/skills-sh-leaderboard-infostealer/);
  assert.match(jfrog, /LeaderboardCoup/);
  assert.match(jfrog, /about 9,100/);
  assert.match(nadella, /<h1>Microsoft CEO Satya Nadella warns frontier AI could impose a "permanent tax" on cyber defence<\/h1>/);
  assert.match(nadella, /https:\/\/x\.com\/satyanadella\/article\/2134674194805731805/);
  assert.match(nadella, /https:\/\/www\.csoonline\.com\/article\/4263798\/nadella-warns-ai-could-impose-a-permanent-tax-on-cyber-defense\.html/);
  assert.match(nadella, /a permanent tax on the world/);
  assert.match(nadella, /multi-model defence system priced at the cost of compute/);
  for (const article of [ippr, claude, voyager, jfrog, nadella]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-12-22-ippr-ai-110bn-uk-public-finances\.html/);
  assert.match(cards, /2026-12-22-anthropic-claude-sonnet-opus-5-6\.html/);
  assert.match(cards, /2026-12-22-openai-voyager-eim1-agent-test\.html/);
  assert.match(cards, /2026-12-22-jfrog-fake-ai-agent-skills-infostealer\.html/);
  assert.match(cards, /2026-12-22-nadella-permanent-tax-cyber-defence\.html/);
  assert.match(cards, /IPPR warns AI could open up to a £110bn gap in UK public finances by 2036\/37/);
  assert.match(cards, /Anthropic releases Claude Sonnet 5\.6 and Opus 5\.6 with 3D Build artifacts/);
  assert.match(cards, /OpenAI rolls out gated Voyager programme for unreleased internal models after halting an experimental agent test/);
  assert.match(cards, /JFrog uncovers more than 8,000 fake AI coding-agent skills on skills\.sh spreading a Windows infostealer/);
  assert.match(cards, /Microsoft CEO Satya Nadella warns frontier AI could impose a \\"permanent tax\\" on cyber defence/);
  assert.match(cards, /UK tax revenues could fall by up to £110 billion \(equivalent to 3% of GDP\) in 2036\/37/);
  assert.match(cards, /keeping pricing unchanged/);
  assert.match(cards, /vet every third-party skill or plugin/);
  assert.ok(cards.indexOf('2026-12-30-fca-never-share-bank-logins-ai-agent.html') < cards.indexOf('2026-12-22-ippr-ai-110bn-uk-public-finances.html'));
  assert.ok(cards.indexOf('2026-12-22-ippr-ai-110bn-uk-public-finances.html') < cards.indexOf('2026-12-16-uk-plan-for-britain-trusted-ai.html'));
  assert.doesNotMatch(cards, /2026-12-21-/);
  assert.doesNotMatch(cards, /2026-12-18-/);
  assert.doesNotMatch(cards, /2026-12-17-/);
  assert.doesNotMatch(hub, /Featured brief - 16 Dec 2026/);
  assert.doesNotMatch(hub, /Featured brief - 22 Dec 2026/);
  assert.doesNotMatch(hub, /Latest published brief: 22 Dec 2026/);
  assert.match(hub, /22 Dec sources: LBC; Business Standard \(syndicating Bloomberg\); TechCrunch; Axios; BBC News; JFrog Security Research; Vero Security; Satya Nadella on X; CSO Online/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hub, /mailto:grant@aifusionautomations\.com/);
});

test('16 Dec daily brief stays in the hub archive', () => {
  const britain = fs.readFileSync(path.join(root, 'news/2026-12-16-uk-plan-for-britain-trusted-ai.html'), 'utf8');
  const copilot = fs.readFileSync(path.join(root, 'news/2026-12-16-microsoft-copilot-80-million-weekly-users.html'), 'utf8');
  const widgets = fs.readFileSync(path.join(root, 'news/2026-12-16-claude-home-screen-widgets.html'), 'utf8');
  const apple = fs.readFileSync(path.join(root, 'news/2026-12-16-apple-delays-siri-recap-live-rewind.html'), 'utf8');
  const perplexity = fs.readFileSync(path.join(root, 'news/2026-12-16-perplexity-revenue-35-billion-valuation.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(britain, /<h1>UK: Plan for Britain to set four guardrails for "Trusted AI"<\/h1>/);
  assert.match(britain, /https:\/\/www\.gov\.uk\/government\/news\/prime-minister-plan-for-britain-will-treat-ai-as-foundational-to-the-economy/);
  assert.match(britain, /https:\/\/www\.thinkdigitalpartners\.com\/news\/2026\/12\/16\/government-sets-out-safeguards-for-ai-use-in-public-services\//);
  assert.match(britain, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(britain, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(britain, /Four guardrails for Trusted AI: human control, transparency, independent verification and keeping AI from those who would do harm/);
  assert.match(britain, /No 10 \/ GOV\.UK \(15 Dec\): Plan for Britain due Thu 17 Dec/);
  assert.match(copilot, /<h1>Microsoft Copilot passes 80 million commercial weekly users, Bloomberg reports<\/h1>/);
  assert.match(copilot, /https:\/\/www\.investing\.com\/news\/stock-market-news\/microsoft-copilot-hits-80m-weekly-users-more-than-doubling-yoy-5088187/);
  assert.match(copilot, /more than 80 million commercial weekly active users, more than double a year ago/);
  assert.match(copilot, /Bloomberg not fetched directly/);
  assert.match(widgets, /<h1>Claude can now build Home Screen widgets on iPhone, iPad and Android<\/h1>/);
  assert.match(widgets, /https:\/\/claude\.com\/changelog\/home-screen-widgets-from-claude/);
  assert.match(widgets, /https:\/\/techcrunch\.com\/2026\/12\/15\/claude-now-lets-you-create-widgets-on-ios-and-android\//);
  assert.match(widgets, /Requires iOS 26\.4 or later, or Android 12 or later/);
  assert.match(apple, /<h1>Apple delays Siri Recap and Live Rewind on Apple Watch<\/h1>/);
  assert.match(apple, /https:\/\/www\.cnbc\.com\/2026\/12\/14\/apple-delays-siri-recap-live-rewind-apple-watch\.html/);
  assert.match(apple, /https:\/\/www\.theguardian\.com\/technology\/2026\/dec\/16\/apple-watch-release-series-12-ultra-4-live-rewind-siri-summaries-transcripts-privacy/);
  assert.match(apple, /We are delaying the public release of Siri Recap and Live Rewind while we continue to refine them and address feedback from customers and the broader community/);
  assert.match(perplexity, /<h1>Perplexity says revenue is up 4\.5 times and its latest round closed at a 35 billion dollar valuation<\/h1>/);
  assert.match(perplexity, /https:\/\/thenextweb\.com\/news\/perplexity-35bn-valuation-nvidia-srinivas/);
  assert.match(perplexity, /last round closed at \$35bn with "substantial backing" from Nvidia/);
  assert.match(perplexity, /He did not say how much was raised/);
  for (const article of [britain, copilot, widgets, apple, perplexity]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-12-16-uk-plan-for-britain-trusted-ai\.html/);
  assert.match(cards, /2026-12-16-microsoft-copilot-80-million-weekly-users\.html/);
  assert.match(cards, /2026-12-16-claude-home-screen-widgets\.html/);
  assert.match(cards, /2026-12-16-apple-delays-siri-recap-live-rewind\.html/);
  assert.match(cards, /2026-12-16-perplexity-revenue-35-billion-valuation\.html/);
  assert.match(cards, /UK: Plan for Britain to set four guardrails for \\"Trusted AI\\"/);
  assert.match(cards, /Microsoft Copilot passes 80 million commercial weekly users, Bloomberg reports/);
  assert.match(cards, /Claude can now build Home Screen widgets on iPhone, iPad and Android/);
  assert.match(cards, /Apple delays Siri Recap and Live Rewind on Apple Watch/);
  assert.match(cards, /Perplexity says revenue is up 4\.5 times and its latest round closed at a 35 billion dollar valuation/);
  assert.match(cards, /more than 80 million commercial weekly active users, more than double a year ago/);
  assert.match(cards, /Requires iOS 26\.4 or later, or Android 12 or later/);
  assert.match(cards, /whether people know when AI is involved and who they can turn to when it gets something wrong/);
  assert.ok(cards.indexOf('2026-12-16-uk-plan-for-britain-trusted-ai.html') < cards.indexOf('2026-12-15-cma-meta-whatsapp-rival-ai-agents.html'));
  assert.ok(cards.indexOf('2026-12-15-cma-meta-whatsapp-rival-ai-agents.html') < cards.indexOf('2026-11-13-gemini-4-hydrogen-ai-mode.html'));
  assert.ok(cards.indexOf('2026-11-13-gemini-4-hydrogen-ai-mode.html') < cards.indexOf('2026-11-12-ico-ai-assisted-sars.html'));
  assert.ok(cards.indexOf('2026-11-12-ico-ai-assisted-sars.html') < cards.indexOf('2026-11-10-anthropic-claude-fable-mythos-5-2.html'));
  assert.ok(cards.indexOf('2026-11-10-anthropic-claude-fable-mythos-5-2.html') < cards.indexOf('2026-11-06-openai-gpt-6-cyber.html'));
  assert.ok(cards.indexOf('2026-11-06-openai-gpt-6-cyber.html') < cards.indexOf('2026-11-05-bcc-ai-adoption-gdp-modelling.html'));
  assert.ok(cards.indexOf('2026-11-05-bcc-ai-adoption-gdp-modelling.html') < cards.indexOf('2026-10-22-gemini-small-business-hub.html'));
  assert.doesNotMatch(cards, /2026-12-14-/);
  assert.doesNotMatch(cards, /2026-12-13-/);
  assert.doesNotMatch(hub, /Featured brief - 16 Dec 2026/);
  assert.match(hub, /16 Dec sources: GOV\.UK \(Prime Minister's Office\); THINK Digital Partners; Investing\.com \(citing Bloomberg\); Anthropic; TechCrunch; CNBC; The Guardian; TNW/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hub, /mailto:grant@aifusionautomations\.com/);
});

test('15 Dec daily brief stays in the hub archive', () => {
  const cma = fs.readFileSync(path.join(root, 'news/2026-12-15-cma-meta-whatsapp-rival-ai-agents.html'), 'utf8');
  const chatwork = fs.readFileSync(path.join(root, 'news/2026-12-15-chatgpt-merges-chat-and-work.html'), 'utf8');
  const skydive = fs.readFileSync(path.join(root, 'news/2026-12-15-openai-skydive-mac.html'), 'utf8');
  const artex = fs.readFileSync(path.join(root, 'news/2026-12-15-microsoft-artex-ai-hacking-tool.html'), 'utf8');
  const gemini = fs.readFileSync(path.join(root, 'news/2026-12-15-google-gemini-agent-not-uk.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(cma, /<h1>UK CMA orders Meta to let rival AI agents keep working on WhatsApp<\/h1>/);
  assert.match(cma, /https:\/\/www\.gov\.uk\/government\/news\/cma-orders-meta-to-allow-rival-ai-agents-access-to-whatsapp/);
  assert.match(cma, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(cma, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(cma, /do not prejudge the outcome/);
  assert.match(cma, /CMA \(14 Dec\): interim measures; Meta must let rival AI agents operate on WhatsApp on pre-9 Dec terms during the investigation; outcome not prejudged/);
  assert.match(chatwork, /<h1>ChatGPT merges Chat and Work, and ChatGPT and Codex now share one usage allowance<\/h1>/);
  assert.match(chatwork, /https:\/\/learn\.chatgpt\.com\/docs\/whats-new\/chat-and-work/);
  assert.match(chatwork, /text replies on Instant don't count towards it/);
  assert.match(skydive, /<h1>OpenAI launches Skydive, voice or text control of your Mac from ChatGPT<\/h1>/);
  assert.match(skydive, /https:\/\/openai\.com\/index\/meet-skydive\//);
  assert.match(skydive, /https:\/\/help\.openai\.com\/en\/articles\/20001745-using-skydive-on-your-mac/);
  assert.match(skydive, /Rolling out to all Pro users outside the EEA, UK and Switzerland, and all Business Premium users globally/);
  assert.match(artex, /<h1>Microsoft says attackers used an AI hacking tool on a critical flaw it patched on 8 December; Reuters reports about 80 US government bodies hit<\/h1>/);
  assert.match(artex, /https:\/\/www\.microsoft\.com\/en-us\/security\/blog\/2026\/12\/11\/critical-asp-net-iis-vulnerabilities-exploitation-mitigation-microsoft-defender-guidance\//);
  assert.match(artex, /https:\/\/www\.zdnet\.com\/innovation\/us-government-ai-attack-microsoft-iis-vulnerability-nasa\//);
  assert.match(artex, /Practical note: check December updates are installed/);
  assert.match(artex, /about 80 agencies \(Reuters\); 81 servers \(Infrawatch\)/);
  assert.match(gemini, /<h1>Google rolls out a free Gemini agent, not yet in the UK<\/h1>/);
  assert.match(gemini, /https:\/\/blog\.google\/innovation-and-ai\/products\/gemini-app\/new-gemini-agent\//);
  assert.match(gemini, /https:\/\/arstechnica\.com\/ai\/2026\/12\/the-free-gemini-agent-begins-rolling-out-in-gemini-app-today\//);
  assert.match(gemini, /https:\/\/blog\.google\/intl\/en-au\/products\/explore-get-answers\/the-new-gemini-agent-australia\//);
  assert.match(gemini, /excludes the UK and EEA at this time/);
  for (const article of [cma, chatwork, skydive, artex, gemini]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-12-15-cma-meta-whatsapp-rival-ai-agents\.html/);
  assert.match(cards, /2026-12-15-chatgpt-merges-chat-and-work\.html/);
  assert.match(cards, /2026-12-15-openai-skydive-mac\.html/);
  assert.match(cards, /2026-12-15-microsoft-artex-ai-hacking-tool\.html/);
  assert.match(cards, /2026-12-15-google-gemini-agent-not-uk\.html/);
  assert.match(cards, /UK CMA orders Meta to let rival AI agents keep working on WhatsApp/);
  assert.match(cards, /ChatGPT merges Chat and Work, and ChatGPT and Codex now share one usage allowance/);
  assert.match(cards, /OpenAI launches Skydive, voice or text control of your Mac from ChatGPT/);
  assert.match(cards, /Microsoft says attackers used an AI hacking tool on a critical flaw it patched on 8 December; Reuters reports about 80 US government bodies hit/);
  assert.match(cards, /Google rolls out a free Gemini agent, not yet in the UK/);
  assert.match(cards, /Practical note: check December updates are installed/);
  assert.match(cards, /who controls access to the channels you rely on/);
  assert.match(hub, /15 Dec sources: CMA \(GOV\.UK\); ChatGPT Learn; OpenAI; OpenAI Help Center; Microsoft Security Blog; ZDNet \(citing Reuters\); Google; Google Australia blog; Ars Technica/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hub, /mailto:grant@aifusionautomations\.com/);
});

test('13 Nov daily brief stays in the hub archive', () => {
  const hydrogen = fs.readFileSync(path.join(root, 'news/2026-11-13-gemini-4-hydrogen-ai-mode.html'), 'utf8');
  const united = fs.readFileSync(path.join(root, 'news/2026-11-13-united-unauthorised-ai-agents.html'), 'utf8');
  const scribe = fs.readFileSync(path.join(root, 'news/2026-11-13-elevenlabs-scribe-v3.html'), 'utf8');
  const carplay = fs.readFileSync(path.join(root, 'news/2026-11-13-gemini-live-apple-carplay.html'), 'utf8');
  const copilot = fs.readFileSync(path.join(root, 'news/2026-11-13-copilot-sign-in-reminder.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(hydrogen, /<h1>Gemini 4 Hydrogen is now the default in Search's AI Mode<\/h1>/);
  assert.match(hydrogen, /https:\/\/blog\.google\/products-and-platforms\/products\/search\/gemini-4-hydrogen-search-upgrade\//);
  assert.match(hydrogen, /https:\/\/blog\.google\/innovation-and-ai\/models-and-research\/gemini-models\/introducing-gemini-4-hydrogen\//);
  assert.match(hydrogen, /https:\/\/www\.searchenginejournal\.com\/google-gemini-4-hydrogen-default-ai-mode\/597096\//);
  assert.match(hydrogen, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(hydrogen, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hydrogen, /it is now the default model in AI Mode/);
  assert.match(united, /<h1>United Airlines bars unauthorised AI agents from booking its flights<\/h1>/);
  assert.match(united, /https:\/\/www\.united\.com\/en\/us\/fly\/help-center\/digital-trust-center\/artificial-intelligence\/third-party-ai-agents\.html/);
  assert.match(united, /https:\/\/www\.washingtonpost\.com\/travel\/2026\/11\/12\/united-airlines-blocks-ai-agents-booking-flights\//);
  assert.match(united, /bookings made by AI agents before 11 November 2026 won't be cancelled/);
  assert.doesNotMatch(united, /effective 11 November/i);
  assert.match(scribe, /<h1>ElevenLabs launches Scribe v3 and Scribe v3 Live speech-to-text<\/h1>/);
  assert.match(scribe, /https:\/\/elevenlabs\.io\/blog\/scribe-v3/);
  assert.match(scribe, /43% fewer errors \(semantic WER; 31% on standard WER\)/);
  assert.match(scribe, /ElevenLabs' own tests/);
  assert.match(carplay, /<h1>Gemini Live is rolling out to Apple CarPlay<\/h1>/);
  assert.match(carplay, /https:\/\/blog\.google\/innovation-and-ai\/products\/gemini-app\/gemini-on-apple-carplay\//);
  assert.match(carplay, /Gemini Live is rolling out globally on Apple CarPlay/);
  assert.doesNotMatch(carplay, /now on Apple CarPlay/);
  assert.match(copilot, /<h1>Reminder: if you used the older Microsoft Copilot with a personal account, sign in by 31 December<\/h1>/);
  assert.match(copilot, /https:\/\/support\.microsoft\.com\/en-us\/microsoft-365-copilot\/learning\/changes-microsoft-copilot-app/);
  assert.match(copilot, /not new this week, flagged as a practical reminder/);
  assert.match(copilot, /if you used the older Microsoft Copilot with a personal account/);
  assert.match(copilot, /eligible chats and content/);
  assert.match(copilot, /permanently deleted after that date/);
  for (const article of [hydrogen, united, scribe, carplay, copilot]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-11-13-gemini-4-hydrogen-ai-mode\.html/);
  assert.match(cards, /2026-11-13-united-unauthorised-ai-agents\.html/);
  assert.match(cards, /2026-11-13-elevenlabs-scribe-v3\.html/);
  assert.match(cards, /2026-11-13-gemini-live-apple-carplay\.html/);
  assert.match(cards, /2026-11-13-copilot-sign-in-reminder\.html/);
  assert.match(cards, /Gemini 4 Hydrogen is now the default in Search's AI Mode/);
  assert.match(cards, /United Airlines bars unauthorised AI agents from booking its flights/);
  assert.match(cards, /ElevenLabs launches Scribe v3 and Scribe v3 Live speech-to-text/);
  assert.match(cards, /Gemini Live is rolling out to Apple CarPlay/);
  assert.match(cards, /Reminder: if you used the older Microsoft Copilot with a personal account, sign in by 31 December/);
  assert.match(cards, /43% fewer errors \(semantic WER; 31% on standard WER\)/);
  assert.match(cards, /ElevenLabs' own tests/);
  assert.match(cards, /bookings made by AI agents before 11 November 2026 won't be cancelled/);
  assert.match(cards, /Make your business easy for AI to read, and decide where it's allowed to act/);
  assert.doesNotMatch(cards, /effective 11 November/i);
  assert.match(hub, /13 Nov sources: Google; Search Engine Journal; United Airlines; The Washington Post; ElevenLabs; Microsoft Support/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hub, /mailto:grant@aifusionautomations\.com/);
});

test('12 Nov daily brief stays in the hub archive', () => {
  const ico = fs.readFileSync(path.join(root, 'news/2026-11-12-ico-ai-assisted-sars.html'), 'utf8');
  const claude = fs.readFileSync(path.join(root, 'news/2026-11-12-claude-interactive-connectors.html'), 'utf8');
  const voice = fs.readFileSync(path.join(root, 'news/2026-11-12-chatgpt-voice-retirement.html'), 'utf8');
  const vapi = fs.readFileSync(path.join(root, 'news/2026-11-12-vapi-agent-loop.html'), 'utf8');
  const nod = fs.readFileSync(path.join(root, 'news/2026-11-12-n8n-nod.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(ico, /<h1>ICO publishes guidance on AI-assisted subject access requests<\/h1>/);
  assert.match(ico, /https:\/\/ico\.org\.uk\/for-organisations\/uk-gdpr-guidance-and-resources\/subject-access-requests\/subject-access-requests-generated-by-artificial-intelligence\//);
  assert.match(ico, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(ico, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(ico, /isn't invalid just because someone used AI to draft it/);
  assert.match(claude, /<h1>Claude can now open your apps beside the chat and work in them<\/h1>/);
  assert.match(claude, /https:\/\/claude\.com\/resources\/articles\/interactive-connectors-full-tool/);
  assert.match(claude, /Anthropic announcement, 10 November 2026 \("Starting today"\)/);
  assert.match(claude, /Rolling out on the web and Claude desktop app on all plans/);
  assert.match(voice, /<h1>OpenAI is retiring ChatGPT's Advanced and Standard voice on 11 December<\/h1>/);
  assert.match(voice, /https:\/\/help\.openai\.com\/en\/articles\/20001638-retiring-advanced-and-standard-voice-in-chatgpt/);
  assert.match(voice, /https:\/\/help\.openai\.com\/en\/articles\/6825453-chatgpt-release-notes/);
  assert.match(voice, /anyone who selected them will default to Live voice/);
  assert.match(vapi, /<h1>Vapi opens early access to Agent Loop for self-improving voice agents<\/h1>/);
  assert.match(vapi, /https:\/\/vapi\.ai\/blog\/agent-loop-launch/);
  assert.match(vapi, /Agent Loop is in early access, with general availability planned for early 2027/);
  assert.match(nod, /<h1>n8n Labs releases Nod, an open-source personal agent<\/h1>/);
  assert.match(nod, /https:\/\/blog\.n8n\.io\/meet-nod\//);
  assert.match(nod, /https:\/\/github\.com\/n8n-io\/nod/);
  assert.match(nod, /some early testers found tasks cost more than expected/);
  assert.match(nod, /the approval check is itself a model and can make mistakes/);
  for (const article of [ico, claude, voice, vapi, nod]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-11-12-ico-ai-assisted-sars\.html/);
  assert.match(cards, /2026-11-12-claude-interactive-connectors\.html/);
  assert.match(cards, /2026-11-12-chatgpt-voice-retirement\.html/);
  assert.match(cards, /2026-11-12-vapi-agent-loop\.html/);
  assert.match(cards, /2026-11-12-n8n-nod\.html/);
  assert.match(cards, /ICO publishes guidance on AI-assisted subject access requests/);
  assert.match(cards, /Claude can now open your apps beside the chat and work in them/);
  assert.match(cards, /OpenAI is retiring ChatGPT's Advanced and Standard voice on 11 December/);
  assert.match(cards, /Vapi opens early access to Agent Loop for self-improving voice agents/);
  assert.match(cards, /n8n Labs releases Nod, an open-source personal agent/);
  assert.match(cards, /Keep things simple and clear, and keep a person approving anything that matters/);
  assert.match(cards, /anyone who selected them will default to Live voice/);
  assert.match(cards, /Agent Loop is in early access/);
  assert.match(cards, /Starting today/);
  assert.match(hub, /12 Nov sources: ICO; Anthropic; OpenAI Help Center; Vapi; n8n/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(hub, /mailto:grant@aifusionautomations\.com/);
});

test('10 Nov daily brief stays in the hub archive', () => {
  const fable = fs.readFileSync(path.join(root, 'news/2026-11-10-anthropic-claude-fable-mythos-5-2.html'), 'utf8');
  const ember = fs.readFileSync(path.join(root, 'news/2026-11-10-meta-muse-ember.html'), 'utf8');
  const otter = fs.readFileSync(path.join(root, 'news/2026-11-10-otter-ai-27-languages.html'), 'utf8');
  const wyndham = fs.readFileSync(path.join(root, 'news/2026-11-10-wyndham-app-password.html'), 'utf8');
  const policy = fs.readFileSync(path.join(root, 'news/2026-11-10-anthropic-usage-policy-update.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(fable, /<h1>Anthropic releases Claude Fable 5\.2 and Claude Mythos 5\.2<\/h1>/);
  assert.match(fable, /https:\/\/www\.anthropic\.com\/claude-fable-and-mythos-5-2/);
  assert.match(fable, /https:\/\/www\.cnbc\.com\/2026\/11\/09\/anthropic-claude-fable-5-2-mythos-5-2\.html/);
  assert.match(fable, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(fable, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(fable, /CNBC reports this is 20% less than 5\.1/);
  assert.match(ember, /<h1>Meta launches Muse Ember, a low-cost model for repeat agent work<\/h1>/);
  assert.match(ember, /https:\/\/research\.meta\.ai\/blog\/muse-ember/);
  assert.match(ember, /these are Meta's own comparisons/);
  assert.match(otter, /<h1>Otter\.ai adds 27 languages, with language-switching transcription coming soon<\/h1>/);
  assert.match(otter, /13 new languages are available now/);
  assert.match(otter, /14 are coming soon/);
  assert.match(wyndham, /<h1>Wyndham app password exposed customer database, TechCrunch reports<\/h1>/);
  assert.match(wyndham, /no evidence of any unauthorised access/);
  assert.match(policy, /<h1>Anthropic's updated Usage Policy takes effect on Thursday 12 November<\/h1>/);
  assert.match(policy, /https:\/\/www\.anthropic\.com\/news\/2026-usage-policy-update/);
  assert.match(policy, /takes effect on 12 November/);
  for (const article of [fable, ember, otter, wyndham, policy]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-11-10-anthropic-claude-fable-mythos-5-2\.html/);
  assert.match(cards, /2026-11-10-meta-muse-ember\.html/);
  assert.match(cards, /2026-11-10-otter-ai-27-languages\.html/);
  assert.match(cards, /2026-11-10-wyndham-app-password\.html/);
  assert.match(cards, /2026-11-10-anthropic-usage-policy-update\.html/);
  assert.match(cards, /Anthropic releases Claude Fable 5\.2 and Claude Mythos 5\.2/);
  assert.match(cards, /Meta launches Muse Ember, a low-cost model for repeat agent work/);
  assert.match(cards, /Otter\.ai adds 27 languages, with language-switching transcription coming soon/);
  assert.match(cards, /Wyndham app password exposed customer database, TechCrunch reports/);
  assert.match(cards, /Anthropic's updated Usage Policy takes effect on Thursday 12 November/);
  assert.match(hub, /10 Nov sources: Anthropic and CNBC \(Fable \/ Mythos 5\.2\)/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
});

test('6 Nov daily brief stays in the hub archive', () => {
  const openai = fs.readFileSync(path.join(root, 'news/2026-11-06-openai-gpt-6-cyber.html'), 'utf8');
  const palo = fs.readFileSync(path.join(root, 'news/2026-11-06-palo-alto-clutch-agent-security-talks.html'), 'utf8');
  const dropbox = fs.readFileSync(path.join(root, 'news/2026-11-06-dropbox-tigris-dbx-agent-cloud.html'), 'utf8');
  const perplexity = fs.readFileSync(path.join(root, 'news/2026-11-06-perplexity-teammates-launch.html'), 'utf8');
  const mistral = fs.readFileSync(path.join(root, 'news/2026-11-06-mistral-studio-managed-agents-apps.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(openai, /<h1>OpenAI launches GPT-6 Cyber for authorised vulnerability research<\/h1>/);
  assert.match(openai, /https:\/\/openai\.com\/index\/introducing-gpt-6-cyber/);
  assert.match(openai, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(openai, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(palo, /<h1>Palo Alto Networks in talks to buy Clutch Security for about \$500m<\/h1>/);
  assert.match(palo, /https:\/\/techcrunch\.com\/2026\/11\/05\/palo-alto-networks-in-talks-to-buy-ai-agent-security-startup-clutch-for-500m\//);
  assert.match(dropbox, /<h1>Dropbox plans to acquire Tigris Data for about \$350m to back DBX Agent Cloud<\/h1>/);
  assert.match(dropbox, /https:\/\/blog\.dropbox\.com\/topics\/company\/dropboxs-next-chapter/);
  assert.match(dropbox, /https:\/\/techcrunch\.com\/2026\/11\/05\/dropbox-acquires-tigris-data-for-350m-to-bolster-its-ai-iinfrastructure\//);
  assert.match(perplexity, /<h1>Perplexity launches Teammates — always-on agents for ongoing work<\/h1>/);
  assert.match(perplexity, /https:\/\/www\.perplexity\.ai\/hub\/blog\/teammates-are-agents-for-complex-ongoing-work/);
  assert.match(mistral, /<h1>Mistral expands Studio with managed agents and enterprise apps<\/h1>/);
  assert.match(mistral, /https:\/\/mistral\.ai\/news\/build-with-studio\//);
  for (const article of [openai, palo, dropbox, perplexity, mistral]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-11-06-openai-gpt-6-cyber\.html/);
  assert.match(cards, /2026-11-06-palo-alto-clutch-agent-security-talks\.html/);
  assert.match(cards, /2026-11-06-dropbox-tigris-dbx-agent-cloud\.html/);
  assert.match(cards, /2026-11-06-perplexity-teammates-launch\.html/);
  assert.match(cards, /2026-11-06-mistral-studio-managed-agents-apps\.html/);
  assert.match(cards, /OpenAI GPT-6 Cyber for authorised scoped vulnerability research \(5 Nov\)\./);
  assert.match(cards, /Palo Alto Networks in talks to buy Clutch Security ~\$500m \(5 Nov\)\./);
  assert.match(cards, /Dropbox plans to acquire Tigris Data ~\$350m for DBX Agent Cloud \(5 Nov\)\./);
  assert.match(cards, /Perplexity Teammates always-on work agents \(4–5 Nov\)\./);
  assert.match(cards, /Mistral Studio managed agents and enterprise apps \(5 Nov\)\./);
  assert.match(hub, /6 Nov sources: OpenAI \(GPT-6 Cyber\)/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
});

test('5 Nov daily brief stays in the hub archive', () => {
  const bcc = fs.readFileSync(path.join(root, 'news/2026-11-05-bcc-ai-adoption-gdp-modelling.html'), 'utf8');
  const fireworks = fs.readFileSync(path.join(root, 'news/2026-11-05-fireworks-era4-chesterfield-uk-open-models.html'), 'utf8');
  const openwork = fs.readFileSync(path.join(root, 'news/2026-11-05-openwork-advisoryai-adviser-ai.html'), 'utf8');
  const images = fs.readFileSync(path.join(root, 'news/2026-11-05-openai-images-2-6-gifs-chatgpt.html'), 'utf8');
  const wired = fs.readFileSync(path.join(root, 'news/2026-11-05-wired-uk-ai-400bn-google-commissioned-figure.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(bcc, /<h1>BCC: wider AI adoption could push UK GDP more than 10% higher by 2031<\/h1>/);
  assert.match(bcc, /https:\/\/www\.britishchambers\.org\.uk\/news\/2026\/11\/wider-ai-adoption-could-boost-gdp-by-10\//);
  assert.match(bcc, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  assert.match(bcc, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
  assert.match(fireworks, /<h1>Fireworks contracts Era4's 5MW Chesterfield site for UK-hosted open models<\/h1>/);
  assert.match(openwork, /<h1>Openwork expands AI tools for advisers with AdvisoryAI<\/h1>/);
  assert.match(images, /<h1>OpenAI launches Images 2\.6 with animated GIFs in ChatGPT<\/h1>/);
  assert.match(wired, /<h1>WIRED: UK's £400bn AI boost figure mainly came from a Google-commissioned report<\/h1>/);
  for (const article of [bcc, fireworks, openwork, images, wired]) {
    const body = article.split('<article class="article-body">')[1].split('</article>')[0];
    assert.doesNotMatch(body, /\*/);
    assert.doesNotMatch(body.replace(/grant@aifusionautomations\.com/gi, ''), /Grant/i);
    assert.doesNotMatch(body, /<strong>/);
  }
  assert.match(cards, /2026-11-05-bcc-ai-adoption-gdp-modelling\.html/);
  assert.match(cards, /2026-11-05-fireworks-era4-chesterfield-uk-open-models\.html/);
  assert.match(cards, /2026-11-05-openwork-advisoryai-adviser-ai\.html/);
  assert.match(cards, /2026-11-05-openai-images-2-6-gifs-chatgpt\.html/);
  assert.match(cards, /2026-11-05-wired-uk-ai-400bn-google-commissioned-figure\.html/);
  assert.match(cards, /BCC modelling: wider AI adoption could lift UK GDP &gt;10% by 2031 \(4 Nov\)\./);
  assert.match(hub, /5 Nov sources: British Chambers of Commerce \(AI adoption GDP modelling\)/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
});

test('22 Oct daily brief stays in the hub archive', () => {
  const gemini = fs.readFileSync(path.join(root, 'news/2026-10-22-gemini-small-business-hub.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  const hub = fs.readFileSync(path.join(root, 'news/index.html'), 'utf8');
  assert.match(gemini, /<h1>Google launches a Gemini hub for small business owners<\/h1>/);
  assert.match(gemini, /https:\/\/blog\.google\/innovation-and-ai\/products\/gemini-app\/new-tools-small-business-owners\//);
  assert.match(cards, /2026-10-22-gemini-small-business-hub\.html/);
  assert.match(cards, /2026-10-22-mistral-voxtral-3-voice-agents\.html/);
  assert.match(cards, /2026-10-22-openai-google-cloud-model-garden\.html/);
  assert.match(cards, /2026-10-22-ai-fraud-warning-home-office-abta\.html/);
  assert.match(cards, /2026-10-22-sail-taskforce-datacentre-compact\.html/);
  assert.match(hub, /22 Oct sources: Google \(Gemini small-business hub\)/);
  assert.match(hub, /https:\/\/www\.aifusionautomations\.com\/book-a-call\.html/);
});

test('PHP2Shell standalone article stays on the 22 Oct hub and keeps source links', () => {
  const article = fs.readFileSync(path.join(root, 'news/2026-10-22-php2shell-small-business-websites.html'), 'utf8');
  const cards = fs.readFileSync(path.join(root, 'news/brief-cards-1.js'), 'utf8');
  assert.match(article, /<h1>PHP2Shell: what the web's biggest security scramble means for your small business website<\/h1>/);
  assert.match(article, /https:\/\/www\.cnbc\.com\/2026\/10\/21\/government-websites-go-dark-as-software-flaw-sparks-security-scramble\.html/);
  assert.match(article, /https:\/\/www\.techtarget\.com\/cybersecurity\/news\/366652444\/PHP2Shell-22M-exposed-servers-at-risk-as-emergency-patches-released/);
  assert.match(article, /https:\/\/www\.bbc\.com\/news\/articles\/cmly0lg3w5x2o/);
  assert.match(article, /https:\/\/www\.rootshellsecurity\.net\/exploitcenter\/velmas-kev-report-october-2026\//);
  assert.match(article, /og:image" content="https:\/\/www\.aifusionautomations\.com\/news\/img\/2026-10-13-longer-running-agents\.jpg"/);
  const body = article.split('<article class="article-body">')[1].split('</article>')[0];
  assert.doesNotMatch(body, /\*/);
  assert.match(cards, /2026-10-22-php2shell-small-business-websites\.html/);
});

test('sitemap contains every indexed canonical URL and no noindex URL', () => {
  const xml=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');for(const file of indexed){const rel=path.relative(root,file).replaceAll(path.sep,'/');if(rel==='404.html')continue;const url=rel==='index.html'?'https://www.aifusionautomations.com/':rel.endsWith('/index.html')?`https://www.aifusionautomations.com/${rel.slice(0,-10)}`:`https://www.aifusionautomations.com/${rel}`;assert.ok(xml.includes(`<loc>${url}</loc>`),rel)}
});

test('news imagery uses the reproducible AI Fusion editorial-card system', () => {
  const imageDir = path.join(root, 'news/img');
  const sourceDir = path.join(imageDir, 'editorial-source');
  const generator = fs.readFileSync(path.join(root, 'scripts/generate_editorial_cards.py'), 'utf8');
  const imageNames = fs.readdirSync(imageDir).filter(name => /\.(?:png|jpe?g)$/i.test(name));
  const sourceNames = fs.readdirSync(sourceDir).filter(name => name.endsWith('.png'));

  assert.ok(imageNames.length >= 120, 'expected the complete news-image archive to be present');
  assert.deepEqual(sourceNames.sort(), ['devices.png','finance.png','government.png','hardware.png','infrastructure.png','research.png','security.png','workplace.png']);
  for (const needle of ['AI FUSION', 'NEWS + INSIGHT', 'Regenerated', 'metadata_by_image']) {
    assert.ok(generator.includes(needle), `editorial generator missing ${needle}`);
  }

  const newsPages = fs.readdirSync(path.join(root, 'news')).filter(name => name.endsWith('.html'));
  const missing = [];
  const hubCropReferences = [];
  for (const name of newsPages) {
    const source = fs.readFileSync(path.join(root, 'news', name), 'utf8');
    for (const match of source.matchAll(/\/news\/img\/([^?"']+)/g)) {
      if (!fs.existsSync(path.join(imageDir, path.basename(match[1])))) missing.push(`${name}: ${match[1]}`);
    }
  }
  for (const name of fs.readdirSync(path.join(root, 'news')).filter(name => /^brief-cards-\d+\.js$/.test(name))) {
    const source = fs.readFileSync(path.join(root, 'news', name), 'utf8');
    if (/-hub\.(?:png|jpe?g)/i.test(source)) hubCropReferences.push(name);
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(hubCropReferences, [], 'hub must use full landscape compositions without portrait cropping');

  const badDimensions = imageNames.flatMap(name => {
    const actual = imageDimensions(path.join(imageDir, name));
    const expected = name.includes('-hub.') ? [750, 1122] : [1376, 768];
    return actual[0] === expected[0] && actual[1] === expected[1] ? [] : [`${name}: ${actual.join('x')}`];
  });
  assert.deepEqual(badDimensions, [], 'unexpected editorial-card dimensions');
});
