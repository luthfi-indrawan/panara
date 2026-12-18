import axios from "axios";
import { API_BASE_URL } from "./constants";

// In-memory JWT access token store (never localStorage or sessionStorage)
let inMemoryAccessToken = null;
let onSessionExpiredCallback = null;

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function setOnSessionExpired(cb) {
  onSessionExpiredCallback = typeof cb === "function" ? cb : null;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

const AUTH_SKIP_REFRESH_PATHS = [
  "/auth/user/oauth",
  "/auth/admin/login",
  "/auth/refresh",
  "/auth/logout",
];

let isRefreshing = false;
let failedQueue = [];

function processQueue(error, token = null) {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token);
    }
  });
  failedQueue = [];
}

api.interceptors.request.use((config) => {
  if (inMemoryAccessToken) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error?.response?.status;
    const requestUrl = originalRequest?.url || "";

    const shouldSkip = AUTH_SKIP_REFRESH_PATHS.some((p) =>
      requestUrl.includes(p),
    );

    if (status === 401 && !originalRequest?._retry && !shouldSkip) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          {},
          { withCredentials: true },
        );
        const newToken = refreshRes?.data?.result?.access_token;
        if (!newToken) {
          throw new Error("Refresh response did not contain access_token");
        }
        setAccessToken(newToken);
        processQueue(null, newToken);
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        setAccessToken(null);
        processQueue(refreshError, null);
        if (onSessionExpiredCallback) {
          onSessionExpiredCallback();
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  },
);
