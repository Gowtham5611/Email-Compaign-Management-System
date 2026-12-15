import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

let activeSlowCount = 0;
const slowListeners = new Set();

const notifySlowListeners = () => {
  const isWaking = activeSlowCount > 0;
  slowListeners.forEach((cb) => cb(isWaking));
};

export const subscribeServerWaking = (callback) => {
  slowListeners.add(callback);
  callback(activeSlowCount > 0);
  return () => slowListeners.delete(callback);
};

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Attach JWT Token & track slow cold starts
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    const timer = setTimeout(() => {
      config._countedSlow = true;
      activeSlowCount += 1;
      notifySlowListeners();
    }, 1500);
    config._slowTimer = timer;

    return config;
  },
  (error) => Promise.reject(error)
);

const finishSlowTimer = (config) => {
  if (!config) return;
  if (config._slowTimer) {
    clearTimeout(config._slowTimer);
    config._slowTimer = null;
  }
  if (config._countedSlow) {
    config._countedSlow = false;
    activeSlowCount = Math.max(0, activeSlowCount - 1);
    notifySlowListeners();
  }
};

// Response Interceptor: Clear waking state + handle 401 redirect cleanly
api.interceptors.response.use(
  (response) => {
    finishSlowTimer(response.config);
    return response;
  },
  (error) => {
    finishSlowTimer(error.config);
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
