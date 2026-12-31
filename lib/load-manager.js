'use strict';

// Single-slot cache, kept as it was for now. Per-URL caching is planned
// as a follow-up feature.
const dataStore = {};

const isURL = (s) => {
  return /^(http|https):/.test(s);
};

module.exports = function (config, cb) {
  if (isURL(config.url)) {
    if (!dataStore.url) {
      dataStore.url = {};
    }
    dataStore.url.source = config.url;
    // An explicit undefined (or anything that is not a usable number)
    // falls back to the default, otherwise the comparison below is
    // always false and the cache would never expire.
    dataStore.url.expires =
      Number.isFinite(config.expires) && config.expires >= 0
        ? config.expires
        : 30000;

    const timeDiff = dataStore.url.previousRequest
      ? Date.now() - dataStore.url.previousRequest
      : Number.MAX_SAFE_INTEGER;
    const needRequest = timeDiff >= dataStore.url.expires || !dataStore.url.data;

    if (needRequest) {
      fetch(config.url, { headers: { accept: 'application/json' } })
        .then(async (response) => {
          if (!response.ok) {
            const err = new Error('Request failed with status ' + response.status);
            err.status = response.status;
            throw err;
          }
          return response.json();
        })
        .then((body) => {
          dataStore.url.data = body;
          dataStore.url.previousRequest = Date.now();
          cb(null, body);
        })
        .catch(cb);
    } else {
      cb(null, dataStore.url.data);
    }
    return null;
  } else if (config.data) {
    return cb(null, config.data);
  }

  throw new Error('Unsupported source ' + config.url);
};
