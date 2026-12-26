// All settings you may change when the backend is ready.
const CONFIG = {
  USE_BACKEND: true,                         // false = sample data, true = call Express
  API_BASE_URL: "http://localhost:5000/api",
  ENDPOINTS: { login: "/auth/login", register: "/auth/register", members: "/members", chat: "/chat" },
  TOKEN_KEY: "healthsaathi_token",
  MAX_FILE_MB: 5,
  FILE_TYPES: ".pdf,.jpg,.jpeg,.png"
};
