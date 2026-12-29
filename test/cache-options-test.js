'use strict';

const assert = require('assert');
const http = require('http');
const jsonRemoteSearchFactory = require('../');

describe('per-URL cache and options', function () {
  let server;
  let baseUrl;
  let counts;
  let failPaths;

  before(function (done) {
    counts = {};
    failPaths = new Set();
    server = http.createServer((req, res) => {
      counts[req.url] = (counts[req.url] || 0) + 1;
      if (failPaths.has(req.url)) {
        res.writeHead(503, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'down' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        path: req.url,
        count: counts[req.url],
        authorization: req.headers.authorization || null,
        custom: req.headers['x-custom'] || null,
      }));
    });
    server.listen(0, '127.0.0.1', () => {
      baseUrl = 'http://127.0.0.1:' + server.address().port;
      done();
    });
  });

  after(function (done) {
    server.close(done);
  });

  beforeEach(function () {
    jsonRemoteSearchFactory.clearCache();
    counts = {};
    failPaths = new Set();
  });

  it('caches each URL separately', async function () {
    const a = jsonRemoteSearchFactory({ url: baseUrl + '/a.json', expires: 60000 });
    const b = jsonRemoteSearchFactory({ url: baseUrl + '/b.json', expires: 60000 });
    assert.strictEqual((await a('path')).value, '/a.json');
    assert.strictEqual((await b('path')).value, '/b.json');
    assert.strictEqual((await a('path')).value, '/a.json');
    assert.strictEqual(counts['/a.json'], 1);
    assert.strictEqual(counts['/b.json'], 1);
  });

  it('sends custom headers and a bearer token', async function () {
    const search = jsonRemoteSearchFactory({
      url: baseUrl + '/secure.json',
      expires: 0,
      headers: { 'x-custom': 'yes' },
      auth: 'token-123',
    });
    assert.strictEqual((await search('authorization')).value, 'Bearer token-123');
    assert.strictEqual((await search('custom')).value, 'yes');
  });

  it('sends basic auth', async function () {
    const search = jsonRemoteSearchFactory({
      url: baseUrl + '/basic.json',
      expires: 0,
      auth: { username: 'user', password: 'pass' },
    });
    const expected = 'Basic ' + Buffer.from('user:pass').toString('base64');
    assert.strictEqual((await search('authorization')).value, expected);
  });

  it('does not share a cache entry across different auth', async function () {
    const one = jsonRemoteSearchFactory({ url: baseUrl + '/shared.json', expires: 60000, auth: 'one' });
    const two = jsonRemoteSearchFactory({ url: baseUrl + '/shared.json', expires: 60000, auth: 'two' });
    assert.strictEqual((await one('authorization')).value, 'Bearer one');
    assert.strictEqual((await two('authorization')).value, 'Bearer two');
    assert.strictEqual(counts['/shared.json'], 2);
  });

  it('forceRefresh bypasses a fresh cache entry', async function () {
    const search = jsonRemoteSearchFactory({ url: baseUrl + '/force.json', expires: 60000 });
    assert.strictEqual((await search('count')).value, 1);
    assert.strictEqual((await search('count')).value, 1);
    assert.strictEqual((await search('count', { forceRefresh: true })).value, 2);
  });

  it('serves stale data on error only when staleOnError is set', async function () {
    const search = jsonRemoteSearchFactory({ url: baseUrl + '/stale.json', expires: 0 });
    assert.strictEqual((await search('count')).value, 1);
    failPaths.add('/stale.json');
    await assert.rejects(search('count'), (err) => err.status === 503);
    assert.strictEqual((await search('count', { staleOnError: true })).value, 1);
  });

  it('clearCache drops cached entries', async function () {
    const search = jsonRemoteSearchFactory({ url: baseUrl + '/clear.json', expires: 60000 });
    assert.strictEqual((await search('count')).value, 1);
    jsonRemoteSearchFactory.clearCache();
    assert.strictEqual((await search('count')).value, 2);
  });
});
