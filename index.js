'use strict';

const jsonQuery = require('json-query');
const loadManager = require('./lib/load-manager');

const defaultConfig = {
  url: '',
  expires: 30000,
  headers: undefined,
  auth: undefined,
  forceRefresh: false,
  staleOnError: false,
};

const jsonRemoteSearch = (paramConfig) => {
  const config = Object.assign({}, defaultConfig, paramConfig);
  return (query, paramOptions) => {
    const options = paramOptions || {};
    // Per-call options win over the factory config for these fields.
    const effective = Object.assign({}, config);
    for (const field of ['headers', 'auth', 'forceRefresh', 'staleOnError', 'expires']) {
      if (options[field] !== undefined) effective[field] = options[field];
    }
    return loadManager.load(effective).then((data) => {
      return jsonQuery(query, { data: data, locals: options.locals || '' });
    });
  };
};

jsonRemoteSearch.clearCache = loadManager.clearCache;

module.exports = jsonRemoteSearch;
