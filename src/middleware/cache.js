const crypto = require("crypto");
const { getRedis } = require("../services/redisClient");

function defaultTtlSeconds() {
  return Number(process.env.REDIS_DEFAULT_TTL || 60);
}

function makeKey(req) {
  const userId = req.userId || "public";
  const raw = `${req.method}:${req.originalUrl}:u:${userId}`;
  return `api-cache:${crypto.createHash("sha1").update(raw).digest("hex")}`;
}

function cacheGet(ttlSeconds = defaultTtlSeconds()) {
  return async (req, res, next) => {
    if (req.method !== "GET") return next();
    if (String(req.query.no_cache || "") === "true") return next();

    const redis = getRedis();
    if (!redis) return next();

    const key = makeKey(req);
    try {
      const cached = await redis.get(key);
      if (cached) {
        return res.json(JSON.parse(cached));
      }

      const originalJson = res.json.bind(res);
      res.json = (body) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          redis.set(key, JSON.stringify(body), "EX", ttlSeconds).catch(() => {});
        }
        return originalJson(body);
      };

      return next();
    } catch (_error) {
      return next();
    }
  };
}

module.exports = { cacheGet };
