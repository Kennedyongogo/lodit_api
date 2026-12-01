/**
 * Geospatial helpers: haversine always available; PostGIS when extension exists;
 * OSRM for real road distance when reachable.
 */

const EARTH_KM = 6371;
const OSRM_BASE = process.env.OSRM_BASE_URL || "https://router.project-osrm.org";

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const a1 = (toNum(lat1) * Math.PI) / 180;
  const a2 = (toNum(lat2) * Math.PI) / 180;
  const dLat = ((toNum(lat2) - toNum(lat1)) * Math.PI) / 180;
  const dLon = ((toNum(lon2) - toNum(lon1)) * Math.PI) / 180;
  if ([a1, a2, dLat, dLon].some((x) => x == null || Number.isNaN(x))) return null;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a1) * Math.cos(a2) * Math.sin(dLon / 2) ** 2;
  return EARTH_KM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function postgisDistanceKm(sequelize, lat1, lon1, lat2, lon2) {
  try {
    const [rows] = await sequelize.query(
      `SELECT ST_DistanceSphere(
         ST_MakePoint(:lon1, :lat1),
         ST_MakePoint(:lon2, :lat2)
       ) / 1000.0 AS km`,
      {
        replacements: {
          lat1: toNum(lat1),
          lon1: toNum(lon1),
          lat2: toNum(lat2),
          lon2: toNum(lon2),
        },
      }
    );
    const km = toNum(rows?.[0]?.km);
    return km != null ? { km, provider: "postgis" } : null;
  } catch {
    return null;
  }
}

async function osrmRoute(lat1, lon1, lat2, lon2) {
  const url =
    `${OSRM_BASE}/route/v1/driving/` +
    `${toNum(lon1)},${toNum(lat1)};${toNum(lon2)},${toNum(lat2)}` +
    `?overview=full&geometries=geojson`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(process.env.OSRM_TIMEOUT_MS || 8000));
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route) return null;
    return {
      km: Number((route.distance / 1000).toFixed(3)),
      duration_minutes: Number((route.duration / 60).toFixed(2)),
      geometry: route.geometry || null,
      provider: "osrm",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve road/network distance for a trip.
 * Preference: OSRM → PostGIS sphere → haversine.
 */
async function resolveTripDistance({ sequelize, pickup, delivery }) {
  const lat1 = toNum(pickup?.latitude ?? pickup?.lat);
  const lon1 = toNum(pickup?.longitude ?? pickup?.lng ?? pickup?.lon);
  const lat2 = toNum(delivery?.latitude ?? delivery?.lat);
  const lon2 = toNum(delivery?.longitude ?? delivery?.lng ?? delivery?.lon);

  if ([lat1, lon1, lat2, lon2].some((v) => v == null)) {
    const err = new Error("Pickup and delivery coordinates are required");
    err.status = 400;
    throw err;
  }

  const osrm = await osrmRoute(lat1, lon1, lat2, lon2);
  if (osrm) {
    return {
      distance_km: osrm.km,
      duration_minutes: osrm.duration_minutes,
      provider: osrm.provider,
      route_geometry_json: osrm.geometry,
      straight_line_km: Number(haversineKm(lat1, lon1, lat2, lon2)?.toFixed(3)),
    };
  }

  if (sequelize) {
    const pg = await postgisDistanceKm(sequelize, lat1, lon1, lat2, lon2);
    if (pg) {
      return {
        distance_km: Number(pg.km.toFixed(3)),
        duration_minutes: Number(((pg.km / 40) * 60).toFixed(2)),
        provider: pg.provider,
        route_geometry_json: null,
        straight_line_km: Number(haversineKm(lat1, lon1, lat2, lon2)?.toFixed(3)),
      };
    }
  }

  const straight = haversineKm(lat1, lon1, lat2, lon2);
  const roadFactor = Number(process.env.HAVERSINE_ROAD_FACTOR || 1.35);
  const km = Number((straight * roadFactor).toFixed(3));
  return {
    distance_km: km,
    duration_minutes: Number(((km / 40) * 60).toFixed(2)),
    provider: "haversine",
    route_geometry_json: null,
    straight_line_km: Number(straight.toFixed(3)),
  };
}

module.exports = {
  haversineKm,
  resolveTripDistance,
  toNum,
};
