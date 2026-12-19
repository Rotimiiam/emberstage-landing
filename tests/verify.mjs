// Focused source/mock-DOM checks. No browser, native device, network or cloud execution.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
const base=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public'), read=name=>fs.readFileSync(path.join(base,name),'utf8');
const html=read('index.html'),css=read('film.css'),filmSource=read('film.js'),clockSource=read('film-clock.js');
assert(!/story-reading|approval.pending|\breview\b|noindex|View this static scene|story-options-link|scroll-cue/i.test(html),'No shipped review section/copy or visible bottom options row');
assert.match(html,/<link rel="canonical" href="https:\/\/emberstage.live\/">/);
assert.match(html,/<title>Emberstage — Live streaming and production for streamers<\/title>/);
const head=html.slice(0,html.indexOf('</head>'));
const social=new Map([...head.matchAll(/<meta property="([^"]+)" content="([^"]*)">/g)].map(match=>[match[1],match[2]]));
assert.equal(social.get('og:type'),'website');
assert.equal(social.get('og:url'),'https://emberstage.live/');
assert.equal(social.get('og:title'),head.match(/<title>([^<]+)<\/title>/)[1]);
assert.equal(social.get('og:description'),head.match(/<meta name="description" content="([^"]+)">/)[1]);
assert.equal(social.get('og:image'),'https://emberstage.live/native-logo.png');
assert.equal(social.get('og:image:type'),'image/png');
assert.ok(social.get('og:image:alt')?.includes('Emberstage'));
const socialImage=fs.readFileSync(path.join(base,'native-logo.png'));
assert.equal(socialImage.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
assert.equal(Number(social.get('og:image:width')),socialImage.readUInt32BE(16));
assert.equal(Number(social.get('og:image:height')),socialImage.readUInt32BE(20));
assert.equal(createHash('sha256').update(socialImage).digest('hex'),'c2bb6419e55e799675ee2ebaf047da114a1a233edc5d29a69a7062c10a48f4c1');
assert.match(html,/id="static-scene-entry" href="#camera">Explore the six scenes without motion/);
assert.match(html,/aria-live="off"/);assert.match(html,/id="user-announcement" role="status" aria-live="polite"/);
assert.match(css,/\.story-options:focus-within/);assert.match(css,/html\.film-reduced #film-runway\{height:100svh\}/);
assert.match(html,/<div class="playback"><button id="playback-toggle" type="button">Pause<\/button><\/div>/,'Persistent visible Pause/Play button must ship in hero chrome without aria-pressed');
assert(!/id="replay"/.test(html));
assert.equal((html.match(/class="monitor-plane"/g)||[]).length,1);
assert.match(css,/left:180.5px;top:145.5px;width:127px;height:77.5px/);
assert.match(css,/font:600 76px\/78px "IBM Plex Sans"/);
assert.match(html,/<\/main><\/div><footer class="site-footer"/,'Only legitimate footer follows film');
assert.match(html,/href="\/pricing"/);assert.match(html,/href="\/downloads"/);assert.match(html,/href="\/docs"/);assert.match(html,/href="\/status"/);assert.match(html,/href="\/support"/);
const pricing=read('pricing.html');assert(!/<script\b|<form\b|releases\/download|checkout\//i.test(pricing));
assert.match(pricing,/href="pricing\.css\?v=20261217-pricing-css"/,'Pricing page must link dedicated pricing.css');
assert(!/film\.css/.test(pricing),'Pricing page must not reference film.css');
assert.match(pricing,/₦5,000/);assert.match(pricing,/\$10/);assert.match(pricing,/\$11/);
assert(!/₦3,000|Paid checkout is not available yet\./i.test(pricing),'Pricing page must not ship stale ₦3,000 or unavailable checkout copy');
const termsHtml=read('terms.html');
for(const [label,pageHtml] of [['pricing.html',pricing],['terms.html',termsHtml]]){
 assert.match(pageHtml,/7 days/i,`${label} must publish 7-day refund window`);
 assert.match(pageHtml,/5 to 10 business days/i,`${label} must publish 5 to 10 business day refund timeline`);
 assert.match(pageHtml,/Visa[\s\S]*Mastercard[\s\S]*Verve/i,`${label} must publish accepted payment methods`);
 assert.match(pageHtml,/Starter Free/i,`${label} must describe Starter Free downgrade behavior`);
 assert.match(pageHtml,/support@emberstage\.live/i,`${label} must include support@emberstage.live refund contact`);
}
assert.match(termsHtml,/Americas and Rest of World/i,'terms.html must publish Rest-of-World USD billing rule');
// Downloads (approved Stitch 07a86c84ce8c46568626cafd48e425d6): Desk for Windows
// v0.2.0 is published via GitHub Releases on this repo; macOS/Linux Desk installers
// remain unpublished. No checkout/script/form may ship there. The Desk Windows
// release link plus the separate OBS plugin product's verified GitHub Releases
// links are the only release-download hrefs (document order). OBS links point
// at the obs-v0.1.0-beta.8 mirror on this repo (beta.8 is the published
// upstream build; beta.9 rebuild pending upstream CI run 49085208344).
const downloads=read('downloads.html');
assert.match(downloads,/<script src="downloads\.js\?v=20261217-cache-headers" defer><\/script>/,'Downloads page must load versioned external downloads.js with defer');
assert(!/<script\b|<form\b|checkout\//i.test(downloads.replace(/<script src="downloads\.js\?v=20261217-cache-headers" defer><\/script>/,'')),'Downloads page must not ship inline/extra scripts, form or checkout');
assert.match(downloads,/Desk for Windows is available now/);
assert(downloads.indexOf('data-os="windows"')!==-1&&downloads.indexOf('data-os="windows"')<downloads.indexOf('data-os="macos"')&&downloads.indexOf('data-os="macos"')<downloads.indexOf('data-os="linux"'),'Windows Desk card must precede macOS and Linux in DOM order');
assert.equal((downloads.match(/href="#obs-heading"/g)||[]).length,2,'macOS and Linux Desk cards must link to #obs-heading');
assert.equal((downloads.match(/data-os-badge hidden/g)||[]).length,6,'All three Desk cards and three OBS rows must include pre-rendered hidden detected-OS badges');
const releaseDownloads=['https://github.com/Rotimiiam/emberstage-landing/releases/download/desk-windows-v0.2.0/EmberstageDesk-Windows-0.2.0.zip','https://github.com/Rotimiiam/emberstage-landing/releases/download/obs-v0.1.0-beta.8/Emberstage-Setup.exe','https://github.com/Rotimiiam/emberstage-landing/releases/download/obs-v0.1.0-beta.8/Emberstage-macOS.dmg','https://github.com/Rotimiiam/emberstage-landing/releases/download/obs-v0.1.0-beta.8/Emberstage-Linux.tar.gz'];
assert.deepEqual([...downloads.matchAll(/href="(https:\/\/github\.com\/[^"]*\/releases\/download\/[^"]*)"/g)].map(match=>match[1]),releaseDownloads,'Only the verified Desk Windows and three OBS plugin release links may appear on Downloads');
const expectedSha256=[
 'd0b5036b4d5a1c87e2b1c4b696a73d121521f0d01e776cba16f005d33c6e1a6d',
 '3b81e88c9b45ca4cf558cdfdc2d20c4e194ea6083cba32f9891600fe67c65101',
 'd98ef96c8e31bfdbda9e19cc2989ddc13576a3b0ac723fb19a11af1e9ff55f11',
 '8af99b16b8f5bb808ecc79f3602a4fbe7275143a591c163bd0cf4efe2eedb296',
];
assert.match(downloads,/href="https:\/\/github\.com\/Rotimiiam\/emberstage-landing\/releases\/tag\/desk-windows-v0\.2\.0"/,'Windows Desk card must link to desk-windows-v0.2.0 release notes');
assert.match(downloads,/Windows 10\/11 \(x64\), WebView2, 8 GB RAM, DirectX 12 \/ Vulkan GPU, 1\.5 GB free disk/,'Windows Desk card must list architecture, WebView2, RAM, GPU, and disk requirements');
for(const size of ['18.1 MB','30.8 MB','23.4 MB'])assert.ok(downloads.includes(size),`Downloads page must list OBS installer size ${size}`);
assert.equal((downloads.match(/OBS Studio 31\+/g)||[]).length,3,'All three OBS plugin rows must list OBS Studio 31+ requirement');
assert.deepEqual([...downloads.matchAll(/data-copy-sha256="([0-9a-f]{64})"/g)].map(match=>match[1]),expectedSha256,'Desk Windows and all three OBS rows must expose verified SHA-256 copy buttons');
for(const hash of expectedSha256)assert.ok(downloads.includes(`<code class="sha256-value">${hash}</code>`),`Downloads page must render SHA-256 ${hash} in <code>`);
assert.match(downloads,/href="mailto:support@emberstage\.live"/,'Verified support alias must ship on Downloads');
assert.match(downloads,/href="\/status"/,'Downloads page must link to /status');
assert.match(downloads,/href="\/support"/,'Downloads page must link to /support');
assert.match(downloads,/href="\/docs\/obs-plugin-guide"/,'Downloads OBS panel must link to /docs/obs-plugin-guide');
assert.match(downloads,/href="docs\.css\?v=20261217-docs-search"/,'Downloads page stylesheet');
for(const guide of ['docs/index.html','docs/desk-quickstart.html','docs/portal-guide.html','docs/migration-guide.html','docs/obs-plugin-guide.html','docs/troubleshooting.html']){
 const page=read(guide);
 assert.match(page,/<script src="\/docs-search\.js\?v=20261218-search-index" defer><\/script>/,`${guide} must load versioned deferred /docs-search.js`);
 assert(!/<script\b|<form\b/i.test(page.replace(/<script src="\/docs-search\.js\?v=20261218-search-index" defer><\/script>/,'')),`${guide} must not ship inline/extra scripts or forms`);
 assert.match(page,/href="\/docs\/troubleshooting"/,`${guide} footer must link to /docs/troubleshooting`);
 assert.match(page,/href="\/status"/,`${guide} footer must link to /status`);
 assert.match(page,/href="\/support"/,`${guide} footer must link to /support`);
 assert.match(page,/href="(?:\.\.\/)?docs\.css\?v=20261217-docs-search"/,`${guide} stylesheet`);
}
assert.match(read('docs/troubleshooting.html'),/href="mailto:support@emberstage\.live"/,'Troubleshooting #contact-support must retain mailto:support@emberstage.live fallback');
const statusPage=read('status.html');
assert(!/<script\b|<form\b/i.test(statusPage),'Status page must stay script/form-free');
assert.match(statusPage,/127\.0\.0\.1:8787\/health/,'Status page must explain internal-only Managed Relay check');
assert.match(statusPage,/href="\/docs\/troubleshooting"/,'Status page must link /docs/troubleshooting');
assert.match(statusPage,/href="\/support"/,'Status page must link /support');
const supportPage=read('support.html');
assert.match(supportPage,/<script src="support\.js\?v=20261218-support" defer><\/script>/,'Support page must load deferred versioned support.js');
assert(!/<script\b|<form\b/i.test(supportPage.replace(/<script src="support\.js\?v=20261218-support" defer><\/script>/,'')),'Support page must not ship inline/extra scripts or <form>');
assert.match(supportPage,/href="\/status"/,'Support page must link /status');
assert.match(supportPage,/href="\/docs\/troubleshooting#dropped-frames"/,'Support page must link top troubleshooting anchors');
assert.match(supportPage,/Never include your device contribution key/,'Support page must include security redaction warning');
assert.match(read('docs/desk-quickstart.html'),/href="\/docs\/migration-guide"/,'Desk Quickstart must link to /docs/migration-guide');
// Localization W1/W2 + RTL wave: generated locale trees (AI-draft beta;
// ar ships dir="rtl", all other locales dir="ltr"; EN sources carry no dir
// attribute, i.e. the LTR default).
const localeBase=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../locales');
// Derived from locales/<lang>/meta.json presence (W5a generalization): adding
// a locale directory automatically extends parity/hreflang/switcher checks.
const localeLangs=fs.readdirSync(localeBase,{withFileTypes:true}).filter(e=>e.isDirectory()&&e.name!=='en'&&fs.existsSync(path.join(localeBase,e.name,'meta.json'))).map(e=>e.name).sort();
const localeLabels=['English',...localeLangs.map(lang=>JSON.parse(fs.readFileSync(path.join(localeBase,lang,'meta.json'),'utf8')).nativeLabel)];
const tokensOf=value=>(value.match(/\{[^}]+\}/g)??[]).sort().join(',');
const codeBlocksOf=text=>[...text.matchAll(/<code\b[^>]*>[\s\S]*?<\/code>|<pre\b[^>]*>[\s\S]*?<\/pre>/gi)].map(m=>m[0]);
const localePageSpecs=[
 {dict:'pricing',source:'pricing.html',canonical:'pricing',out:'pricing.html'},
 {dict:'downloads',source:'downloads.html',canonical:'downloads',out:'downloads.html'},
 {dict:'docs-index',source:'docs/index.html',canonical:'docs',out:'docs/index.html'},
 {dict:'docs-desk-quickstart',source:'docs/desk-quickstart.html',canonical:'docs/desk-quickstart',out:'docs/desk-quickstart.html'},
 {dict:'docs-portal-guide',source:'docs/portal-guide.html',canonical:'docs/portal-guide',out:'docs/portal-guide.html'},
 {dict:'docs-migration-guide',source:'docs/migration-guide.html',canonical:'docs/migration-guide',out:'docs/migration-guide.html'},
 {dict:'docs-obs-plugin-guide',source:'docs/obs-plugin-guide.html',canonical:'docs/obs-plugin-guide',out:'docs/obs-plugin-guide.html'},
 {dict:'docs-troubleshooting',source:'docs/troubleshooting.html',canonical:'docs/troubleshooting',out:'docs/troubleshooting.html'},
 {dict:'status',source:'status.html',canonical:'status',out:'status.html'},
 {dict:'support',source:'support.html',canonical:'support',out:'support.html'},
 {dict:'privacy',source:'privacy.html',canonical:'privacy',out:'privacy.html'},
 {dict:'terms',source:'terms.html',canonical:'terms',out:'terms.html'},
];
const legalCognates=new Set(['mobileMenu.summary','nav.downloads','footer.contact','footer.status','footer.support','contact.title']);
for(const spec of localePageSpecs){
 const page=spec.dict;
 const enDict=JSON.parse(fs.readFileSync(path.join(localeBase,'en',`${page}.json`),'utf8'));
 const source=read(spec.source);
 const used=[...new Set([...source.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)].map(m=>m[1]))].sort();
 assert.deepEqual(used,Object.keys(enDict).sort(),`${page}: en.json must match template data-i18n keys exactly`);
 assert.match(source,/hreflang="x-default"/,`${page}: EN hreflang block incl. x-default`);
  assert.match(source,/<html lang="en">/,`${page}: EN html lang=en with no dir attribute (LTR default)`);
  assert(!/<html[^>]*\bdir="rtl"/.test(source),`${page}: EN must not ship dir=rtl`);
 assert.match(source,new RegExp(`<link rel="canonical" href="https://emberstage\\.live/${spec.canonical}">`),`${page}: EN canonical`);
 for(const label of localeLabels)assert.ok(source.includes(`>${label}<`),`${page}: EN switcher label ${label}`);
 const enCodeBlocks=codeBlocksOf(source);
 for(const lang of localeLangs){
  const meta=JSON.parse(fs.readFileSync(path.join(localeBase,lang,'meta.json'),'utf8'));
  assert.equal(meta.beta,true,`${lang} stays beta (AI draft) until native review`);
  // RTL wave (intentional flip): ar is RTL, every other locale stays LTR.
   assert.equal(meta.dir,lang==='ar'?'rtl':'ltr',`${lang} layout direction from meta.json`);
   assert.equal(meta.preloadFont??'IBMPlexSans.woff2',lang==='ar'?'NotoSansArabic-Regular.woff2':'IBMPlexSans.woff2',`${lang} primary preload font from meta.json`);
  const dict=JSON.parse(fs.readFileSync(path.join(localeBase,lang,`${page}.json`),'utf8'));
  assert.deepEqual(Object.keys(dict).sort(),Object.keys(enDict).sort(),`${lang}/${page}: key parity with en`);
  for(const key of Object.keys(enDict)){
   assert.equal(tokensOf(dict[key]),tokensOf(enDict[key]),`${lang}/${page}: placeholders for ${key}`);
   if((page==='terms'||page==='privacy')&&!legalCognates.has(key)){
    assert.notEqual(dict[key],enDict[key],`${lang}/${page}: ${key} must not match English verbatim`);
   }
  }
  const text=read(`${lang}/${spec.out}`);
  if(spec.dict==='downloads'){
   assert.match(text,/<script src="\/downloads\.js\?v=20261217-cache-headers" defer><\/script>/,`${lang}/${page} must load versioned external /downloads.js with defer`);
   assert(!/<script\b|<form\b/i.test(text.replace(/<script src="\/downloads\.js\?v=20261217-cache-headers" defer><\/script>/,'')),`${lang}/${page} must not ship inline/extra scripts or forms`);
   assert.match(text,new RegExp(`href="/${lang}/docs/obs-plugin-guide"`),`${lang}/${page} must link localized OBS Plugin Guide`);
  }else if(spec.dict==='support'){
   assert.match(text,/<script src="\/support\.js\?v=20261218-support" defer><\/script>/,`${lang}/${page} must load versioned external /support.js with defer`);
   assert(!/<script\b|<form\b/i.test(text.replace(/<script src="\/support\.js\?v=20261218-support" defer><\/script>/,'')),`${lang}/${page} must not ship inline/extra scripts or forms`);
   assert.match(text,new RegExp(`href="/${lang}/status"`),`${lang}/${page} must link localized /status`);
  }else if(spec.canonical.startsWith('docs')){
   assert.match(text,/<script src="\/docs-search\.js\?v=20261218-search-index" defer><\/script>/,`${lang}/${page} must load versioned deferred /docs-search.js`);
   assert(!/<script\b|<form\b/i.test(text.replace(/<script src="\/docs-search\.js\?v=20261218-search-index" defer><\/script>/,'')),`${lang}/${page} must not ship inline/extra scripts or forms`);
   assert.match(text,new RegExp(`href="/${lang}/docs/troubleshooting"`),`${lang}/${page} footer must link localized Troubleshooting`);
   assert.match(text,new RegExp(`href="/${lang}/status"`),`${lang}/${page} footer must link localized Status`);
   assert.match(text,new RegExp(`href="/${lang}/support"`),`${lang}/${page} footer must link localized Support`);
  }else{
   assert(!/<script\b|<form\b/i.test(text),`${lang}/${page} must stay script/form-free`);
  }
  assert(!/data-i18n/.test(text),`${lang}/${page} must not ship data-i18n attributes`);
  if(spec.dict!=='privacy')assert(!/paystack/i.test(text),`${lang}/${page} must not leak payment-processor names`);
  assert.deepEqual(codeBlocksOf(text),enCodeBlocks,`${lang}/${page}: <code>/<pre> contents must be byte-identical to EN`);
  assert.equal((text.match(/<html lang="/g)||[]).length,1,`${lang}/${page} single html element`);
  assert.match(text,new RegExp(`<html lang="${lang}" dir="${meta.dir}">`),`${lang}/${page} lang/dir`);
  assert.match(text,new RegExp(`<link rel="canonical" href="https://emberstage\\.live/${lang}/${spec.canonical}">`),`${lang}/${page} canonical`);
  for(const alt of ['en',...localeLangs,'x-default']){
   const target=alt==='x-default'?'en':alt;
   assert.match(text,new RegExp(`<link rel="alternate" hreflang="${alt}" href="https://emberstage\\.live/${target==='en'?'':target+'/'}${spec.canonical}">`),`${lang}/${page} hreflang ${alt}`);
  }
  for(const label of localeLabels)assert.ok(text.includes(`>${label}<`),`${lang}/${page} switcher label ${label}`);
  for(const code of ['en',...localeLangs]){
   const href=code==='en'?`/${spec.canonical}`:`/${code}/${spec.canonical}`;
   assert.ok(text.includes(`href="${href}"`),`${lang}/${page} switcher href ${href}`);
  }
 }
}
// Canonical privacy policy disclosure checks (must match runtime behavior in emberstage/server/src).
const privacyHtml=read('privacy.html');
assert(!/basic request timing/i.test(privacyHtml),'public/privacy.html must not claim basic request timing');
assert(!/(?<!not\s)collects?\s+browser performance tracing/i.test(privacyHtml),'public/privacy.html must not claim browser performance tracing is collected');
assert.match(privacyHtml,/does not collect browser performance tracing/i,'public/privacy.html must state browser performance tracing is not collected');
assert.match(privacyHtml,/other open tabs/i,'public/privacy.html must disclose cross-tab diagnostics shutdown');
assert.match(privacyHtml,/signing out, or signing in with a different account/i,'public/privacy.html must disclose account-scoped diagnostics reset');
assert.match(privacyHtml,/24 hours[\s\S]*30 days[\s\S]*90 days/,'public/privacy.html must publish 24-hour, 30-day, and 90-day retention windows');
assert.match(privacyHtml,/Workspace → Account data and privacy/,'public/privacy.html must document self-service privacy controls');
assert.match(privacyHtml,/AWS S3 and CloudFront/,'public/privacy.html must disclose AWS S3 and CloudFront for Desk updates');
assert.match(privacyHtml,/updates\.emberstage\.live/,'public/privacy.html must name updates.emberstage.live for Desk updates');
assert.match(privacyHtml,/Desk Settings → General → Updates/,'public/privacy.html must document Desk Settings → General → Updates opt-out path');
assert.match(privacyHtml,/Paystack/,'public/privacy.html must disclose Paystack as the active payment sub-processor');
assert.match(privacyHtml,/scrubbed panic crash reports/i,'public/privacy.html must disclose scrubbed panic crash reports for Desk diagnostics');
assert(!/shares redacted diagnostic markers only/i.test(privacyHtml),'public/privacy.html must not claim Desk shares redacted diagnostic markers only');
assert.match(privacyHtml,/Art\. 6\(1\)/,'public/privacy.html must cite GDPR Art. 6(1) lawful bases');
assert.match(privacyHtml,/Standard Contractual Clauses/,'public/privacy.html must disclose Standard Contractual Clauses for international transfers');
assert.match(privacyHtml,/withdraw consent/i,'public/privacy.html must disclose the right to withdraw consent');
assert.match(privacyHtml,/restriction of processing/i,'public/privacy.html must disclose the right to restriction of processing');
assert.match(privacyHtml,/object to processing/i,'public/privacy.html must disclose the right to object to processing');
assert.match(privacyHtml,/lodge a complaint with .*supervisory authority/i,'public/privacy.html must disclose the right to lodge a complaint with a supervisory authority');
// Active subprocessor registry (must stay aligned with emberstage/server/src runtime integrations).
const ACTIVE_SUBPROCESSORS=[
 {name:'Amazon Web Services',sections:['sharing']},
 {name:'UpCloud',sections:['sharing']},
 {name:'Cloudflare',sections:['sharing']},
 {name:'Sentry',sections:['sharing']},
 {name:'Paystack',sections:['sharing']},
 {name:'Google/YouTube',sections:['sharing']},
 {name:'Microsoft Azure (Azure OpenAI Whisper)',sections:['data','sharing']},
];
const GDPR_ART13_PRIVACY_KEYS=[
 'lawfulBases.title',
 'lawfulBases.p1',
 'lawfulBases.li1',
 'lawfulBases.li2',
 'lawfulBases.li3',
 'lawfulBases.li4',
 'lawfulBases.li5',
 'sharing.p4',
 'retention.p3',
];
const sectionOf=(html,id)=>{
 const m=html.match(new RegExp(`<section id="${id}">[\\s\\S]*?<\\/section>`));
 return m?m[0]:'';
};
for(const lang of ['en',...localeLangs]){
 const privacyDict=JSON.parse(fs.readFileSync(path.join(localeBase,lang,'privacy.json'),'utf8'));
 for(const key of GDPR_ART13_PRIVACY_KEYS){
  assert(typeof privacyDict[key]==='string'&&privacyDict[key].trim().length>0,`locales/${lang}/privacy.json must define non-empty GDPR Art. 13 key ${key}`);
 }
}
for(const rel of ['privacy.html',...localeLangs.map(lang=>`${lang}/privacy.html`)]){
 const html=read(rel);
 assert.match(html,/<time datetime="2026-12-19">/,`public/${rel} must show updated timestamp 2026-12-19`);
 const lawfulSection=sectionOf(html,'lawful-bases');
 assert(lawfulSection.length>0,`public/${rel} must include #lawful-bases section`);
 assert.equal((lawfulSection.match(/<li\b/g)||[]).length,5,`public/${rel} #lawful-bases must list all 5 processing categories`);
 const sharingSection=sectionOf(html,'sharing');
 assert(sharingSection.length>0,`public/${rel} must include #sharing section`);
 assert.equal((sharingSection.match(/<p\b/g)||[]).length,4,`public/${rel} #sharing must include international transfer notice (sharing.p4)`);
 const retentionSection=sectionOf(html,'retention');
 assert(retentionSection.length>0,`public/${rel} must include #retention section`);
 assert.equal((retentionSection.match(/<p\b/g)||[]).length,3,`public/${rel} #retention must include GDPR Art. 13 rights notice (retention.p3)`);
 for(const sub of ACTIVE_SUBPROCESSORS){
  for(const secId of sub.sections){
   const secHtml=sectionOf(html,secId);
   assert(secHtml.includes(sub.name),`public/${rel} #${secId} must disclose active subprocessor ${sub.name}`);
  }
 }
}
const staleTimingClaim=/basic request timing|توقيت الطلبات الأساسي|grundlegende Anfragezeiten|tiempos básicos de solicitud|temps de requête de base|lokacin buƙata na asali|oge arịrịọ bụ isi|tempos básicos de solicitação|àkókò ìbéèrè ìpìlẹ̀/i;
for(const lang of localeLangs){
 const localizedPrivacy=read(`${lang}/privacy.html`);
 assert(!staleTimingClaim.test(localizedPrivacy),`${lang}/privacy.html must not claim basic request timing`);
 assert.match(localizedPrivacy,/<code>updates\.emberstage\.live<\/code>/,`${lang}/privacy.html must disclose updates.emberstage.live`);
 assert.match(localizedPrivacy,/Desk Settings → General → Updates/,`${lang}/privacy.html must document Desk Settings → General → Updates opt-out path`);
 assert.match(localizedPrivacy,/Paystack/,`${lang}/privacy.html must disclose Paystack as the active payment sub-processor`);
}
// Desk quickstart copy regression checks: must reflect Windows v0.2.0 availability across all locales.
const staleDeskCopy=/Desk installers are not yet published|Public Desk installers are not yet published|لم تُنشر مثبتات Desk|Desk-Installer sind noch nicht veröffentlicht|Öffentliche Desk-Installer sind noch nicht veröffentlicht|Los instaladores(?: públicos)? de Desk aún no están publicados|Les installeurs(?: publics)? Desk ne sont pas encore publiés|Ba a buga masu girka Desk(?: na jama'a)? ba tukuna|A bịdọghị itinye ndị nrụnye Desk ọhụrụ|Ndị nrụnye Desk ọha na eze adịghị ọhụrụ|Os instaladores(?: públicos)? do Desk ainda não foram publicados|A ṣì ní fi àwọn ìfíṣhomọ́lẹ̀ Desk jáde|Àwọn ìfíṣhomọ́lẹ̀ Desk gbogbogbò kò sí ní báyìí/i;
for(const rel of ['docs/desk-quickstart.html',...localeLangs.map(lang=>`${lang}/docs/desk-quickstart.html`)]){
 const qsHtml=read(rel);
 assert(!staleDeskCopy.test(qsHtml),`public/${rel} must not claim all Desk installers are unpublished`);
 assert.match(qsHtml,/Emberstage Desk v0\.2\.0/,`public/${rel} must reference published Windows v0.2.0 Desk build`);
}
// WCAG 2.2 SC 1.3.1 / SC 1.4.10 / SC 2.1.1 / SC 2.4.7: docs tables must stay display: table inside a focusable scroll region.
{
 const docsCss=read('docs.css');
 assert.match(docsCss,/\.doc-table-wrap\s*\{[^}]*overflow-x:\s*auto\b/,`public/docs.css must define .doc-table-wrap with overflow-x: auto`);
 assert.match(docsCss,/\.doc-table-wrap:focus-visible[^{]*\{[^}]*outline:/,`public/docs.css must style .doc-table-wrap:focus-visible with a visible outline`);
 assert(!/\.doc-table\s*\{[^}]*display:\s*block\b/.test(docsCss),`public/docs.css must not set display: block on .doc-table`);
 for(const [docRel,sectionId,headingId] of [
  ['docs/desk-quickstart.html','settings-map','settings-map-heading'],
  ['docs/portal-guide.html','members-roles','members-roles-heading'],
  ['docs/migration-guide.html','concept-mapping','concept-mapping-heading'],
  ['docs/troubleshooting.html','quick-index','quick-index-heading'],
  ['docs/obs-plugin-guide.html','installers','installers-heading'],
 ]){
  for(const rel of [docRel,...localeLangs.map(lang=>`${lang}/${docRel}`)]){
   const docHtml=read(rel);
   const tableCount=(docHtml.match(/<table\s+class="doc-table">/g)||[]).length;
   assert(tableCount>0,`public/${rel} must contain at least one .doc-table`);
   const wrappedCount=(docHtml.match(new RegExp(`<div class="doc-table-wrap" tabindex="0" role="region" aria-labelledby="${headingId}">\\s*<table class="doc-table">[\\s\\S]*?<\\/table>\\s*<\\/div>`,'g'))||[]).length;
   assert.equal(wrappedCount,tableCount,`public/${rel} must wrap every .doc-table in <div class="doc-table-wrap" tabindex="0" role="region" aria-labelledby="${headingId}">`);
   assert.match(docHtml,new RegExp(`<section class="doc-section" id="${sectionId}"[\\s>]`),`public/${rel} must preserve section id="${sectionId}" for TOC links`);
   assert.match(docHtml,new RegExp(`<h2 id="${headingId}"[\\s>]`),`public/${rel} must define <h2 id="${headingId}"> matching aria-labelledby`);
  }
 }
 // Dynamic guard: every .doc-table across all docs pages and all locales must sit in a focusable .doc-table-wrap region whose aria-labelledby matches an element id in the same file.
 for(const spec of localePageSpecs.filter(s=>s.canonical.startsWith('docs'))){
  for(const rel of [spec.source,...localeLangs.map(lang=>`${lang}/${spec.out}`)]){
   const docHtml=read(rel);
   const tableCount=(docHtml.match(/<table\b[^>]*\bclass="[^"]*\bdoc-table\b[^"]*"[^>]*>/g)||[]).length;
   if(tableCount===0)continue;
   const wrappedMatches=[...docHtml.matchAll(/<div class="doc-table-wrap" tabindex="0" role="region" aria-labelledby="([^"]+)">\s*<table\b[^>]*\bclass="[^"]*\bdoc-table\b[^"]*"[^>]*>[\s\S]*?<\/table>\s*<\/div>/g)];
   assert.equal(wrappedMatches.length,tableCount,`public/${rel} must wrap every .doc-table in a focusable .doc-table-wrap region`);
   for(const match of wrappedMatches){
    const labelId=match[1];
    const escapedId=labelId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    assert.match(docHtml,new RegExp(`<[a-z][a-z0-9]*\\b[^>]*\\bid="${escapedId}"[\\s>]`,'i'),`public/${rel} aria-labelledby="${labelId}" must reference an element id in the same file`);
   }
  }
 }
}
// Downloads progressive-enhancement OS detection checks (mock DOM via vm).
{
 const downloadsJs=read('downloads.js');
 assert(!/[^\x00-\x7F]/.test(downloadsJs),'public/downloads.js must remain strictly ASCII');
 function runDownloadsDetect(navigatorMock){
  const makeNode=os=>{
   const classes=new Set();
   const badge={hidden:true};
   return{
    os,classes,badge,
    getAttribute:name=>name==='data-os'?os:null,
    classList:{add:c=>classes.add(c),contains:c=>classes.has(c)},
    querySelector:sel=>sel==='[data-os-badge]'?badge:null,
   };
  };
  const nodes=['windows','macos','linux','windows','macos','linux'].map(makeNode);
  const document={querySelectorAll:sel=>sel==='[data-os]'?nodes:[]};
  const ctx={document,navigator:navigatorMock};
  vm.createContext(ctx);
  vm.runInContext(downloadsJs,ctx);
  return nodes;
 }
 const cases=[
  ['windows',{userAgentData:{platform:'Windows'}}],
  ['windows',{platform:'Win32',userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}],
  ['macos',{userAgentData:{platform:'macOS'}}],
  ['macos',{platform:'MacIntel',maxTouchPoints:0,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'}],
  ['linux',{userAgentData:{platform:'Linux'}}],
  ['linux',{platform:'Linux x86_64',userAgent:'Mozilla/5.0 (X11; Linux x86_64)'}],
  [null,{userAgentData:{platform:'Android'},platform:'Linux armv8l',userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8)'}],
  [null,{platform:'Linux armv8l',userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8)'}],
  [null,{platform:'iPhone',userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'}],
  [null,{platform:'MacIntel',maxTouchPoints:5,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'}],
  [null,{platform:'',userAgent:'CustomBot/1.0'}],
 ];
 for(const [expected,nav] of cases){
  const nodes=runDownloadsDetect(nav);
  for(const node of nodes){
   const shouldMatch=expected!==null&&node.os===expected;
   assert.equal(node.classes.has('os-match'),shouldMatch,`downloads.js os-match mismatch for ${JSON.stringify(nav)} on ${node.os}`);
   assert.equal(node.badge.hidden,!shouldMatch,`downloads.js badge visibility mismatch for ${JSON.stringify(nav)} on ${node.os}`);
  }
 }
 // Copy-button behavior: clipboard write + label toggle + status live region + fallback selection.
 function runDownloadsCopy(clipboardMock){
  const hash='d0b5036b4d5a1c87e2b1c4b696a73d121521f0d01e776cba16f005d33c6e1a6d';
  const copiedMsg='SHA-256 checksum copied to clipboard.';
  const selectedMsg='SHA-256 checksum selected. Press Ctrl+C or Cmd+C to copy.';
  const copyLabel={hidden:false};
  const copiedLabel={hidden:true};
  const classes=new Set();
  const codeNode={tagName:'CODE',textContent:hash};
  const parentNode={querySelector:sel=>sel==='code'?codeNode:null};
  const btn={
   parentNode,
   getAttribute:name=>name==='data-copy-sha256'?hash:null,
   querySelector:sel=>sel==='[data-copy-label]'?copyLabel:sel==='[data-copied-label]'?copiedLabel:null,
   classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
  };
  const childSpan={closest:sel=>sel==='[data-copy-sha256]'?btn:null};
  const statusWrites=[];
  let statusText='';
  const statusEl={
   get textContent(){return statusText;},
   set textContent(v){statusText=String(v);statusWrites.push(statusText);},
  };
  const msgNodes={
   '[data-copy-msg="copied"]':{textContent:copiedMsg},
   '[data-copy-msg="selected"]':{textContent:selectedMsg},
   '[data-copy-status]':statusEl,
  };
  const listeners={};
  let selectedNode=null;
  const ranges=[];
  const selection={removeAllRanges(){ranges.length=0;},addRange(r){ranges.push(r);}};
  const timers=[];
  let nextTimerId=1;
  const document={
   querySelector:sel=>msgNodes[sel]??null,
   querySelectorAll:()=>[],
   addEventListener:(type,fn)=>(listeners[type]??=[]).push(fn),
   createRange:()=>({selectNodeContents(n){selectedNode=n;}}),
  };
  const win={getSelection:()=>selection};
  const ctx={
   document,
   window:win,
   navigator:clipboardMock?{clipboard:clipboardMock}:{},
   setTimeout:(fn,ms)=>{const entry={id:nextTimerId++,fn,ms,cleared:false};timers.push(entry);return entry.id;},
   clearTimeout:id=>{const entry=timers.find(t=>t.id===id);if(entry)entry.cleared=true;},
  };
  vm.createContext(ctx);
  vm.runInContext(downloadsJs,ctx);
  return {
   click(){for(const fn of listeners.click??[])fn({target:childSpan});},
   flushTimers(ms){for(const t of [...timers]){if(!t.cleared&&t.ms===ms){t.cleared=true;t.fn();}}},
   copyLabel,copiedLabel,classes,timers,statusEl,statusWrites,copiedMsg,selectedMsg,
   getSelectedNode:()=>selectedNode,
   getRangeCount:()=>ranges.length,
   codeNode,hash,
  };
 }
 // 1. Sync clipboard write announces status, toggles labels, and resets visually without re-announcing.
 {
  const written=[];
  const syncCopy=runDownloadsCopy({writeText:val=>{written.push(val);}});
  syncCopy.click();
  assert.deepEqual(written,[syncCopy.hash],'downloads.js copy button must write data-copy-sha256 to clipboard');
  assert.equal(syncCopy.copyLabel.hidden,true,'Copy label hides after copy');
  assert.equal(syncCopy.copiedLabel.hidden,false,'Copied label shows after copy');
  assert.equal(syncCopy.classes.has('is-copied'),true,'Button receives is-copied class');
  assert.equal(syncCopy.statusEl.textContent,'','Status region clears before async announcement');
  syncCopy.flushTimers(0);
  assert.equal(syncCopy.statusEl.textContent,syncCopy.copiedMsg,'Status region announces localized copied message');
  const writesBeforeReset=syncCopy.statusWrites.length;
  syncCopy.flushTimers(2000);
  assert.equal(syncCopy.copyLabel.hidden,false,'Copy label restores after timeout');
  assert.equal(syncCopy.copiedLabel.hidden,true,'Copied label hides after timeout');
  assert.equal(syncCopy.classes.has('is-copied'),false,'is-copied class removed after timeout');
  assert.equal(syncCopy.statusWrites.length,writesBeforeReset,'2000ms visual reset must not write to status region');
  // Repeated copy clears and re-announces reliably.
  syncCopy.click();
  assert.equal(syncCopy.statusEl.textContent,'','Repeated copy clears status region before re-announcing');
  syncCopy.flushTimers(0);
  assert.equal(syncCopy.statusEl.textContent,syncCopy.copiedMsg,'Repeated copy re-announces copied message');
 }
 // 2. Async Promise clipboard resolve announces status and resets silently.
 {
  const written=[];
  const asyncCopy=runDownloadsCopy({writeText:val=>{written.push(val);return Promise.resolve();}});
  asyncCopy.click();
  await Promise.resolve();
  assert.deepEqual(written,[asyncCopy.hash],'Async copy writes hash to clipboard');
  asyncCopy.flushTimers(0);
  assert.equal(asyncCopy.statusEl.textContent,asyncCopy.copiedMsg,'Async clipboard success announces copied message');
  const writesBeforeReset=asyncCopy.statusWrites.length;
  asyncCopy.flushTimers(2000);
  assert.equal(asyncCopy.copyLabel.hidden,false,'Async copy label restores after timeout');
  assert.equal(asyncCopy.statusWrites.length,writesBeforeReset,'Async 2000ms visual reset must remain silent');
 }
 // 3. Rejected clipboard Promise falls back to selecting <code> and announces fallback status.
 {
  const rejectedCopy=runDownloadsCopy({writeText:()=>Promise.reject(new Error('denied'))});
  rejectedCopy.click();
  await Promise.resolve();
  assert.equal(rejectedCopy.getSelectedNode(),rejectedCopy.codeNode,'Rejected clipboard selects sibling <code>');
  assert.equal(rejectedCopy.getRangeCount(),1,'Rejected clipboard adds selection range');
  assert.equal(rejectedCopy.copyLabel.hidden,false,'Copy label stays visible on clipboard rejection');
  rejectedCopy.flushTimers(0);
  assert.equal(rejectedCopy.statusEl.textContent,rejectedCopy.selectedMsg,'Clipboard rejection announces localized fallback message');
 }
 // 4. Fallback selects sibling <code> and announces fallback status when navigator.clipboard is unavailable.
 {
  const noClipboard=runDownloadsCopy(null);
  noClipboard.click();
  assert.equal(noClipboard.getSelectedNode(),noClipboard.codeNode,'Fallback selects sibling <code> text when clipboard is unavailable');
  assert.equal(noClipboard.getRangeCount(),1,'Fallback adds selection range');
  assert.equal(noClipboard.copyLabel.hidden,false,'Copy label stays visible on fallback');
  noClipboard.flushTimers(0);
  assert.equal(noClipboard.statusEl.textContent,noClipboard.selectedMsg,'Missing clipboard API announces localized fallback message');
 }
}
// Docs build-time search index and deferred client search checks (all 9 locales + mock DOM via vm).
{
 const docsSearchJs=read('docs-search.js');
 assert(!/[^\x00-\x7F]/.test(docsSearchJs),'public/docs-search.js must remain strictly ASCII');
 let totalIndexBytes=0;
 for(const lang of ['en',...localeLangs]){
  const rel=lang==='en'?'docs/search-index.json':`${lang}/docs/search-index.json`;
  const raw=read(rel);
  const rawBytes=Buffer.byteLength(raw,'utf8');
  totalIndexBytes+=rawBytes;
  const idx=JSON.parse(raw);
  assert.equal(raw,JSON.stringify(idx),`${rel}: search-index.json must be minified without pretty-print whitespace`);
  assert(rawBytes<=52_000,`${rel}: raw size ${rawBytes} B exceeds 52,000 B per-locale budget`);
  if(lang==='en')assert(rawBytes<=40_000,`${rel}: EN raw size ${rawBytes} B exceeds 40,000 B budget`);
  assert.equal(idx.lang,lang,`${rel}: lang field must match ${lang}`);
  assert(Array.isArray(idx.entries)&&idx.entries.length>=35,`${rel}: expected >=35 indexed sections`);
  const expectedPrefix=lang==='en'?'/docs/':`/${lang}/docs/`;
  for(const entry of idx.entries){
   assert(!('id' in entry)&&!('snippet' in entry),`${rel}: slim entry must omit redundant id/snippet fields ${JSON.stringify(entry)}`);
   assert(entry.pageTitle&&entry.heading&&entry.text&&typeof entry.eyebrow==='string',`${rel}: incomplete entry ${JSON.stringify(entry)}`);
   assert(entry.url.startsWith(expectedPrefix)&&/#[a-z0-9-]+$/i.test(entry.url),`${rel}: invalid section url ${entry.url}`);
  }
 }
 assert(totalIndexBytes<=385_000,`All 9 docs search indexes combined (${totalIndexBytes} B) exceed 385,000 B budget`);
 const enIndex=JSON.parse(read('docs/search-index.json'));
 const makeEl=tag=>{
  let htmlVal='';
  const el={tag,className:'',id:'',textContent:'',hidden:false,value:'',attrs:{},children:[],listeners:{},
   get innerHTML(){return htmlVal;},
   set innerHTML(v){htmlVal=String(v);if(htmlVal==='')this.children=[];},
   setAttribute(k,v){this.attrs[k]=String(v);},
   getAttribute(k){return this.attrs[k]??null;},
   removeAttribute(k){delete this.attrs[k];},
   appendChild(child){this.children.push(child);return child;},
   addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},
   emit(type,ev={}){const e={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...ev};for(const fn of this.listeners[type]??[])fn(e);return e;},
  };
  return el;
 };
 const input=makeEl('input');
 const list=makeEl('ul');list.hidden=true;
 const status=makeEl('p');
 const msgNodes=[
  ['count','{count} matching sections'],['one','1 matching section'],['empty','No matching sections'],['loading','Loading search index...'],['error','Search index unavailable']
 ].map(([k,t])=>{const s=makeEl('span');s.setAttribute('data-search-msg',k);s.textContent=t;return s;});
 const insideNode=makeEl('div');
 const outsideNode=makeEl('a');
 const widget={
  listeners:{},
  querySelector:sel=>sel==='.docs-search-input'?input:sel==='.docs-search-results'?list:sel==='.docs-search-status'?status:null,
  querySelectorAll:sel=>sel==='[data-search-msg]'?msgNodes:[],
  contains:node=>node===input||node===list||node===status||node===insideNode||list.children.includes(node),
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},
  emit(type,ev={}){const e={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...ev};for(const fn of this.listeners[type]??[])fn(e);return e;},
 };
 let fetchCalls=[];
 const doc={
  documentElement:{lang:'en'},
  createElement:makeEl,
  querySelectorAll:sel=>sel==='[data-docs-search]'?[widget]:[],
  addEventListener:()=>{},
 };
 const navigated=[];
 const win={
  document:doc,
  location:{pathname:'/docs',assign:u=>navigated.push(u)},
  fetch:url=>{fetchCalls.push(url);return Promise.resolve({ok:true,json:()=>Promise.resolve(enIndex)});},
 };
 win.window=win;
 const searchCtx=vm.createContext(win);
 vm.runInContext(docsSearchJs,searchCtx);
 assert.equal(fetchCalls.length,0,'docs-search.js must load index on demand, not eagerly on script load');
 assert.equal(list.getAttribute('tabindex'),'-1','Results listbox must set tabindex="-1" so scrollable overflow is not tab-focusable');
 const {searchIndex,resolveIndexUrl,prepareIndex,makeSnippet}=win.__emberstageDocsSearch;
 assert.equal(typeof prepareIndex,'function','docs-search.js must expose prepareIndex on __emberstageDocsSearch');
 assert.equal(resolveIndexUrl({documentElement:{lang:'ar'}},{pathname:'/ar/docs'}),'/ar/docs/search-index.json');
 assert.equal(resolveIndexUrl({documentElement:{lang:'en'}},{pathname:'/docs'}),'/docs/search-index.json');
 assert.equal(makeSnippet('Short text.',180),'Short text.');
 const longSample='One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four twenty-five twenty-six twenty-seven';
 const truncatedSample=makeSnippet(longSample,180);
 assert(truncatedSample.length<=183&&truncatedSample.endsWith('...'),`makeSnippet must truncate at word boundary with ASCII ellipsis, got "${truncatedSample}"`);
 const preparedEn=prepareIndex(enIndex.entries);
 for(const [query,expectedUrlPart] of [
  ['scene','/docs/'],
  ['OBS','/docs/obs-plugin-guide#'],
  ['dropped frames','/docs/troubleshooting#dropped-frames'],
  ['permissions','permissions'],
  ['  dropped   frames  ','/docs/troubleshooting#dropped-frames'],
  ['nonexistent-query-xyz',''],
 ]){
  const hits=searchIndex(enIndex.entries,query);
  const preparedHits=searchIndex(preparedEn,query);
  assert.deepEqual(preparedHits,hits,`Prepared EN searchIndex must match raw results and order for "${query}"`);
  for(let idx=0;idx<hits.length;idx++)assert.strictEqual(preparedHits[idx],hits[idx],`Prepared EN searchIndex must unwrap original entry object for "${query}"`);
  if(expectedUrlPart){
   assert(hits.length>0,`docs-search.js must return matches for "${query}"`);
   assert(hits[0].url.includes(expectedUrlPart),`docs-search.js top match for "${query}" should include "${expectedUrlPart}", got "${hits[0].url}"`);
  }
 }
 const arIndex=JSON.parse(read('ar/docs/search-index.json'));
 const preparedAr=prepareIndex(arIndex.entries);
 for(const query of ['المعاينة','كاميرا','OBS','بث','nonexistent-ar-xyz']){
  const rawArHits=searchIndex(arIndex.entries,query);
  const prepArHits=searchIndex(preparedAr,query);
  assert.deepEqual(prepArHits,rawArHits,`Prepared AR searchIndex must match raw results and order for "${query}"`);
  for(let idx=0;idx<rawArHits.length;idx++)assert.strictEqual(prepArHits[idx],rawArHits[idx],`Prepared AR searchIndex must unwrap original AR entry object for "${query}"`);
 }
 // Verify prepared entries (including ones with empty text fields) are not re-normalized on repeated queries.
 {
  let fieldReads=0;
  const trackedEntries=[
   {url:'/docs/empty#a',heading:'',pageTitle:'Alpha',eyebrow:'',snippet:'',text:''},
   {url:'/docs/obs#b',heading:'OBS Plugin',pageTitle:'Guide',eyebrow:'Setup',snippet:'Connect OBS',text:'Connect OBS to Desk'},
  ].map(item=>{
   const obj={url:item.url};
   for(const key of ['heading','pageTitle','eyebrow','snippet','text']){
    Object.defineProperty(obj,key,{enumerable:true,get(){fieldReads++;return item[key];}});
   }
   return obj;
  });
  const preparedTracked=prepareIndex(trackedEntries);
  assert(fieldReads>0,'prepareIndex must read raw fields once during preparation');
  const readsAfterPrepare=fieldReads;
  assert.strictEqual(prepareIndex(preparedTracked)[0],preparedTracked[0],'prepareIndex must be idempotent for already-prepared entries');
  assert.equal(fieldReads,readsAfterPrepare,'prepareIndex must not re-read fields on already-prepared entries');
  const firstHits=searchIndex(preparedTracked,'obs');
  const secondHits=searchIndex(preparedTracked,'alpha');
  const thirdHits=searchIndex(preparedTracked,'connect obs');
  assert.equal(firstHits.length,1);
  assert.strictEqual(firstHits[0],trackedEntries[1]);
  assert.equal(secondHits.length,1);
  assert.strictEqual(secondHits[0],trackedEntries[0]);
  assert.equal(thirdHits.length,1);
  assert.equal(fieldReads,readsAfterPrepare,'searchIndex must not re-read or re-normalize prepared entries on repeated queries');
 }
 const hasAnchorDescendant=node=>node.tag==='a'||(node.children||[]).some(hasAnchorDescendant);
 input.value='dropped frames';
 input.emit('input');
 await new Promise(r=>setTimeout(r,10));
 assert.deepEqual(fetchCalls,['/docs/search-index.json'],'docs-search.js must fetch active locale index on first query');
 assert.equal(list.hidden,false,'Results list must open on matching query');
 assert.equal(input.getAttribute('aria-expanded'),'true');
 assert.match(status.textContent,/matching section/,'Live region status must announce result count');
 assert(list.children.length>0,'Results list must render option items');
 for(const opt of list.children){
  assert.equal(opt.getAttribute('role'),'option','Rendered list item must have role="option"');
  assert.equal(hasAnchorDescendant(opt),false,'role="option" must not contain nested <a> elements');
  assert.equal(opt.children[0]?.tag,'span','Option wrapper must be a presentational <span>');
  assert.equal(opt.children[0]?.className,'docs-search-link','Option wrapper must keep .docs-search-link class');
 }
 const topEntry=searchIndex(enIndex.entries,'dropped frames')[0];
 const renderedSnippet=list.children[0].children[0].children[2].textContent;
 assert.equal(renderedSnippet,makeSnippet(topEntry.text,180),'Rendered snippet must be computed from entry.text when entry.snippet is omitted');
 assert(renderedSnippet.length>0&&renderedSnippet.length<=183,'Rendered snippet must be non-empty and bounded');
 input.emit('keydown',{key:'ArrowDown'});
 assert.equal(input.getAttribute('aria-activedescendant'),'docs-search-option-0');
 assert.equal(list.children[0].getAttribute('aria-selected'),'true');
 input.emit('keydown',{key:'Enter'});
 assert.equal(navigated[0],'/docs/troubleshooting#dropped-frames','Enter must navigate to active result anchor');
 input.emit('keydown',{key:'Escape'});
 assert.equal(list.hidden,true,'Escape must close search results');
 assert.equal(input.getAttribute('aria-expanded'),'false');
 // Pointer click navigation with multiple results (mousedown prevents blur, click navigates to clicked option).
 input.value='scene';
 input.emit('input');
 await new Promise(r=>setTimeout(r,10));
 assert(list.children.length>=2,'Query "scene" must render multiple results to verify per-option click binding');
 const sceneHits=searchIndex(enIndex.entries,'scene');
 const mdEvent=list.children[0].emit('mousedown');
 assert.equal(mdEvent.defaultPrevented,true,'Option mousedown must call preventDefault so blur does not close listbox before click');
 list.children[0].emit('click');
 assert.equal(navigated[1],sceneHits[0].url,'Option click must navigate to the clicked option URL');
 assert.equal(list.hidden,true,'Option click must close search results');
 assert.equal(input.getAttribute('aria-expanded'),'false');
 // Tab closes listbox without preventing default focus movement.
 input.value='dropped frames';
 input.emit('input');
 await new Promise(r=>setTimeout(r,10));
 assert.equal(list.hidden,false,'Results list must reopen before Tab check');
 const tabEvent=input.emit('keydown',{key:'Tab'});
 assert.equal(tabEvent.defaultPrevented,false,'Tab must not call preventDefault');
 assert.equal(list.hidden,true,'Tab must close search results');
 assert.equal(input.getAttribute('aria-expanded'),'false');
 // Focusout inside container keeps listbox open; focusout outside or to null closes it.
 input.emit('input');
 await new Promise(r=>setTimeout(r,10));
 assert.equal(list.hidden,false,'Results list must reopen before focusout check');
 widget.emit('focusout',{relatedTarget:insideNode});
 assert.equal(list.hidden,false,'Focusout staying inside container must keep search results open');
 assert.equal(input.getAttribute('aria-expanded'),'true');
 widget.emit('focusout',{relatedTarget:outsideNode});
 assert.equal(list.hidden,true,'Focusout leaving container must close search results');
 assert.equal(input.getAttribute('aria-expanded'),'false');
 input.emit('input');
 await new Promise(r=>setTimeout(r,10));
 widget.emit('focusout',{relatedTarget:null});
 assert.equal(list.hidden,true,'Focusout with null relatedTarget must close search results');
 assert.equal(input.getAttribute('aria-expanded'),'false');
 // Backward compatibility: cached pre-deploy index entries carrying explicit snippet still render it.
 {
  const compatInput=makeEl('input');
  const compatList=makeEl('ul');compatList.hidden=true;
  const compatStatus=makeEl('p');
  const compatWidget={
   querySelector:sel=>sel==='.docs-search-input'?compatInput:sel==='.docs-search-results'?compatList:sel==='.docs-search-status'?compatStatus:null,
   querySelectorAll:sel=>sel==='[data-search-msg]'?msgNodes:[],
   contains:()=>true,
  };
  const legacyEntries=[{pageTitle:'Guide',eyebrow:'Docs',heading:'Cached heading',url:'/docs/troubleshooting#cached',snippet:'Precomputed cached snippet',text:'Different longer body text for cached entry'}];
  win.__emberstageDocsSearch.initSearchWidget(compatWidget,doc,{
   location:{pathname:'/docs'},
   fetch:()=>Promise.resolve({ok:true,json:()=>Promise.resolve({lang:'en',entries:legacyEntries})}),
  });
  compatInput.value='cached';
  compatInput.emit('input');
  await new Promise(r=>setTimeout(r,10));
  assert.equal(compatList.children[0].children[0].children[2].textContent,'Precomputed cached snippet','Pre-deploy cached entry.snippet must remain supported');
 }
}
// Support guided diagnostic builder checks (ASCII-only + mock DOM via vm).
{
 const supportJs=read('support.js');
 assert(!/[^\x00-\x7F]/.test(supportJs),'public/support.js must remain strictly ASCII');
 const makeCtrl=(initial='')=>{
  const listeners={};
  const attrs={};
  const classes=new Set();
  return{
   value:initial,textContent:'',hidden:false,attrs,classes,
   addEventListener(t,fn){(listeners[t]??=[]).push(fn);},
   emit(t){for(const fn of listeners[t]??[])fn({});},
   setAttribute(k,v){attrs[k]=String(v);},
   getAttribute(k){return attrs[k]??null;},
   classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},
   querySelector(){return null;},
  };
 };
 const osEl=makeCtrl('Windows 11');
 const versionEl=makeCtrl('Desk v0.2.0');
 const symptomEl=makeCtrl('Stream dropped or failed to connect');
 const detailsEl=makeCtrl('Status: Reconnecting (code 1006)');
 const warningEl=makeCtrl();warningEl.hidden=true;
 const previewEl=makeCtrl();
 const mailtoEl=makeCtrl();
 const copyLabel=makeCtrl();
 const copiedLabel=makeCtrl();copiedLabel.hidden=true;
 const copyBtn=makeCtrl();
 copyBtn.querySelector=sel=>sel==='[data-copy-label]'?copyLabel:sel==='[data-copied-label]'?copiedLabel:null;
 const rootEl={
  querySelector:sel=>({
   '[data-field="os"]':osEl,
   '[data-field="version"]':versionEl,
   '[data-field="symptom"]':symptomEl,
   '[data-field="details"]':detailsEl,
   '[data-secret-warning]':warningEl,
   '[data-support-preview]':previewEl,
   '[data-support-mailto]':mailtoEl,
   '[data-support-copy]':copyBtn,
  })[sel]??null,
 };
 const copied=[];
 const timers=[];
 const win={
  document:{querySelectorAll:sel=>sel==='[data-support-builder]'?[rootEl]:[]},
  navigator:{clipboard:{writeText:val=>{copied.push(val);}}},
  setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},
  clearTimeout:()=>{},
 };
 win.window=win;
 vm.createContext(win);
 vm.runInContext(supportJs,win);
 assert.match(previewEl.textContent,/Operating system: Windows 11/);
 assert.match(previewEl.textContent,/App version: Desk v0\.2\.0/);
 assert.match(previewEl.textContent,/Symptom category: Stream dropped or failed to connect/);
 assert.match(previewEl.textContent,/Status: Reconnecting \(code 1006\)/);
 assert.equal(warningEl.hidden,true,'Clean status text must not trigger secret warning');
 assert.match(mailtoEl.getAttribute('href'),/^mailto:support@emberstage\.live\?subject=Emberstage%20Support/);
 detailsEl.value='rtmps://live.youtube.com/live2/abcd-1234-secret-key';
 detailsEl.emit('input');
 assert.equal(warningEl.hidden,false,'RTMP URL with stream key must trigger secret redaction warning');
 detailsEl.value='Status: Auth expired';
 detailsEl.emit('input');
 assert.equal(warningEl.hidden,true,'Removing secret must clear warning');
 copyBtn.emit('click');
 assert.equal(copied.length,1,'Copy button must copy structured diagnostic report');
 assert.equal(copiedLabel.hidden,false,'Copied label shows after copy');
 timers[0].fn();
 assert.equal(copyLabel.hidden,false,'Copy label restores after timeout');
}
// First-visit redirect lives only in the index film code and is beta-gated.
assert.match(filmSource,/BETA_LOCALES/);
assert.match(filmSource,/es_lang=/);
assert.match(filmSource,/location\.pathname !== '\/'/);
assert.match(filmSource,/location\.replace\(`\/\$\{detected\}\/`\)/);
const links=new Set(['/pricing','/downloads','/docs','/status','/support','/privacy','/terms','https://account.emberstage.live/app','https://emberstage.live/']);
const resources=[...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m=>m[1]).filter(x=>!links.has(x));
const srcsetUrls=text=>[...text.matchAll(/\bsrcset="([^"]+)"/g)].flatMap(m=>m[1].split(',').map(entry=>entry.trim().split(/\s+/)[0]).filter(Boolean));
resources.push(...srcsetUrls(html),...srcsetUrls(filmSource),...[...css.matchAll(/url\("([^"#]+)"\)/g)].map(m=>m[1]),...[...filmSource.matchAll(/src="([^"]+)"/g)].map(m=>m[1]));
for(const name of new Set(resources))assert(fs.existsSync(path.join(base,name.split('?')[0])),`Missing local asset ${name}`);
assert(html.includes('film.js?v=20261217-hero-playback'),'Changed film script cache suffix');
assert(!html.includes('film.js?v=20261216-responsive-images'),'Previous film script cache suffix must not ship');
assert(!html.includes('film.js?v=20261216-film-lifecycle'),'Previous film script cache suffix must not ship');
assert(!html.includes('film.js?v=20261204-mobile-story-navigation'),'Stale film script cache suffix must not ship');
assert(html.includes('film.css?v=20261217-hero-playback'),'Updated film.css cache suffix for hero playback control');
assert(html.includes('film-clock.js?v=20261203-whole-service'),'Unchanged clock cache suffix');
function parseUnicodeRanges(spec){
 return spec.split(',').map(part=>part.trim()).filter(Boolean).map(token=>{
  const match=token.match(/^U\+([0-9A-F]{1,6})(?:-([0-9A-F]{1,6}))?$/i);
  assert(match,`Invalid unicode-range token: ${token}`);
  const start=parseInt(match[1],16),end=match[2]?parseInt(match[2],16):start;
  assert(start<=end,`Inverted unicode-range token: ${token}`);
  return [start,end];
 });
}
const rangeCovers=(ranges,cp)=>ranges.some(([lo,hi])=>cp>=lo&&cp<=hi);
const rangesCoverBlock=(ranges,lo,hi)=>{for(let cp=lo;cp<=hi;cp++)if(!rangeCovers(ranges,cp))return false;return true;};
const rangesOverlapBlock=(ranges,lo,hi)=>ranges.some(([a,b])=>a<=hi&&b>=lo);
const sheetUnionRanges=new Map();
for(const sheet of [path.join(base,'film.css'),path.join(base,'pricing.css'),path.join(base,'docs.css'),path.join(base,'legal.css'),path.resolve(base,'../store-site/styles.css')]){
 const relSheet=path.relative(path.resolve(base,'..'),sheet);
 const text=fs.readFileSync(sheet,'utf8');
 assert(!/url\([^)]*\.ttf\b/i.test(text),`${relSheet} must not reference .ttf font URLs`);
 for(const match of text.matchAll(/url\("([^"#]+\.woff2)"\)/g)){
  const resolved=path.resolve(path.dirname(sheet),match[1]);
  assert(fs.existsSync(resolved),`Missing WOFF2 font ${match[1]} referenced by ${path.basename(sheet)}`);
 }
 const fontFaces=[...text.matchAll(/@font-face\s*\{([^}]+)\}/g)];
 assert(fontFaces.length>0,`${relSheet} must declare @font-face rules`);
 const allRanges=[];
 for(const [,body] of fontFaces){
  const famMatch=body.match(/font-family\s*:\s*"([^"]+)"/);
  assert(famMatch,`${relSheet}: @font-face missing font-family`);
  const family=famMatch[1];
  const urMatch=body.match(/unicode-range\s*:\s*([^;]+)/);
  assert(urMatch,`${relSheet}: @font-face "${family}" must declare unicode-range`);
  const ranges=parseUnicodeRanges(urMatch[1]);
  assert(ranges.length>0,`${relSheet}: @font-face "${family}" unicode-range must not be empty`);
  allRanges.push(...ranges);
  if(family==='IBM Plex Sans'||family==='JetBrains Mono'){
   assert(!rangesOverlapBlock(ranges,0x0400,0x052F),`${relSheet}: ${family} unicode-range must exclude Cyrillic`);
   assert(!rangesOverlapBlock(ranges,0x0370,0x03FF),`${relSheet}: ${family} unicode-range must exclude Greek`);
   assert(!rangesOverlapBlock(ranges,0x0600,0x06FF),`${relSheet}: ${family} unicode-range must exclude Arabic`);
   assert(!rangesOverlapBlock(ranges,0x1EA0,0x1EFF),`${relSheet}: ${family} unicode-range must exclude Vietnamese`);
  }else if(family==='Noto Sans'){
   for(const [lo,hi] of [[0x0180,0x02AF],[0x0300,0x036F],[0x1E00,0x1EFF]])assert(rangesCoverBlock(ranges,lo,hi),`${relSheet}: Noto Sans must cover U+${lo.toString(16).toUpperCase()}-U+${hi.toString(16).toUpperCase()}`);
   assert(!rangesOverlapBlock(ranges,0x0600,0x06FF),`${relSheet}: Noto Sans unicode-range must exclude Arabic U+0600-06FF`);
  }else if(family==='Noto Sans Arabic'){
   for(const [lo,hi] of [[0x0600,0x06FF],[0x0750,0x077F],[0x08A0,0x08FF],[0xFB50,0xFDFF],[0xFE70,0xFEFF]])assert(rangesCoverBlock(ranges,lo,hi),`${relSheet}: Noto Sans Arabic must cover U+${lo.toString(16).toUpperCase()}-U+${hi.toString(16).toUpperCase()}`);
  }
 }
 sheetUnionRanges.set(relSheet,allRanges);
}
function walkTextFiles(dir){
 const out=[];
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const full=path.join(dir,entry.name);
  if(entry.isDirectory())out.push(...walkTextFiles(full));
  else if(/\.(?:html|js)$/i.test(entry.name))out.push(full);
 }
 return out;
}
function decodeNumericEntities(str){
 return str.replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#([0-9]+);/g,(_,d)=>String.fromCodePoint(parseInt(d,10)));
}
const allowedSystemOnly=new Set([0xFF0B]);
for(const [dir,sheetKey] of [[base,'public/film.css'],[path.resolve(base,'../store-site'),'store-site/styles.css']]){
 const ranges=sheetUnionRanges.get(sheetKey);
 for(const file of walkTextFiles(dir)){
  const text=file.endsWith('.html')?decodeNumericEntities(fs.readFileSync(file,'utf8')):fs.readFileSync(file,'utf8');
  for(const ch of text){
   const cp=ch.codePointAt(0);
   if(cp<0x20||allowedSystemOnly.has(cp))continue;
   assert(rangeCovers(ranges,cp),`${path.relative(path.resolve(base,'..'),file)}: codepoint U+${cp.toString(16).toUpperCase().padStart(4,'0')} (${ch}) is not covered by ${sheetKey} unicode-range`);
  }
 }
}
const pricingCss=read('pricing.css');
const pricingCssBytes=Buffer.byteLength(pricingCss,'utf8');
const pricingCssGzipBytes=gzipSync(Buffer.from(pricingCss,'utf8'),{level:9}).length;
assert(pricingCssBytes<=10_000,`public/pricing.css raw byte budget exceeded: ${pricingCssBytes} B > 10,000 B`);
assert(pricingCssGzipBytes<=3_000,`public/pricing.css gzip-9 byte budget exceeded: ${pricingCssGzipBytes} B > 3,000 B`);
assert(!/JetBrains Mono|Material Symbols Outlined/.test(pricingCss),'public/pricing.css must exclude unused JetBrains Mono and Material Symbols Outlined @font-face rules');
const filmCssBytes=Buffer.byteLength(css,'utf8');
assert(filmCssBytes<=34_000,`public/film.css raw byte budget exceeded: ${filmCssBytes} B > 34,000 B`);
for(const forbidden of [/\.pricing-/,/\.destination-/,/\.locale-switcher(?![-\w])/,/\.(?:desk-header|workspace|bus-label|desk-actions|task-area|phone|slides|desk-footer)(?![-\w])/]){
 assert(!forbidden.test(css),`public/film.css must not contain pruned selector matching ${forbidden}`);
}
for(const lang of localeLangs){
 const locPricing=read(`${lang}/pricing.html`);
 assert.match(locPricing,/href="\/pricing\.css\?v=20261217-pricing-css"/,`${lang}/pricing.html must link /pricing.css`);
 assert(!/film\.css/.test(locPricing),`${lang}/pricing.html must not reference film.css`);
}
const pricingRanges=sheetUnionRanges.get('public/pricing.css');
for(const rel of ['pricing.html',...localeLangs.map(lang=>`${lang}/pricing.html`)]){
 const text=decodeNumericEntities(read(rel));
 for(const ch of text){
  const cp=ch.codePointAt(0);
  if(cp<0x20||allowedSystemOnly.has(cp))continue;
  assert(rangeCovers(pricingRanges,cp),`public/${rel}: codepoint U+${cp.toString(16).toUpperCase().padStart(4,'0')} (${ch}) is not covered by public/pricing.css unicode-range`);
 }
}
assert.match(css,/@font-face\{font-family:"Material Symbols Outlined";src:url\("MaterialSymbolsOutlined\.woff2"\) format\("woff2"\);font-display:block;unicode-range:U\+E037,U\+E04B,U\+E050,U\+E14E,U\+E310,U\+E3B4,U\+E8B8\}/,'Material Symbols Outlined must load WOFF2 with font-display:block and explicit unicode-range');
for(const page of ['privacy.html','terms.html'])assert.match(read(page),/href="legal\.css\?v=20261216-woff2-subset"/,`${page} legal.css cache reference updated for WOFF2`);
for(const lang of localeLangs)for(const page of ['privacy.html','terms.html'])assert.match(read(`${lang}/${page}`),/href="\/legal\.css\?v=20261216-woff2-subset"/,`${lang}/${page} legal.css cache reference updated for WOFF2`);
for(const page of ['index.html','plugin.html'])assert.match(fs.readFileSync(path.resolve(base,'../store-site',page),'utf8'),/href="styles\.css\?v=20261216-woff2-subset"/,`store-site/${page} styles.css cache reference updated for WOFF2`);
function inspectWebp(fileName){
 const buf=fs.readFileSync(path.join(base,fileName));
 assert.equal(buf.subarray(0,4).toString('ascii'),'RIFF',`${fileName} must be RIFF`);
 assert.equal(buf.subarray(8,12).toString('ascii'),'WEBP',`${fileName} must be WEBP`);
 let width=0,height=0;const metadata=[];
 for(let offset=12;offset+8<=buf.length;){
  const fourcc=buf.subarray(offset,offset+4).toString('ascii'),chunkSize=buf.readUInt32LE(offset+4),data=offset+8;
  if(fourcc==='VP8 '&&data+10<=buf.length&&!width){width=buf.readUInt16LE(data+6)&0x3fff;height=buf.readUInt16LE(data+8)&0x3fff;}
  else if(fourcc==='VP8L'&&data+5<=buf.length&&!width){const bits=buf.readUInt32LE(data+1);width=(bits&0x3fff)+1;height=((bits>>14)&0x3fff)+1;}
  else if(fourcc==='VP8X'&&data+10<=buf.length){width=1+(buf[data+4]|(buf[data+5]<<8)|(buf[data+6]<<16));height=1+(buf[data+7]|(buf[data+8]<<8)|(buf[data+9]<<16));}
  if(['EXIF','XMP ','ICCP'].includes(fourcc))metadata.push(fourcc.trim());
  offset=data+chunkSize+(chunkSize&1);
 }
 assert(width>0&&height>0,`${fileName} must declare valid WebP dimensions`);
 return {bytes:buf.length,width,height,metadata};
}
const roomImg=html.match(/<img\b[^>]*class="room"[^>]*>/)?.[0]??'';
assert(roomImg,'Landing hero room image must exist');
assert.match(roomImg,/\bsrc="booth-detail-1600w\.webp"/,'Hero fallback src must use 1600w WebP');
assert.match(roomImg,/\bsrcset="[^"]*booth-detail-960w\.webp 960w[^"]*booth-detail-1600w\.webp 1600w[^"]*booth-detail-2400w\.webp 2400w"/,'Hero must ship 960w, 1600w, and 2400w srcset');
assert.match(roomImg,/\bsizes="100vw"/,'Hero must declare sizes="100vw"');
assert.match(roomImg,/\bwidth="512"/);assert.match(roomImg,/\bheight="382"/);
assert.match(roomImg,/\bfetchpriority="high"/,'Hero must declare fetchpriority="high"');
assert.match(roomImg,/\bdecoding="async"/,'Hero must declare decoding="async"');
assert(!/\bsrc="booth-detail\.webp"/.test(html),'Oversized 4800px booth-detail.webp must not ship in index.html');
const brandImg=html.match(/<span class="native-brand"><img\b([^>]*)>/)?.[1]??'';
assert(brandImg,'Native brand image must exist');
assert.match(brandImg,/\bsrc="logo\.svg"/,'Desk header brand must use vector logo.svg');
assert.match(brandImg,/\bwidth="20"/);assert.match(brandImg,/\bheight="20"/);
assert(!/<img\b[^>]*src="native-logo\.png"/.test(html),'Oversized native-logo.png must not ship in <img> tags');
const thumbImg=html.match(/id="phone-source"><img\b([^>]*)>/)?.[1]??'';
assert(thumbImg,'Phone source thumbnail must exist');
assert.match(thumbImg,/\bsrc="stage-480w\.webp"/,'Source thumb must use 480w WebP');
assert.match(thumbImg,/\bwidth="\d+"/);assert.match(thumbImg,/\bheight="\d+"/);
assert.match(thumbImg,/\bloading="lazy"/,'Source thumb must declare loading="lazy"');
assert.match(thumbImg,/\bdecoding="async"/,'Source thumb must declare decoding="async"');
assert(!/stage-original\.jpg/.test(html)&&!/stage-original\.jpg/.test(filmSource),'Unoptimized stage-original.jpg must not ship in landing HTML or film.js');
const stageImg=filmSource.match(/const stage='(<img\b[^>]*>)'/)?.[1]??'';
assert(stageImg,'film.js stage image markup must exist');
assert.match(stageImg,/\bsrc="stage-960w\.webp"/,'film.js stage feed must use 960w WebP');
assert.match(stageImg,/\bsrcset="[^"]*stage-480w\.webp 480w[^"]*stage-960w\.webp 960w"/,'film.js stage feed must provide responsive srcset');
assert.match(stageImg,/\bwidth="\d+"/);assert.match(stageImg,/\bheight="\d+"/);
assert.match(stageImg,/\bdecoding="async"/,'film.js stage feed must declare decoding="async"');
for(const [fileName,maxWidth,maxBytes] of [
 ['booth-detail-960w.webp',960,65_000],
 ['booth-detail-1600w.webp',1600,120_000],
 ['booth-detail-2400w.webp',2400,165_000],
 ['stage-480w.webp',480,25_000],
 ['stage-960w.webp',960,55_000],
]){
 const info=inspectWebp(fileName);
 assert(info.width<=maxWidth,`${fileName} width ${info.width}px exceeds ${maxWidth}px cap`);
 assert(info.bytes<=maxBytes,`${fileName} size ${info.bytes} B exceeds ${maxBytes} B cap`);
 assert.equal(info.metadata.length,0,`${fileName} must be metadata-stripped (found ${info.metadata.join(',')})`);
}

const context=vm.createContext({});vm.runInContext(clockSource,context);
const clock=new context.EmberstageFilmClock();let n=0;clock.tick(n);
for(let i=0;i<100;i++)clock.tick(n+=50);assert.ok(Math.abs(clock.time-5)<1e-8);assert.ok(Math.abs(clock.authored)<1e-8);
for(let i=0;i<40;i++)clock.tick(n+=50);assert.ok(Math.abs(clock.time-6)<1e-8,'0.5x idle baseline');
clock.scroll(400,n);assert.ok(Math.abs(clock.time-7.875)<1e-8);clock.scroll(-200,n);assert.ok(Math.abs(clock.time-6.9375)<1e-8);
const quiet=clock.time;for(let i=0;i<7;i++)clock.tick(n+=50);assert.equal(clock.time,quiet);clock.tick(n+=50);assert.ok(Math.abs(clock.time-quiet-.025)<1e-8);
for(const gate of ['held','focused','hidden','offscreen','reduced']){
 clock.setGate(gate,true);const before=clock.time;clock.tick(n+=60000);assert.equal(clock.time,before);
 clock.setGate(gate,false);clock.tick(n+=10000);assert.equal(clock.time,before,'No catch-up on '+gate+' resume');clock.tick(n+=50);assert.ok(Math.abs(clock.time-before-.025)<1e-8);
}
clock.seek(10,n);assert.equal(clock.scroll(100000,n),12);clock.scroll(-100000,n);assert.equal(clock.time,10);
clock.seek(44.99,n);clock.tick(n+=500);clock.tick(n+=50);assert.equal(clock.time,45);clock.tick(n+=60000);assert.equal(clock.time,45);

function mockContains(owner,element){
 if(element===owner)return true;
 if(!element)return false;
 if(owner.id==='film')return !['outside','footer-download'].includes(element.id);
 if(owner.id==='opening-intro')return element.id==='opening-download';
 return ['caption','feature-navigation'].includes(owner.id)&&['previous','next'].includes(element.id);
}
function harness(source,{reduced=false,hash='',width=1440,height=900}={}){
 let now=0,raf=null,io=null;const events={},docEvents={},nodes={};
 class Element{
  constructor(id){this.id=id;this.style={};this.dataset={};this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;this.checked=false;this.tabIndex=0;this.clientWidth=width;this.clientHeight=height;this.attrs={};this.events={};this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),toggle:(x,b)=>b?this.classes.add(x):this.classes.delete(x),contains:x=>this.classes.has(x)};}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
  setAttribute(k,v){this.attrs[k]=v;}
  contains(element){return mockContains(this,element);}
  focus(){document.activeElement=this;get('film').emit('focusin');}
  emit(type,overrides={}){const event={target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...overrides};for(const fn of this.events[type]??[])fn(event);return event;}
 }
 const get=id=>nodes[id]??=new Element(id);const query={matches:reduced,addEventListener:(type,fn)=>query.onchange=fn};
 const document={hidden:false,activeElement:get('outside'),documentElement:get('html'),getElementById:get,querySelector:()=>get('caption'),addEventListener:(type,fn)=>(docEvents[type]??=[]).push(fn)};
 const ctx={document,innerWidth:width,innerHeight:height,scrollY:0,location:{hash},performance:{now:()=>now},matchMedia:()=>query,addEventListener:(type,fn)=>(events[type]??=[]).push(fn),queueMicrotask:fn=>fn(),requestAnimationFrame:fn=>raf=fn,IntersectionObserver:class{constructor(fn){io=fn;}observe(){}},history:{pushState:(_,__,fragment)=>ctx.location.hash=fragment},scrollTo:()=>{throw Error('Native scroll must not be hijacked');}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(clockSource,ctx);vm.runInContext(source,ctx);
 return{ctx,get,advance(ms){now+=ms;const fn=raf;if(fn)fn(now);},event(type){for(const fn of events[type]??[])fn();},visibility(hidden){document.hidden=hidden;for(const fn of docEvents.visibilitychange??[])fn();},intersection(visible){io([{isIntersecting:visible}]);},scroll(delta){ctx.scrollY+=delta;for(const fn of events.scroll??[])fn();},focus(id){document.activeElement=get(id);get('film').emit(['outside','footer-download'].includes(id)?'focusout':'focusin');},resize(w,h){ctx.innerWidth=get('film').clientWidth=w;ctx.innerHeight=get('film').clientHeight=h;for(const fn of events.resize??[])fn();},reduced(value){query.matches=value;query.onchange();},inspect:()=>ctx.emberstageFilm.inspect()};
}
for(const [width,height] of [[320,568],[390,844]]){
 const opening=harness(filmSource,{width,height});opening.advance(0);
 assert.equal(opening.get('opening-intro').hidden,false);assert.equal(opening.get('opening-intro').classList.contains('is-faded'),false);assert.equal(opening.get('opening-download').hidden,false);assert.equal(opening.get('opening-download').tabIndex,0);
 for(let i=0;i<71;i++)opening.advance(50);
 assert.ok(Number(opening.get('opening-intro').style.opacity)<1);assert.equal(opening.get('opening-download').tabIndex,-1,'Fading action is not a Tab stop');
 opening.focus('opening-download');const focused=opening.inspect().playhead,artwork=opening.get('world').style.transform;
 assert.equal(opening.get('opening-intro').style.opacity,'1');assert.equal(opening.get('opening-cast').style.opacity,'1','Mid-fade focus restores legible opening');
 opening.advance(60000);opening.scroll(400);opening.scroll(-200);
 assert.equal(opening.inspect().playhead,focused,'Opening CTA focus holds autoplay and manual scroll seeks');
 assert.equal(opening.get('world').style.transform,artwork);assert.equal(opening.get('opening-intro').hidden,false);assert.equal(opening.get('opening-intro').classList.contains('is-faded'),false);assert.equal(opening.ctx.document.activeElement.id,'opening-download');
 opening.focus('footer-download');assert.equal(opening.get('opening-download').tabIndex,-1);assert.equal(opening.inspect().blocked,false,'Footer focus releases the film focus gate');
 opening.scroll(400);assert.ok(opening.inspect().playhead>=4.4);assert.equal(opening.get('opening-intro').hidden,false,'Opening h1 remains exposed to assistive technology after fade');assert.equal(opening.get('opening-intro').classList.contains('is-faded'),true);assert.equal(opening.get('opening-download').hidden,true);assert.equal(opening.get('opening-download').tabIndex,-1);
 opening.resize(1440,900);opening.resize(width,height);assert.equal(opening.get('opening-intro').hidden,false);assert.equal(opening.get('opening-intro').classList.contains('is-faded'),true);assert.equal(opening.get('opening-download').hidden,true,'Resize does not resurrect an expired CTA');
 opening.scroll(-400);assert.ok(opening.inspect().playhead<4.4);opening.scroll(-400);
 assert.equal(opening.get('opening-intro').hidden,false);assert.equal(opening.get('opening-intro').classList.contains('is-faded'),false);assert.equal(opening.get('opening-download').hidden,false);assert.equal(opening.get('opening-download').tabIndex,0,'Reverse seek restores the opening action');
 opening.focus('story-hold');const before=opening.inspect().playhead;opening.scroll(200);assert.ok(opening.inspect().playhead>before,'Other film focus still permits native scroll seeking');
 const fading=harness(filmSource,{width,height});fading.advance(0);for(let i=0;i<89;i++)fading.advance(50);assert.equal(fading.get('opening-intro').hidden,false,'Opening h1 stays exposed after 4.4s autoplay fade');assert.equal(fading.get('opening-intro').classList.contains('is-faded'),true);assert.equal(fading.get('opening-download').hidden,true);assert.equal(fading.get('opening-download').tabIndex,-1);
}
for(const hash of ['#camera','#verse','#media','#song','#captions','#stream']){
 const linked=harness(filmSource,{hash,width:390,height:844});assert.equal(linked.get('opening-intro').hidden,false,'Deep-link preserves accessible h1');assert.equal(linked.get('opening-intro').classList.contains('is-faded'),true);assert.equal(linked.get('opening-download').hidden,true);assert.equal(linked.get('opening-download').tabIndex,-1,'No deep-link ghost CTA');
}
const app=harness(filmSource);app.advance(0);for(let i=0;i<100;i++)app.advance(50);
assert.ok(Math.abs(app.inspect().playhead-5)<1e-8);assert.equal(app.get('film').dataset.preview,'waiting');assert.equal(app.get('film').dataset.program,'waiting','No hidden intro CUT/feed');
for(let i=0;i<40;i++)app.advance(50);assert.ok(Math.abs(app.inspect().authored-1)<1e-8);
app.scroll(400);assert.ok(app.inspect().authored>2.8);assert.equal(app.get('film').dataset.preview,'phone');assert.equal(app.get('film').dataset.program,'waiting');app.scroll(-200);assert.ok(app.inspect().authored<2);
const focused=app.inspect().playhead;app.focus('story-hold');app.advance(10000);assert.equal(app.inspect().playhead,focused);
app.get('story-hold').checked=true;app.get('story-hold').emit('change');app.focus('outside');app.advance(10000);assert.equal(app.inspect().held,true);assert.equal(app.inspect().playhead,focused);
app.get('story-hold').checked=false;app.get('story-hold').emit('change');app.advance(10000);assert.equal(app.inspect().playhead,focused);app.advance(50);assert.ok(app.inspect().playhead>focused);
for(const mode of ['hidden','offscreen','reduced']){
 const before=app.inspect().playhead;if(mode==='hidden')app.visibility(true);if(mode==='offscreen')app.intersection(false);if(mode==='reduced')app.reduced(true);
 app.advance(60000);assert.equal(app.inspect().playhead,before);
 if(mode==='hidden')app.visibility(false);if(mode==='offscreen')app.intersection(true);if(mode==='reduced')app.reduced(false);
 app.advance(10000);assert.equal(app.inspect().playhead,before);
}
const chapters=['camera','verse','media','song','captions','stream'],times=[3.5,10.7,16,23.7,30.5,37];
for(const reduced of [false,true]){
 const staticApp=harness(filmSource,{reduced});staticApp.advance(0);staticApp.focus('story-hold');
 assert.equal(staticApp.inspect().playhead,0);assert.equal(staticApp.get('feature-navigation').hidden,true);
 assert.equal(staticApp.get('static-scene-entry').emit('click',{metaKey:true}).defaultPrevented,false);
 const entry=staticApp.get('static-scene-entry').emit('click');assert.equal(entry.defaultPrevented,true);assert.equal(staticApp.ctx.location.hash,'#camera');
 assert.equal(staticApp.inspect().held,true);assert.equal(staticApp.get('story-hold').checked,true);assert.equal(staticApp.inspect().authored,3.5);assert.equal(staticApp.get('feature-navigation').hidden,false);
 assert.equal(staticApp.get('opening-intro').hidden,false,'Static entry preserves accessible h1');assert.equal(staticApp.get('opening-intro').classList.contains('is-faded'),true);assert.equal(staticApp.get('opening-download').hidden,true);assert.equal(staticApp.get('opening-download').tabIndex,-1,'Static entry has no ghost CTA');
 assert.equal(staticApp.get('playback-toggle').attrs['aria-pressed'],undefined,'Static entry does not set aria-pressed on playback button');assert.equal(staticApp.get('playback-toggle').textContent,'Play');
 staticApp.focus('next');for(let i=0;i<6;i++){
  assert.equal(staticApp.inspect().chapter,chapters[i]);assert.equal(staticApp.inspect().authored,times[i]);const saved=staticApp.inspect().playhead;staticApp.advance(60000);assert.equal(staticApp.inspect().playhead,saved);
  if(i<5){assert.equal(staticApp.get('next').disabled,false);staticApp.get('next').emit('click');}
 }
 assert.equal(staticApp.get('next').disabled,true);assert.equal(staticApp.get('air-state').textContent,'OFF AIR');
 for(let i=4;i>=0;i--){staticApp.get('previous').emit('click');assert.equal(staticApp.inspect().authored,times[i]);}assert.equal(staticApp.get('previous').disabled,true);
 assert.equal(staticApp.ctx.document.activeElement.id,'next','Chapter navigation never moves focus');
 if(!reduced){for(let i=0;i<5;i++)staticApp.scroll(-400);assert.equal(staticApp.inspect().playhead,0);assert.equal(staticApp.get('caption').attrs['aria-hidden'],'false');}
}
const prefix=filmSource.slice(0,filmSource.indexOf('  // The approved opening'));
const renderer=harness(prefix+'window.testRender=t=>{time=t;render(t);};})();');const at=t=>{renderer.ctx.testRender(t);return renderer.get('film').dataset;};
for(const[t,pvw,pgm]of [[0,'waiting','waiting'],[2.6,'phone','waiting'],[4.699,'phone','waiting'],[4.7,'phone','phone'],[9.7,'verse','phone'],[11.7,'verse','verse'],[15.2,'media','verse'],[17.3,'media','media'],[23.1,'song','media'],[24.8,'song','song']]){const state=at(t);assert.equal(state.preview,pvw);assert.equal(state.program,pgm);assert.equal(renderer.get('air-state').textContent,'OFF AIR');}
at(4.7);assert.ok(renderer.get('cut').classes.has('pressed'));at(14.5);assert.ok(renderer.get('selected-media').classes.has('selected'));
at(19.7);assert.ok(renderer.get('song-row').classes.has('selected'));assert.equal(renderer.get('eyebrow').textContent,'Planned · song follow');
assert.equal(at(29.199).captions,'false');assert.equal(at(29.2).captions,'true');assert.equal(at(36.299).streaming,'false');assert.equal(renderer.get('output-db').textContent,'n/a');
assert.equal(at(36.3).streaming,'true');assert.equal(renderer.get('start').textContent,'STOP STREAM');assert.equal(renderer.get('air-state').textContent,'OFF AIR');
for(const t of [0,6,13,19,26,33,40]){at(t);assert.equal(renderer.get('air-state').textContent,'OFF AIR');assert.equal(renderer.get('film').dataset.gainDb,'0.0');}
at(0);assert.equal(renderer.get('film').dataset.meterL,'0.0000');at(8);assert.ok(Number(renderer.get('film').dataset.meterL)>0);
at(33);assert.ok(renderer.get('cue-result').textContent.includes('Simulated readings'));assert.equal(renderer.get('output-db').textContent,'n/a');
assert(!/addEventListener\("(?:wheel|touchmove|keydown|pointerdown)"/.test(filmSource));assert(!/\b(?:fetch|AudioContext|getUserMedia|WebSocket)\s*\(/.test(filmSource));

function perfHarness(source,{reduced=false,hash='',width=1440,height=900,withCancel=true}={}){
 let now=0,nextId=1,pending=new Map(),io=null,ro=null,rafCount=0,cancelCount=0,layoutReads=0,w=width,h=height;
 const datasetWrites=[],events={},docEvents={},nodes={};
 class Element{
  constructor(id){
   this.id=id;this.style={};this.textContent='';this.innerHTML='';this.hidden=false;this.disabled=false;this.checked=false;this.tabIndex=0;
   this.attrs={};this.events={};this.classes=new Set();
   this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),toggle:(x,b)=>b?this.classes.add(x):this.classes.delete(x),contains:x=>this.classes.has(x)};
   this._dataset={};
   this.dataset=new Proxy(this._dataset,{set(target,key,value){if(id==='film')datasetWrites.push(String(key));target[key]=value;return true;}});
  }
  get clientWidth(){if(this.id==='film')layoutReads++;return w;}
  get clientHeight(){if(this.id==='film')layoutReads++;return h;}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
  setAttribute(k,v){this.attrs[k]=v;}
  contains(element){return mockContains(this,element);}
  emit(type,overrides={}){const event={target:this,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...overrides};for(const fn of this.events[type]??[])fn(event);return event;}
 }
 const get=id=>nodes[id]??=new Element(id);const query={matches:reduced,addEventListener:(type,fn)=>query.onchange=fn};
 const document={hidden:false,activeElement:get('outside'),documentElement:get('html'),getElementById:get,querySelector:()=>get('caption'),addEventListener:(type,fn)=>(docEvents[type]??=[]).push(fn)};
 const ctx={document,innerWidth:w,innerHeight:h,scrollY:0,location:{hash},performance:{now:()=>now},matchMedia:()=>query,addEventListener:(type,fn)=>(events[type]??=[]).push(fn),queueMicrotask:fn=>fn(),requestAnimationFrame:fn=>{rafCount++;const id=nextId++;pending.set(id,fn);return id;},IntersectionObserver:class{constructor(fn){io=fn;}observe(){}},ResizeObserver:class{constructor(fn){ro=fn;}observe(){}},history:{pushState:(_,__,fragment)=>ctx.location.hash=fragment},scrollTo:()=>{throw Error('Native scroll must not be hijacked');}};
 if(withCancel)ctx.cancelAnimationFrame=id=>{if(pending.delete(id))cancelCount++;};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(clockSource,ctx);vm.runInContext(source,ctx);
 return{
  ctx,get,
  metrics:()=>({rafCount,cancelCount,pendingCount:pending.size,layoutReads,datasetWritesCount:datasetWrites.length,datasetWrites:[...datasetWrites]}),
  clearWrites(){datasetWrites.length=0;},
  advance(ms){now+=ms;const cbs=[...pending.entries()];pending.clear();for(const[,fn]of cbs)fn(now);},
  event(type){for(const fn of events[type]??[])fn();},
  visibility(hidden){document.hidden=hidden;for(const fn of docEvents.visibilitychange??[])fn();},
  intersection(visible){io([{isIntersecting:visible}]);},
  scroll(delta){ctx.scrollY+=delta;for(const fn of events.scroll??[])fn();},
  focus(id){document.activeElement=get(id);get('film').emit(['outside','footer-download'].includes(id)?'focusout':'focusin');},
  resize(nw,nh){w=nw;h=nh;ctx.innerWidth=nw;ctx.innerHeight=nh;for(const fn of events.resize??[])fn();},
  setDims(nw,nh){w=nw;h=nh;ctx.innerWidth=nw;ctx.innerHeight=nh;},
   elementResize(nw,nh){w=nw;h=nh;ctx.innerWidth=nw;ctx.innerHeight=nh;if(ro)ro([{contentRect:{width:nw,height:nh}}]);},
  reduced(value){query.matches=value;query.onchange();},
  inspect:()=>ctx.emberstageFilm.inspect()
 };
}

// Performance regression checks: idle rAF stop/resume, zero per-frame layout reads, dirty-checked dataset writes, single scroll paint.
{
 // 1. Reduced-motion startup schedules zero rAF callbacks.
 const reducedIdle=perfHarness(filmSource,{reduced:true});
 assert.equal(reducedIdle.metrics().rafCount,0,'Reduced-motion startup must not schedule rAF');
 assert.equal(reducedIdle.metrics().pendingCount,0);
 reducedIdle.clearWrites();
 reducedIdle.scroll(400);
 assert.equal(reducedIdle.metrics().datasetWritesCount,0,'No-op scroll in reduced motion must not repaint');

 // 2. Startup writes playing once, caches dimensions, and runs full 40s authored playback with 0 per-frame layout reads.
 const perf=perfHarness(filmSource);
 const startup=perf.metrics();
 assert.equal(startup.datasetWrites.filter(k=>k==='playing').length,1,'playing dataset written once on startup');
 assert.equal(startup.layoutReads,2,'Startup reads clientWidth and clientHeight once');
 assert.equal(startup.pendingCount,1,'Active playback schedules one rAF');
 perf.advance(0);
 // Opening intro frame (only playhead changes)
 perf.clearWrites();
 perf.advance(50);
 assert.deepEqual(perf.metrics().datasetWrites,['playhead'],'Opening frame only writes changed playhead dataset key');
 // Advance past 5s intro into authored silence (t=5.05s -> 5.10s)
 for(let i=0;i<100;i++)perf.advance(50);
 perf.clearWrites();
 perf.advance(50);
 assert.deepEqual(perf.metrics().datasetWrites.sort(),['playhead','time'],'Silent active frame only writes time and playhead');
 // Gate stop & resume for all five gates with zero catch-up
 for(const gate of ['held','focused','hidden','offscreen','reduced']){
  const before=perf.inspect().playhead,cancelsBefore=perf.metrics().cancelCount;
  if(gate==='held'){perf.get('story-hold').checked=true;perf.get('story-hold').emit('change');}
  if(gate==='focused')perf.focus('story-hold');
  if(gate==='hidden')perf.visibility(true);
  if(gate==='offscreen')perf.intersection(false);
  if(gate==='reduced')perf.reduced(true);
  assert.equal(perf.metrics().pendingCount,0,`rAF stops when ${gate} blocks playback`);
  assert.equal(perf.metrics().cancelCount,cancelsBefore+1,`cancelAnimationFrame called on ${gate} block`);
  const rafWhileBlocked=perf.metrics().rafCount;
  for(let i=0;i<10;i++)perf.advance(500);
  assert.equal(perf.metrics().rafCount,rafWhileBlocked,`No idle rAF scheduled while ${gate}`);
  assert.equal(perf.inspect().playhead,before);
  if(gate==='held'){perf.get('story-hold').checked=false;perf.get('story-hold').emit('change');}
  if(gate==='focused')perf.focus('outside');
  if(gate==='hidden')perf.visibility(false);
  if(gate==='offscreen')perf.intersection(true);
  if(gate==='reduced')perf.reduced(false);
  assert.equal(perf.metrics().pendingCount,1,`rAF resumes when ${gate} unblocks`);
  perf.advance(10000);assert.equal(perf.inspect().playhead,before,`Zero catch-up on ${gate} resume`);
  perf.advance(50);assert.ok(perf.inspect().playhead>before,`Playback advances after ${gate} resume`);
 }
 // Finish playback to clock.end (45s) and verify zero per-frame layout reads and zero idle rAF at end.
 const readsBeforePlayback=perf.metrics().layoutReads;
 for(let i=0;i<1700;i++)perf.advance(50);
 assert.equal(perf.inspect().playhead,45,'Playback reaches clock.end');
 assert.equal(perf.metrics().layoutReads,readsBeforePlayback,'Zero per-frame layout reads across full 40s playback');
 assert.equal(perf.metrics().pendingCount,0,'rAF stops at clock.end');
 const rafAtEnd=perf.metrics().rafCount;
 for(let i=0;i<60;i++)perf.advance(50);
 assert.equal(perf.metrics().rafCount,rafAtEnd,'Zero idle rAF callbacks after clock.end');
 // Reverse scroll from clock.end restarts rAF and paints once (no scroll double-paint).
 perf.clearWrites();
 perf.scroll(-400);
 assert.equal(perf.metrics().pendingCount,1,'Reverse scroll from clock.end restarts rAF');
 assert.ok(perf.metrics().datasetWrites.includes('playhead'),'Scroll paints updated playhead');
 perf.clearWrites();
 perf.advance(50);
 assert.equal(perf.metrics().datasetWritesCount,0,'Quiet frame after scroll does not double-paint');
 perf.clearWrites();
 perf.scroll(0);
 assert.equal(perf.metrics().datasetWritesCount,0,'Zero-delta scroll does not repaint');
 // Advance back to end, then verify chapter seek restarts rAF.
 perf.advance(400);for(let i=0;i<120;i++)perf.advance(50);
 assert.equal(perf.inspect().playhead,45);assert.equal(perf.metrics().pendingCount,0);
 perf.ctx.location.hash='#camera';perf.event('hashchange');
 assert.equal(perf.metrics().pendingCount,1,'Chapter seek from clock.end restarts rAF');
 // Resize updates cached layout dimensions once.
 const readsBeforeResize=perf.metrics().layoutReads;
 perf.resize(390,844);
 assert.equal(perf.metrics().layoutReads,readsBeforeResize+2,'Resize refreshes cached clientWidth/clientHeight');
 perf.advance(500);
 assert.equal(perf.metrics().layoutReads,readsBeforeResize+2,'No layout reads on frames after resize');

 // 3. Zero initial dimensions recover cleanly without NaN and stop reading once laid out.
 const zeroInit=perfHarness(filmSource,{width:0,height:0});
 assert.ok(!/NaN|Infinity/.test(zeroInit.get('world').style.transform),'Zero initial dimensions produce valid transform');
 zeroInit.setDims(1440,900);
 zeroInit.advance(0);zeroInit.advance(50);
 const readsAfterLayout=zeroInit.metrics().layoutReads;
 for(let i=0;i<20;i++)zeroInit.advance(50);
 assert.equal(zeroInit.metrics().layoutReads,readsAfterLayout,'Layout reads stop once non-zero dimensions are cached');
}
// Lifecycle regressions: valid cached geometry must refresh on pageshow and on
// element-only size changes (no window resize), once per change rather than per
// frame; and a queued callback that could not be cancelled must not reschedule
// a duplicate loop after a quick hide/show.
{
 const restored=perfHarness(filmSource);
 restored.advance(0);
 const beforeTransform=restored.get('world').style.transform;
 const readsBeforePageshow=restored.metrics().layoutReads;
 restored.setDims(390,844);
 restored.event('pageshow');
 assert.equal(restored.metrics().layoutReads,readsBeforePageshow+2,'pageshow refreshes cached geometry once');
 assert.notEqual(restored.get('world').style.transform,beforeTransform,'pageshow repaints world with restored geometry');
 assert.ok(!/NaN|Infinity/.test(restored.get('world').style.transform),'pageshow geometry stays finite');
 const readsAfterPageshow=restored.metrics().layoutReads;
 restored.advance(50);restored.advance(50);
 assert.equal(restored.metrics().layoutReads,readsAfterPageshow,'No per-frame layout reads after pageshow refresh');

 const elSized=perfHarness(filmSource);
 elSized.advance(0);
 const elBefore=elSized.get('world').style.transform;
 const readsBeforeElement=elSized.metrics().layoutReads;
 elSized.elementResize(390,844);
 assert.equal(elSized.metrics().layoutReads,readsBeforeElement+2,'Element resize refreshes cached geometry once');
 assert.notEqual(elSized.get('world').style.transform,elBefore,'Element resize repaints world with new geometry');
 const readsAfterElement=elSized.metrics().layoutReads;
 elSized.advance(50);
 assert.equal(elSized.metrics().layoutReads,readsAfterElement,'No per-frame layout reads after element resize');

 const noCancel=perfHarness(filmSource,{withCancel:false});
 noCancel.advance(0);noCancel.advance(50);
 noCancel.visibility(true);
 noCancel.visibility(false);
 const rafBeforeBatch=noCancel.metrics().rafCount;
 noCancel.advance(50);
 assert.equal(noCancel.metrics().rafCount,rafBeforeBatch+1,'Stale callback does not reschedule a duplicate loop');
 assert.equal(noCancel.metrics().pendingCount,1,'Exactly one rAF loop remains after quick hide/show without cancel');
 const rafBeforeSecond=noCancel.metrics().rafCount;
 noCancel.advance(50);
 assert.equal(noCancel.metrics().rafCount,rafBeforeSecond+1,'Single loop reschedules once per frame without cancel');
 assert.equal(noCancel.metrics().pendingCount,1);
 noCancel.visibility(true);
 const rafWhileBlocked=noCancel.metrics().rafCount;
 noCancel.advance(50);
 assert.equal(noCancel.metrics().rafCount,rafWhileBlocked,'Stale callback while blocked does not reschedule');
 assert.equal(noCancel.metrics().pendingCount,0);
}
// Visible Pause/Play toggle synchronization, focusin exclusion, and zero-rAF pause behavior.
{
 const ctrl=perfHarness(filmSource);
 ctrl.advance(0);ctrl.advance(50);
 const btn=ctrl.get('playback-toggle');
 assert.equal(btn.attrs['aria-pressed'],undefined,'Initial playback button omits aria-pressed while playing');
 assert.equal(btn.textContent,'Pause');
 // Focusing #playback-toggle inside #film does not stall playback before activation.
 ctrl.focus('playback-toggle');
 assert.equal(ctrl.inspect().blocked,false,'Focus on playback toggle does not block playback');
 assert.equal(ctrl.metrics().pendingCount,1);
 // Clicking Pause while focused halts rAF immediately and syncs state + announcement.
 const pausedAt=ctrl.inspect().playhead;
 btn.emit('click');
 assert.equal(ctrl.inspect().held,true);
 assert.equal(ctrl.inspect().blocked,true);
 assert.equal(ctrl.metrics().pendingCount,0,'Clicking Pause stops rAF immediately');
 assert.equal(btn.attrs['aria-pressed'],undefined);
 assert.equal(btn.textContent,'Play');
 assert.equal(ctrl.get('story-hold').checked,true);
 assert.equal(ctrl.get('user-announcement').textContent,'Story paused.');
 const rafWhilePaused=ctrl.metrics().rafCount;
 for(let i=0;i<10;i++)ctrl.advance(500);
 assert.equal(ctrl.metrics().rafCount,rafWhilePaused,'No idle rAF scheduled while paused via toggle');
 assert.equal(ctrl.inspect().playhead,pausedAt,'Playhead remains frozen while paused');
 // Clicking Play while focus remains on #playback-toggle resumes without stalling or jumping.
 btn.emit('click');
 assert.equal(ctrl.inspect().held,false);
 assert.equal(ctrl.inspect().blocked,false,'Clicking Play while focused on toggle unblocks playback');
 assert.equal(ctrl.metrics().pendingCount,1,'Clicking Play reschedules rAF');
 assert.equal(btn.attrs['aria-pressed'],undefined);
 assert.equal(btn.textContent,'Pause');
 assert.equal(ctrl.get('story-hold').checked,false);
 assert.equal(ctrl.get('user-announcement').textContent,'Story playing.');
 ctrl.advance(10000);assert.equal(ctrl.inspect().playhead,pausedAt,'No frame jump on Play resume');
 ctrl.advance(50);assert.ok(ctrl.inspect().playhead>pausedAt,'Playhead advances smoothly after Play');
 // Sync with #story-hold and prefers-reduced-motion.
 ctrl.get('story-hold').checked=true;ctrl.get('story-hold').emit('change');
 assert.equal(btn.attrs['aria-pressed'],undefined);assert.equal(btn.textContent,'Play');
 ctrl.get('story-hold').checked=false;ctrl.get('story-hold').emit('change');
 assert.equal(btn.attrs['aria-pressed'],undefined);assert.equal(btn.textContent,'Pause');
 ctrl.reduced(true);
 assert.equal(btn.attrs['aria-pressed'],undefined);assert.equal(btn.textContent,'Play');
 ctrl.reduced(false);
 assert.equal(btn.attrs['aria-pressed'],undefined);assert.equal(btn.textContent,'Pause');
 // Reduced-motion startup reflects paused state and allows explicit opt-in Play.
 const redCtrl=perfHarness(filmSource,{reduced:true});
 assert.equal(redCtrl.get('playback-toggle').attrs['aria-pressed'],undefined);
 assert.equal(redCtrl.get('playback-toggle').textContent,'Play');
 redCtrl.focus('playback-toggle');
 redCtrl.get('playback-toggle').emit('click');
 assert.equal(redCtrl.inspect().blocked,false,'Explicit Play click resumes even after reduced-motion startup');
 assert.equal(redCtrl.metrics().pendingCount,1);
 assert.equal(redCtrl.get('playback-toggle').attrs['aria-pressed'],undefined);
 assert.equal(redCtrl.get('playback-toggle').textContent,'Pause');
}
// Build output check: dist/_headers must ship immutable + revalidation rules
// while public/_headers must not exist.
{
 const repoRoot=path.resolve(base,'..');
 execFileSync(process.execPath,[path.join(repoRoot,'scripts/build.mjs')],{cwd:repoRoot,stdio:'pipe'});
 assert(!fs.existsSync(path.join(base,'_headers')),'public/_headers must not exist; _headers is emitted only into dist/');
 const headersText=fs.readFileSync(path.join(repoRoot,'dist/_headers'),'utf8');
 assert(!/^\/\*\s*$/m.test(headersText),'dist/_headers must omit catch-all /* rule');
 assert(!/\.apk/i.test(headersText),'dist/_headers must not mark unversioned APK files immutable');
 const rules=new Map();
 let currentPath=null;
 for(const rawLine of headersText.split(/\r?\n/)){
  if(!rawLine.trim()||rawLine.trim().startsWith('#'))continue;
  if(!/^\s/.test(rawLine)){currentPath=rawLine.trim();rules.set(currentPath,[]);}
  else{assert(currentPath,'dist/_headers header line must follow a path pattern');rules.get(currentPath).push(rawLine.trim());}
 }
 for(const immutablePath of ['/*.woff2','/*.webp','/*.css','/*.js']){
  assert.deepEqual(rules.get(immutablePath),['Cache-Control: public, max-age=31536000, immutable'],`dist/_headers must set immutable Cache-Control for ${immutablePath}`);
 }
 for(const revalidatePath of ['/*.html','/version.json']){
  assert.deepEqual(rules.get(revalidatePath),['Cache-Control: public, max-age=0, must-revalidate'],`dist/_headers must set revalidation Cache-Control for ${revalidatePath}`);
 }
 for(const searchIndexPath of ['/docs/search-index.json','/*/docs/search-index.json']){
  assert.deepEqual(rules.get(searchIndexPath),['Cache-Control: public, max-age=3600, stale-while-revalidate=86400'],`dist/_headers must set SWR Cache-Control for ${searchIndexPath}`);
 }
 assert.equal(rules.size,8,'dist/_headers must contain only the eight expected cache rules');
}
// Font preload check: every HTML page in assets.json must preload its locale's
// primary font (IBMPlexSans.woff2 by default; NotoSansArabic-Regular.woff2 for ar)
// with as="font", type="font/woff2", and crossorigin before its stylesheet link.
{
 const repoRoot=path.resolve(base,'..');
 const assetFiles=JSON.parse(fs.readFileSync(path.join(repoRoot,'assets.json'),'utf8'));
 const defaultPreloadFont='IBMPlexSans.woff2';
 assert(fs.existsSync(path.join(base,defaultPreloadFont)),`Missing public/${defaultPreloadFont} on disk`);
 const derivedLangs=fs.readdirSync(path.join(repoRoot,'locales'),{withFileTypes:true})
  .filter(e=>e.isDirectory()&&e.name!=='en'&&fs.existsSync(path.join(repoRoot,'locales',e.name,'meta.json')))
  .map(e=>e.name);
 const localePreloadFont=new Map();
 for(const lang of derivedLangs){
  const meta=JSON.parse(fs.readFileSync(path.join(repoRoot,'locales',lang,'meta.json'),'utf8'));
  const font=(meta.preloadFont||defaultPreloadFont).replace(/^\/+/,'');
  assert(fs.existsSync(path.join(base,font)),`Missing public/${font} on disk for locale ${lang}`);
  localePreloadFont.set(lang,font);
 }
 assert.equal(localePreloadFont.get('ar'),'NotoSansArabic-Regular.woff2','Arabic locale must preload NotoSansArabic-Regular.woff2');
 const resolveLocalHref=(name,href)=>{
  if(href.startsWith('/'))return href.slice(1);
  const parts=name.includes('/')?name.slice(0,name.lastIndexOf('/')).split('/'):[];
  for(const seg of href.split('/')){
   if(seg==='..')parts.pop();
   else if(seg&&seg!=='.')parts.push(seg);
  }
  return parts.join('/');
 };
 const assertFontPreload=(name,text,{localized=false,preloadFont=defaultPreloadFont}={})=>{
  const expectedFont=preloadFont.replace(/^\/+/,'');
  const head=text.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  assert(head,`${name}: missing <head>`);
  const preloads=[...head.matchAll(/<link\b[^>]*\brel="preload"[^>]*>/gi)];
  assert.equal(preloads.length,1,`${name}: expected exactly one font preload link, found ${preloads.length}`);
  const tag=preloads[0][0];
  const href=tag.match(/\bhref="([^"]+)"/i)?.[1]??'';
  assert.equal(resolveLocalHref(name,href),expectedFont,`${name}: preload must target ${expectedFont}, got "${href}"`);
  if(localized)assert.equal(href,`/${expectedFont}`,`${name}: localized preload href must be "/${expectedFont}", got "${href}"`);
  assert(/\bas="font"/i.test(tag),`${name}: font preload missing as="font"`);
  assert(/\btype="font\/woff2"/i.test(tag),`${name}: font preload missing type="font/woff2"`);
  assert(/\bcrossorigin(?:\s*=\s*"(?:|anonymous)")?(?=[\s>])/i.test(tag),`${name}: font preload missing crossorigin`);
  const stylesheetIndex=head.search(/<link\b[^>]*\brel="stylesheet"[^>]*>/i);
  assert(stylesheetIndex!==-1,`${name}: missing stylesheet link`);
  assert(preloads[0].index<stylesheetIndex,`${name}: font preload must precede stylesheet link`);
 };
 const htmlFiles=assetFiles.filter(name=>name.endsWith('.html'));
 assert(htmlFiles.length>=91,`Expected at least 91 HTML pages in assets.json, found ${htmlFiles.length}`);
 for(const name of htmlFiles){
  const lang=derivedLangs.find(code=>name.startsWith(`${code}/`));
  const localized=Boolean(lang);
  const preloadFont=lang?localePreloadFont.get(lang):defaultPreloadFont;
  assertFontPreload(name,fs.readFileSync(path.join(base,name),'utf8'),{localized,preloadFont});
 }
 const sampleIndex=fs.readFileSync(path.join(base,'index.html'),'utf8');
 const samplePricing=fs.readFileSync(path.join(base,'pricing.html'),'utf8');
 const sampleArPricing=fs.readFileSync(path.join(base,'ar/pricing.html'),'utf8');
 assert.throws(()=>assertFontPreload('index.html',sampleIndex.replace(/<link\b[^>]*\brel="preload"[^>]*>/i,'')),/preload/);
 assert.throws(()=>assertFontPreload('index.html',sampleIndex.replace(/\bcrossorigin\b/i,'')),/crossorigin/);
 assert.throws(()=>assertFontPreload('pricing.html',samplePricing.replace(/(<link\b[^>]*\brel="preload"[^>]*>)\s*(<link\b[^>]*\brel="stylesheet"[^>]*>)/i,'$2\n  $1')),/precede stylesheet/);
 assert.throws(()=>assertFontPreload('es/pricing.html',samplePricing,{localized:true}),/\/IBMPlexSans\.woff2/);
 assert.throws(()=>assertFontPreload('ar/pricing.html',sampleArPricing.replace('/NotoSansArabic-Regular.woff2','/IBMPlexSans.woff2'),{localized:true,preloadFont:'NotoSansArabic-Regular.woff2'}),/NotoSansArabic-Regular\.woff2/);
 assert.throws(()=>assertFontPreload('es/pricing.html',sampleArPricing,{localized:true}),/IBMPlexSans\.woff2/);
}
console.log('PASS: production metadata/assets/cache paths; mobile intro CTA fade/Tab exclusion, focused autoplay/scroll hold, reverse seek/resize/deep-link/static entry; no review section/bottom row; 5s intro +0.5x one clock; native boost/reverse/quiet/cap; persistent focus/hold; hidden/offscreen/reduced resume; keyboard static entry and all six normal/reduced chapters; original CUT/Start/OFF AIR/planned-song/telemetry; idle rAF stop/resume, zero per-frame layout reads, dirty-checked dataset writes, single scroll paint. Browser pixels, actual keyboard/scroll and accessibility conformance are not verified.');
