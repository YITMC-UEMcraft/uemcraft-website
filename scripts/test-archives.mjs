// node scripts/test-archives.mjs — Node 20+、PHP CLI（pdo_sqlite、zip）。使用隔离的网站目录。
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';

const root = mkdtempSync(join(tmpdir(), 'uemcraft-zip-test-'));
const site = join(root, 'site');
const env = { ...process.env, SITE_DB_DRIVER: 'sqlite', ZIP_TEMP_DIR: root, ZIP_MAX_MB: '128' };
const options = { cwd: site, env, windowsHide: true };
const php = ['-d', 'post_max_size=2M', '-d', 'memory_limit=32M'];
if (process.platform === 'win32') {
  const ext = execFileSync('php', ['-r', 'echo dirname(PHP_BINARY);']).toString() + '/ext';
  php.push('-d', 'extension_dir=' + ext);
}
for (const ext of ['pdo_sqlite', 'zip']) {
  if (!execFileSync('php', [...php, '-r', 'echo (int)extension_loaded("' + ext + '");']).toString().includes('1')) {
    php.push('-d', 'extension=' + ext);
  }
}

let server;
let log = '';
try {
  mkdirSync(join(site, 'api'), { recursive: true });
  for (const file of ['archives', 'common', 'works', 'dashboard']) {
    copyFileSync(new URL('../api/' + file + '.php', import.meta.url), join(site, 'api', file + '.php'));
  }
  const sessions = JSON.parse(execFileSync('php', [...php, '-r', String.raw`
    $_SERVER['REQUEST_METHOD'] = 'GET';
    require 'api/common.php';
    $db = getSiteDb();
    $insert = $db->prepare("INSERT INTO users (sub, role, perms_json, created_at, updated_at) VALUES (?, 'admin', ?, 1, 1)");
    foreach ([['archives', 'works'], ['images'], ['archives']] as $i => $nodes) {
        $insert->execute(["test$i", json_encode($nodes)]);
        $users[] = createUserSession($db, $db->lastInsertId());
    }
    $stream = fopen('../payload', 'wb');
    for ($i = 0; $i < 64; $i++) fwrite($stream, str_repeat('x', 1048576));
    fclose($stream);
    $zip = new ZipArchive();
    $zip->open('../sample.zip', ZipArchive::CREATE);
    $zip->addFile('../payload', 'assets/test.bin');
    $zip->setCompressionName('assets/test.bin', ZipArchive::CM_STORE);
    $zip->close();
    echo json_encode($users);
  `], options));
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = '127.0.0.1:' + probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  server = spawn('php', [...php, '-S', address], options);
  server.stderr.on('data', chunk => { log += chunk; });
  await once(server.stderr, 'data');
  const origin = 'http://' + address;
  async function api(action, data, expected = 200, user = 0, module = 'archives') {
    const binary = Buffer.isBuffer(data);
    const headers = { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' };
    if (sessions[user]) headers.Cookie = 'uemcraft_sid=' + sessions[user];
    const response = await fetch(origin + '/api/' + module + '.php?action=' + action, {
      method: data ? 'POST' : 'GET', headers, body: binary ? data : JSON.stringify(data)
    });
    const raw = await response.text();
    assert.equal(response.status, expected, action + ' ' + raw.slice(0, 400));
    const result = JSON.parse(raw);
    assert.equal(result.success, expected === 200);
    return result.data;
  }
  await api('list', undefined, 401, -1);
  await api('list', undefined, 403, 1);
  await api('start', { name: 'x.txt', size: 35 }, 400);
  await api('start', { name: 'x.zip', size: 129 * 1048576 }, 413);
  const name = 'UEM 图集 1.2.ZIP';
  const bad = await api('start', { name, size: 50 });
  const badChunk = 'chunk&id=' + bad.id + '&offset=0';
  await api(badChunk, Buffer.alloc(50), 403, 2);
  await api(badChunk, Buffer.alloc(50), 400);
  const fake = Buffer.alloc(50);
  fake.write('PK\x03\x04');
  await api(badChunk, fake);
  await api('finish', bad, 422);
  await api('cancel', bad);
  assert.deepEqual(await api('list'), []);
  const stale = await api('start', { name, size: 50 });
  const stalePath = readdirSync(root).find(path => path.endsWith(stale.id + '.json'));
  utimesSync(join(root, stalePath), 1, 1);
  const zip = readFileSync(join(root, 'sample.zip'));
  const { id, chunkSize } = await api('start', { name, size: zip.length });
  assert.ok(!readdirSync(root).some(path => path.includes(stale.id)));
  const chunk = offset => 'chunk&id=' + id + '&offset=' + offset;
  await api(chunk(chunkSize), zip.subarray(chunkSize, chunkSize * 2), 409);
  await api(chunk(0), zip.subarray(0, 40), 400);
  await api(chunk(0), zip.subarray(0, chunkSize));
  await api('finish', { id }, 409);
  assert.deepEqual(readdirSync(join(site, 'assets/downloads')), []);
  for (let offset = 0; offset < zip.length; offset += chunkSize) {
    const body = zip.subarray(offset, offset + chunkSize);
    assert.equal((await api(chunk(offset), body)).offset, offset + body.length);
  }
  const file = await api('finish', { id });
  assert.deepEqual(await api('finish', { id }), file);
  assert.deepEqual(await api('list'), [file]);
  assert.equal(file.name, name);
  assert.equal(file.size, zip.length);
  assert.equal(file.sha1, createHash('sha1').update(zip).digest('hex'));
  assert.match(file.url, /^\/assets\/downloads\/[\w-]+\.zip$/);
  const direct = origin + file.url;
  const downloaded = await fetch(direct);
  assert.equal(downloaded.status, 200);
  assert.ok(zip.equals(Buffer.from(await downloaded.arrayBuffer())));
  assert.equal((await api('', undefined, 200, 0, 'dashboard')).stats.archives.total, 1);
  const links = [{ name: '图集下载', url: file.url }];
  const work = await api('create', { title: '示例', slug: 'zip-test', download_links: links }, 200, 0, 'works');
  assert.deepEqual((await api('detail&id=' + work.id, undefined, 200, -1, 'works')).download_links, links);
  await api('delete', { id }, 409);
  await api('delete', { id: work.id }, 200, 0, 'works');
  await api('delete', { id });
  assert.equal((await fetch(direct)).status, 404);
  assert.deepEqual(await api('list'), []);
  assert.ok(!readdirSync(root).some(path => path.startsWith('uemcraft-zip-')));
  assert.doesNotMatch(log, /PHP (Warning|Fatal error|Deprecated)/);
  console.log('PASS', zip.length, 'bytes,', Math.ceil(zip.length / chunkSize), 'chunks, sha1', file.sha1);
} catch (error) {
  console.error(log.slice(-1200));
  throw error;
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await once(server, 'exit');
  }
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
