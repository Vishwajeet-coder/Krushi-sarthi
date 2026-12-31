const baseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/+$/, '');
const defaultTimeoutMs = Number(import.meta.env.VITE_API_TIMEOUT_MS) || 12000;

export class ApiClientError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_FAILED', details = null } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function makeUrl(path, query) {
  const url = new URL(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`);
  for (const [key, rawValue] of Object.entries(query || {})) {
    if (rawValue === undefined || rawValue === null || rawValue === '') continue;
    const value = Array.isArray(rawValue) ? rawValue.join(',') : rawValue;
    url.searchParams.set(key, String(value));
  }
  return url;
}

export async function requestJson(path, { method = 'GET', query, body, signal, timeoutMs = defaultTimeoutMs } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort('timeout'), timeoutMs);
  const abortFromParent = () => controller.abort(signal?.reason || 'cancelled');
  if (signal?.aborted) abortFromParent();
  else signal?.addEventListener('abort', abortFromParent, { once: true });
  try {
    let response;
    try {
      response = await fetch(makeUrl(path, query), {
        method,
        headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
    } catch (error) {
      if (signal?.aborted) throw new ApiClientError('Request cancelled.', { code: 'CANCELLED' });
      if (controller.signal.aborted) throw new ApiClientError('The server took too long to respond.', { code: 'TIMEOUT' });
      throw new ApiClientError('Cannot connect to the Krushi Sarthi server. Check that it is running and try again.', { code: 'NETWORK_ERROR' });
    }
    let payload;
    try { payload = await response.json(); }
    catch { throw new ApiClientError('The server returned an unreadable response.', { status: response.status, code: 'INVALID_JSON' }); }
    if (!response.ok || payload?.success === false) {
      const status = response.status || payload?.statusCode || 500;
      throw new ApiClientError(payload?.message || 'The request could not be completed.', {
        status,
        code: status === 400 || status === 422 ? 'INVALID_INPUT' : status === 404 ? 'NOT_FOUND' : status >= 500 ? 'SERVER_ERROR' : 'REQUEST_FAILED',
        details: payload,
      });
    }
    if (!payload || typeof payload !== 'object' || !Object.hasOwn(payload, 'data')) {
      throw new ApiClientError('The server returned a response in an unexpected format.', { status: response.status, code: 'INVALID_RESPONSE' });
    }
    return payload.data;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', abortFromParent);
  }
}

function optionArray(data, field) {
  if (!data || !Array.isArray(data[field])) throw new ApiClientError(`The server returned an invalid ${field} list.`, { code: 'INVALID_RESPONSE' });
  return data[field];
}

export const api = {
  getCrops: (options = {}) => requestJson('/markets/crops', options).then((data) => optionArray(data, 'crops')),
  getStates: (options = {}) => requestJson('/markets/states', options).then((data) => optionArray(data, 'states')),
  getDistricts: (state, options = {}) => requestJson('/markets/districts', { ...options, query: { state } }).then((data) => optionArray(data, 'districts')),
  getGrades: (query = {}, options = {}) => requestJson('/markets/grades', { ...options, query }).then((data) => optionArray(data, 'grades')),
  getVarieties: (query = {}, options = {}) => requestJson('/markets/varieties', { ...options, query }).then((data) => optionArray(data, 'varieties')),
  getEligibleMarkets: (query, options = {}) => requestJson('/markets/eligible', { ...options, query }),
  getMarketPrices: (query, options = {}) => requestJson('/market/prices', { ...options, query }).then((data) => {
    if (!data || !Array.isArray(data.records)) throw new ApiClientError('The server returned historical prices in an unexpected format.', { code: 'INVALID_RESPONSE' });
    return data;
  }),
  getForecast: (query, options = {}) => requestJson('/forecast', { ...options, query }),
  estimateCosts: (body, options = {}) => requestJson('/costs/estimate', { ...options, method: 'POST', body }),
  compare: (body, options = {}) => requestJson('/compare', { ...options, method: 'POST', body }),
};

export const getApiBaseUrl = () => baseUrl;

export function userFacingError(error, t) {
  switch (error?.code) {
    case 'NETWORK_ERROR': return t.apiUnavailable;
    case 'TIMEOUT': return t.requestTimedOut;
    case 'INVALID_INPUT': return t.invalidInput;
    case 'SERVER_ERROR': return t.serverError;
    case 'INVALID_RESPONSE':
    case 'INVALID_JSON': return t.responseProblem;
    case 'CONFIGURATION_ERROR': return t.configurationProblem;
    case 'CANCELLED': return '';
    default: return error?.message || t.requestFailed;
  }
}
