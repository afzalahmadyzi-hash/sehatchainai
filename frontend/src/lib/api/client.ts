import axios, { AxiosError, AxiosResponse } from "axios";
import { ApiEnvelope, ApiError } from "../../../types/contract";

const baseURL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export const apiClient = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor: Attach JWT token and unique X-Request-Id (no PII in headers or URLs)
apiClient.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = sessionStorage.getItem("sehatchain_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }

  // Generate unique request UUID for structured correlation
  const requestId = "req_" + Math.random().toString(36).substring(2, 12);
  config.headers["X-Request-Id"] = requestId;

  return config;
});

// Response interceptor: Unwrap API envelope { data: T, meta?: ... } and map errors
apiClient.interceptors.response.use(
  (response: AxiosResponse<ApiEnvelope<unknown>>) => {
    // If the response follows standard envelope format, unwrap data
    if (response.data && "data" in response.data) {
      return response.data as unknown as AxiosResponse;
    }
    return response;
  },
  (error: AxiosError<{ error?: ApiError; detail?: string }>) => {
    const status = error.response?.status;

    // Handle 401 Unauthorized by broadcasting logout event
    if (status === 401 && typeof window !== "undefined") {
      sessionStorage.removeItem("sehatchain_session_user");
      sessionStorage.removeItem("sehatchain_token");
      window.dispatchEvent(new CustomEvent("sehatchain:logout"));
    }

    const errorPayload = error.response?.data?.error;
    const detail = error.response?.data?.detail;

    const mappedError: ApiError = {
      code: errorPayload?.code || (status === 403 ? "FORBIDDEN" : status === 404 ? "NOT_FOUND" : "API_ERROR"),
      message: errorPayload?.message || detail || error.message || "An unexpected error occurred",
      status,
    };

    return Promise.reject(mappedError);
  }
);
