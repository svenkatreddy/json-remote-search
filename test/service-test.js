'use strict';

const assert = require('assert');
const http = require('http');
const jsonRemoteSearchFactory = require('../');

describe('json-remote-search', function () {
  let server;
  let baseUrl;
  let requestCount;
  let failNext;

  before(function (done) {
    requestCount = 0;
    failNext = false;
    server = http.createServer((req, res) => {
      requestCount += 1;
      if (failNext) {
        failNext = false;
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'boom' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        people: [
          { name: 'Matt', country: 'NZ' },
          { name: 'Pete', country: 'AU' },
        ],
        requestCount,
      }));
    });
    server.listen(0, '127.0.0.1', () => {
      baseUrl = 'http://127.0.0.1:' + server.address().port + '/data.json';
      done();
    });
  });

  after(function (done) {
    server.close(done);
  });

  it('fetches remote json and answers a query', async function () {
    const search = jsonRemoteSearchFactory({ url: baseUrl, expires: 0 });
    const result = await search('people[country=NZ].name');
    assert.strictEqual(result.value, 'Matt');
  });

  it('answers a query from local data without a request', async function () {
    const before = requestCount;
    const search = jsonRemoteSearchFactory({ data: { people: [{ name: 'Local', country: 'NZ' }] } });
    const result = await search('people[country=NZ].name');
    assert.strictEqual(result.value, 'Local');
    assert.strictEqual(requestCount, before);
  });

  it('rejects on a non-2xx response', async function () {
    failNext = true;
    const search = jsonRemoteSearchFactory({ url: baseUrl, expires: 0 });
    await assert.rejects(search('people'), (err) => err.status === 500);
  });

  it('serves from cache until the expiry passes', async function () {
    const search = jsonRemoteSearchFactory({ url: baseUrl, expires: 60000 });
    const first = await search('requestCount');
    const countAfterFirst = requestCount;
    const second = await search('requestCount');
    assert.strictEqual(second.value, first.value);
    assert.strictEqual(requestCount, countAfterFirst);
  });
});
