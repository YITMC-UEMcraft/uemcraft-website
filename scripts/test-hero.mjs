// node scripts/test-hero.mjs — Node 20+、PHP CLI（pdo_sqlite、fileinfo）。仅使用临时网站和数据库。
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const php = ['-d', 'upload_max_filesize=12M', '-d', 'post_max_size=13M'];
if (process.platform === 'win32') {
  const dir = execFileSync('php', ['-r', 'echo dirname(PHP_BINARY);']).toString();
  php.push('-d', 'extension_dir=' + join(dir, 'ext'));
}
for (const ext of ['pdo_sqlite', 'fileinfo']) {
  if (execFileSync('php', [...php, '-r', 'echo (int)extension_loaded("' + ext + '");']).toString() === '0') {
    php.push('-d', 'extension=' + ext);
  }
}
const site = mkdtempSync(join(tmpdir(), 'uemcraft-hero-test-'));
const options = { cwd: site, env: { ...process.env, SITE_DB_DRIVER: 'sqlite' }, windowsHide: true };
let server;
let log = '';
try {
  mkdirSync(join(site, 'api'));
  mkdirSync(join(site, 'assets/img'), { recursive: true });
  for (const file of ['common', 'images', 'stats']) {
    copyFileSync(new URL('../api/' + file + '.php', import.meta.url), join(site, 'api', file + '.php'));
  }
  const [editor, uploader, admin] = JSON.parse(execFileSync('php', [...php, '-r', `
    $_SERVER['REQUEST_METHOD'] = 'GET';
    require 'api/common.php';
    $db = getSiteDb();
    $insert = $db->prepare("INSERT INTO users (sub, role, perms_json, created_at, updated_at) VALUES (?, 'admin', ?, 1, 1)");
    foreach ([['stats'], ['images'], ['stats', 'images']] as $i => $nodes) {
        $insert->execute(["test$i", json_encode($nodes)]);
        $tokens[] = createUserSession($db, $db->lastInsertId());
    }
    // 模拟上线前已有用户、尚无轮播表的站点。
    $db->exec("DROP TABLE site_hero_images");
    echo json_encode($tokens);
  `], options));
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = '127.0.0.1:' + probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  server = spawn('php', [...php, '-S', address], options);
  server.stderr.on('data', chunk => { log += chunk; });
  await once(server.stderr, 'data');

  async function call(url, session, body, expected = 200) {
    const headers = session ? { Cookie: 'uemcraft_sid=' + session } : {};
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await fetch('http://' + address + '/api/' + url, { headers, method: body ? 'POST' : 'GET', body });
    const text = await response.text();
    assert.equal(response.status, expected, url + ' ' + text.slice(0, 300));
    const result = JSON.parse(text);
    assert.equal(result.success, expected === 200);
    return result;
  }
  const read = () => call('stats.php?action=hero');
  const save = (images, status, user = editor) => call('stats.php?action=save_hero', user, { images }, status);
  const jpg = new Blob([readFileSync(new URL('../assets/img/bg-2.jpg', import.meta.url))], { type: 'image/jpeg' });
  function upload(name, status, user = uploader) {
    const data = new FormData();
    data.append('file', jpg, name);
    return call('images.php?action=upload&folder=hero', user, data, status);
  }
  const { data: defaults, limit } = await read();
  assert.deepEqual(defaults, [1, 2, 3, 4].map(n => '/assets/img/bg-' + n + '.jpg'));
  await save(defaults, 401, null);
  await save(defaults, 403, uploader);
  await upload('day.jpg', 403, editor);
  await upload('day.png', 400);
  const { data: photo } = await upload('清晨.jpg');
  assert.equal((await call('images.php?action=list&folder=hero', uploader)).data[0].url, photo.url);
  const selection = [defaults[2], photo.url, defaults[0]];
  await save(selection);
  for (const invalid of [[], Array(limit + 1).fill(photo.url), [photo.url, photo.url], ['/assets/img/hero/absent.jpg'],
    ['https://example.org/pic.jpg'], [photo.url.replace('hero/', 'HERO/')], [null]]) {
    await save(invalid, 400);
  }
  assert.deepEqual((await read()).data, selection);
  const file = { folder: 'hero', name: photo.name, newName: 'Morning Sky.JPG' };
  const blocked = await call('images.php?action=rename', admin, file, 409);
  assert.equal(blocked.refs[0].field, 'hero');
  assert.equal((await call('images.php?action=delete', uploader, file, 409)).restricted, true);
  await save(defaults);
  const { data: renamed } = await call('images.php?action=rename', uploader, file);
  await save([renamed.url]);
  assert.deepEqual((await read()).data, [renamed.url]);
  await save(defaults);
  await call('images.php?action=delete', uploader, renamed);
  assert.deepEqual((await read()).data, defaults);
  assert.doesNotMatch(log, /PHP (Warning|Fatal error|Deprecated)/);
  console.log('PASS 轮播迁移、权限、上传、排序、校验、引用保护、恢复默认图');
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await once(server, 'exit');
  }
  rmSync(site, { recursive: true, force: true, maxRetries: 3 });
}
