import assert from 'node:assert/strict';
import {readFileSync, appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const account = 'f21a69cc332850946af3ef0eda93a2b2';
const api = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/emberstage`;
const token = process.env.CLOUDFLARE_API_TOKEN;
const mode = process.argv[2];
assert(token, 'Missing Pages API token');
assert.equal(process.env.CLOUDFLARE_ACCOUNT_ID, account);
async function request(path = '') {
  const response = await fetch(api + path, {headers: {Authorization: `Bearer ${token}`}, signal: AbortSignal.timeout(30000)});
  assert(response.ok, `Cloudflare API status ${response.status}`);
  const data = await response.json();
  assert.equal(data.success, true, 'Cloudflare request failed');
  return data.result;
}
const project = await request();
assert.equal(project.production_branch, 'main');
assert.equal(project.source, undefined, 'Do not change an unexpected Git-integrated project');
assert.deepEqual([...project.domains].sort(), ['emberstage.live', 'emberstage.pages.dev', 'www.emberstage.live'].sort());
// No uses_functions assertion on the pre-deploy canonical deployment: the
// first Functions release transitions from a static-only canonical deploy.
if (mode === 'preflight') {
  console.log(`Existing project verified; current production ${project.canonical_deployment.id}`);
} else {
  assert(['main', 'migration-preview'].includes(mode));
  const deployments = await request('/deployments?per_page=10');
  const deployment = deployments.find(item => item.deployment_trigger.metadata.commit_hash === process.env.GITHUB_SHA && item.deployment_trigger.metadata.branch === mode && item.latest_stage.status === 'success');
  assert(deployment, 'No successful deployment for this exact commit/branch');
  const details = await request(`/deployments/${deployment.id}`);
  assert.equal(details.environment, mode === 'main' ? 'production' : 'preview');
  // functions/ (edge pricing) ships intentionally since PR #4; the
  // deployment must report it so a silent bundling miss fails the gate.
  assert.equal(details.uses_functions, true);
  assert.deepEqual(Object.keys(details.files).sort(), JSON.parse(readFileSync('assets.json')).map(name => '/' + name).concat('/version.json').sort());
  if (mode === 'migration-preview') {
    const baseline = JSON.parse(readFileSync('migration/baseline.json'));
    assert.equal(project.canonical_deployment.id, baseline.deployment, 'Live baseline changed during migration');
    for (const [name, hash] of Object.entries(baseline.files)) {
      assert.equal(details.files[name], name === '/index.html' ? 'ab2777fde6235115d41bd531d09bc797' : hash, `Migration changed ${name}`);
    }
  } else {
    assert.equal(project.canonical_deployment.id, details.id, 'Another deployment superseded this release');
  }
  const hosts = mode === 'main' ? ['https://emberstage.live', 'https://www.emberstage.live'] : [details.url];
  for (const host of hosts) {
    for (const route of ['/', '/privacy', '/terms', '/pricing', '/downloads', '/native-logo.png']) {
      const response = await fetch(host + route, {headers: {'User-Agent': 'WhatsApp/2.24 Emberstage-Deployment-Check'}, signal: AbortSignal.timeout(30000)});
      assert.equal(response.status, 200, `${host}${route}`);
      if (route === '/native-logo.png') {
        assert.match(response.headers.get('content-type'), /image\/png/);
        const data = Buffer.from(await response.arrayBuffer());
        assert.equal(createHash('sha256').update(data).digest('hex'), createHash('sha256').update(readFileSync('public/native-logo.png')).digest('hex'));
      } else {
        assert.match(response.headers.get('content-type'), /text\/html/);
        const text = await response.text();
        assert.match(text, /<h1\b/i);
        if (route === '/') assert.match(text, /property="og:image" content="https:\/\/emberstage\.live\/native-logo\.png"/);
        if (route === '/privacy') assert.match(text, /Privacy Policy/);
        if (route === '/terms') assert.match(text, /Terms of Service/);
      }
    }
  }
  const summary = `Deployment ${details.id}\n${details.url}\nBranch: ${mode}\nCommit: ${process.env.GITHUB_SHA}\nAll ${Object.keys(details.files).length} assets and public routes verified.\n`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}
