/**
 * sample.js — built-in demo codebase.
 * Fictional sample data so CodeAtlas demos instantly with no files.
 * It deliberately contains one dependency cycle (auth <-> session)
 * so cycle detection has something real to report.
 */
export const SAMPLE_FILES = [
  {
    path: "src/main.js",
    content: `import { createRouter } from "./router.js";
import { config } from "./config.js";
import { logger } from "./logger.js";

export function bootstrap() {
  logger.info("starting", config.appName);
  const router = createRouter();
  router.start();
  return router;
}

bootstrap();
`,
  },
  {
    path: "src/router.js",
    content: `import { requireAuth } from "./auth/auth.js";
import { renderHome } from "./pages/home.js";
import { api } from "./api/client.js";

export class Router {
  constructor() {
    this.routes = new Map();
  }

  register(path, handler) {
    this.routes.set(path, handler);
  }

  async navigate(path) {
    const handler = this.routes.get(path);
    if (!handler) return renderHome();
    return handler();
  }

  start() {
    this.register("/", () => renderHome());
    this.register("/dashboard", () => requireAuth(() => api.get("/me")));
  }
}

export function createRouter() {
  return new Router();
}
`,
  },
  {
    path: "src/auth/auth.js",
    content: `import { session } from "./session.js";
import { api } from "../api/client.js";
import { isValidEmail } from "../utils/validation.js";

export class AuthService {
  async login(email, password) {
    if (!isValidEmail(email)) throw new Error("Invalid email");
    const token = await api.post("/login", { email, password });
    session.save(token);
    return token;
  }

  logout() {
    session.clear();
  }

  currentUser() {
    return session.read()?.user ?? null;
  }
}

export const auth = new AuthService();

export function requireAuth(handler) {
  if (!auth.currentUser()) throw new Error("Not signed in");
  return handler();
}
`,
  },
  {
    path: "src/auth/session.js",
    content: `import { auth } from "./auth.js";
import { cache } from "../storage/cache.js";

// NOTE: importing auth here while auth imports session is the sample's
// deliberate cycle — CodeAtlas should flag auth.js <-> session.js.
export class SessionStore {
  save(token) {
    cache.set("session", token);
  }

  read() {
    return cache.get("session");
  }

  clear() {
    cache.delete("session");
  }

  refresh() {
    return auth.currentUser();
  }
}

export const session = new SessionStore();
`,
  },
  {
    path: "src/api/client.js",
    content: `import { config } from "../config.js";
import { logger } from "../logger.js";
import { cache } from "../storage/cache.js";

export class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.retries = 2;
  }

  async request(method, path, body) {
    const url = this.baseUrl + path;
    logger.debug(method, url);
    const cached = method === "GET" ? cache.get(url) : null;
    if (cached) return cached;
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error("Request failed: " + response.status);
    const data = await response.json();
    if (method === "GET") cache.set(url, data);
    return data;
  }

  get(path) {
    return this.request("GET", path);
  }

  post(path, body) {
    return this.request("POST", path, body);
  }

  put(path, body) {
    return this.request("PUT", path, body);
  }

  delete(path) {
    return this.request("DELETE", path);
  }
}

export const api = new ApiClient(config.apiUrl);
`,
  },
  {
    path: "src/storage/cache.js",
    content: `import { logger } from "../logger.js";

export class MemoryCache {
  constructor() {
    this.entries = new Map();
  }

  get(key) {
    return this.entries.get(key) ?? null;
  }

  set(key, value) {
    logger.debug("cache set", key);
    this.entries.set(key, value);
  }

  delete(key) {
    this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
  }
}

export const cache = new MemoryCache();
`,
  },
  {
    path: "src/pages/home.js",
    content: `import { api } from "../api/client.js";
import { formatDate } from "../utils/validation.js";

export async function renderHome() {
  const posts = await api.get("/posts");
  return posts.map((post) => renderPost(post)).join("");
}

export function renderPost(post) {
  return "<article><h2>" + post.title + "</h2><time>" +
    formatDate(post.createdAt) + "</time><p>" + post.summary + "</p></article>";
}

export function renderEmptyState() {
  return "<p>Nothing here yet.</p>";
}
`,
  },
  {
    path: "src/utils/validation.js",
    content: `export function isValidEmail(value) {
  return typeof value === "string" && value.includes("@") && value.includes(".");
}

export function isStrongPassword(value) {
  return value.length >= 10 && /[0-9]/.test(value);
}

export const formatDate = (value) => new Date(value).toLocaleDateString();

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
`,
  },
  {
    path: "src/config.js",
    content: `export const config = {
  appName: "SampleApp",
  apiUrl: "https://example.invalid/api",
  pageSize: 20,
};

export function isProduction() {
  return config.apiUrl.startsWith("https://");
}
`,
  },
  {
    path: "src/logger.js",
    content: `import { config } from "./config.js";

export class Logger {
  info(...args) {
    console.info("[" + config.appName + "]", ...args);
  }

  debug(...args) {
    console.debug("[" + config.appName + "]", ...args);
  }

  error(...args) {
    console.error("[" + config.appName + "]", ...args);
  }
}

export const logger = new Logger();
`,
  },
  {
    path: "Assets/Scripts/Core/ScoreService.cs",
    content: `using System;
using System.Collections.Generic;

namespace Game.Core
{
    public class ScoreService
    {
        private readonly Dictionary<string, int> scores = new Dictionary<string, int>();

        public void AddScore(string playerId, int points)
        {
            scores.TryGetValue(playerId, out int current);
            scores[playerId] = current + points;
        }

        public int GetScore(string playerId)
        {
            return scores.TryGetValue(playerId, out int value) ? value : 0;
        }

        public void Reset()
        {
            scores.Clear();
        }
    }
}
`,
  },
  {
    path: "Assets/Scripts/Player/PlayerController.cs",
    content: `using System;
using Game.Core;
using UnityEngine;

namespace Game.Player
{
    public class PlayerController : MonoBehaviour
    {
        private ScoreService scoreService;
        private float speed = 5f;

        private void Awake()
        {
            scoreService = new ScoreService();
        }

        private void Update()
        {
            Move();
        }

        public void Move()
        {
            float horizontal = Input.GetAxis("Horizontal");
            transform.Translate(horizontal * speed * Time.deltaTime, 0f, 0f);
        }

        public void CollectCoin()
        {
            scoreService.AddScore("player", 10);
        }
    }
}
`,
  },
];
