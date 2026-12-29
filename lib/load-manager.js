'use strict';

const crypto = require('crypto');

// Cache entries are kept per URL (plus a fingerprint of the headers and
// auth used, so different credentials never share an entry).
const cache = new Map();

const isURL = (s) => {
  return /^(http|https):/.test(s);
};

function buildHeaders(config) {
  const headers = Object.assign({ accept: 'application/json' }, config.headers || {});
  const auth = config.auth;
  if (auth) {
    if (typeof auth === 'string') {
      headers.authorization = 'Bearer ' + auth;
    } else if (auth.bearer) {
      headers.authorization = 'Bearer ' + auth.bearer;
    } else if (auth.username !== undefined) {
      const raw = auth.username + ':' + (auth.password || '');
      headers.authorization = 'Basic ' + Buffer.from(raw).toString('base64');
    }
  }
  return headers;
}

function cacheKey(config, headers) {
  const fingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify(headers))
    .digest('hex');
  return config.url + '\n' + fingerprint;
}

async function load(config) {
  if (!isURL(config.url)) {
    if (config.data) return config.data;
    throw new Error('Unsupported source ' + config.url);
  }

  const headers = buildHeaders(config);
  const key = cacheKey(config, headers);
  const entry = cache.get(key);
  const expires = config.expires === undefined ? 30000 : config.expires;
  const fresh = entry && entry.data !== undefined && Date.now() - entry.fetchedAt < expires;

  if (fresh && !config.forceRefresh) {
    return entry.data;
  }
  if (entry && entry.pending && !config.forceRefresh) {
    return entry.pending;
  }

  const pending = (async () => {
    try {
      const response = await fetch(config.url, { headers });
      if (!response.ok) {
        const err = new Error('Request failed with status ' + response.status);
        err.status = response.status;
        throw err;
      }
      const body = await response.json();
      cache.set(key, { data: body, fetchedAt: Date.now() });
      return body;
    } catch (err) {
      if (config.staleOnError && entry && entry.data !== undefined) {
        // Keep serving the last good copy, and keep its old timestamp
        // so the next call tries to refresh again.
        cache.set(key, { data: entry.data, fetchedAt: entry.fetchedAt });
        return entry.data;
      }
      if (entry && entry.data !== undefined) {
        cache.set(key, { data: entry.data, fetchedAt: entry.fetchedAt });
      } else {
        cache.delete(key);
      }
      throw err;
    }
  })();

  cache.set(key, {
    data: entry ? entry.data : undefined,
    fetchedAt: entry ? entry.fetchedAt : 0,
    pending,
  });
  return pending;
}

module.exports = function (config, cb) {
  load(config).then((data) => cb(null, data), cb);
  return null;
};
module.exports.load = load;
module.exports.clearCache = function () {
  cache.clear();
};
