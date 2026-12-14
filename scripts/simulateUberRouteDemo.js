/**
 * Full Uber-style demo for customer map monitoring:
 * book → accept → pay → drive to pickup → pickup → drive to drop-off.
 *
 * Open customer Map (customerone) before / while this runs.
 * Usage: node scripts/simulateUberRouteDemo.js
 */
const base = process.env.API_BASE || "http://localhost:4000/api";

const CUSTOMER = { email: "customerone@gmail.com", password: "123456" };
const DRIVER = { email: "driverone@gmail.com", password: "123456" };

const PICKUP = {
  address: "Westlands, Nairobi (demo pickup)",
  lat: -1.2673,
  lng: 36.8113,
};
const DROPOFF = {
  address: "JKIA / Embakasi area (demo drop-off)",
  lat: -1.3192,
  lng: 36.9274,
};

// Start away from pickup so customer sees the approach.
const DRIVER_START = { lat: -1.24, lng: 36.78, label: "Driver start (away from pickup)" };

const DRIVERONE_TRANSPORTER_ID = "137689dd-b550-4efe-aa7c-b3d03f1dada0";
const DRIVERONE_VEHICLE_ID = "1e03cf62-cb45-4dd8-9a5d-a8cf89381df7";
/** Slow enough for the UI to animate along every road bend. */
const STEP_MS = 4200;

function haversineM(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Sample on-road GPS points every ~spacingM along a [[lat,lng], ...] polyline. */
function sampleAlongPolyline(points, spacingM = 450, labelPrefix = "On route") {
  const line = (points || [])
    .map((p) =>
      Array.isArray(p)
        ? { lat: Number(p[0]), lng: Number(p[1]) }
        : { lat: Number(p.lat), lng: Number(p.lng) }
    )
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (line.length < 2) return [];

  const out = [];
  let carry = 0;
  out.push({ ...line[0], label: `${labelPrefix} · start` });
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    let seg = haversineM(a, b);
    if (seg < 1) continue;
    let used = 0;
    while (carry + (seg - used) >= spacingM) {
      const need = spacingM - carry;
      const t = need / seg;
      const lat = a.lat + (b.lat - a.lat) * ((used + need) / seg);
      const lng = a.lng + (b.lng - a.lng) * ((used + need) / seg);
      out.push({ lat, lng, label: `${labelPrefix} · ${out.length}` });
      used += need;
      carry = 0;
      seg = haversineM({ lat, lng }, b);
    }
    carry += seg;
  }
  const last = line[line.length - 1];
  const prev = out[out.length - 1];
  if (!prev || haversineM(prev, last) > 40) {
    out.push({ ...last, label: `${labelPrefix} · arrive` });
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function authHeaders(token, json = true) {
  const h = { Authorization: `Bearer ${token}` };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

async function login({ email, password }) {
  const res = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  if (!res.ok || !body.success || !body.token) {
    throw new Error(`Login failed for ${email}: ${body.message || res.status}`);
  }
  return body;
}

async function api(token, method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: authHeaders(token),
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const err = new Error(data.message || `${method} ${path} failed (${res.status})`);
    err.code = data.code;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function setLocation(token, lat, lng) {
  return api(token, "PATCH", "/map/me/location", {
    latitude: lat,
    longitude: lng,
    accuracy_m: 12,
    speed_mps: 8,
  });
}

async function waitForActive(dTok, bookingId) {
  for (let attempt = 1; attempt <= 10; attempt++) {
    await sleep(attempt === 1 ? 1000 : 1200);
    const jobs = await api(dTok, "GET", "/jobs/driver");
    const active =
      (jobs.data?.active || []).find((j) => j.booking_id === bookingId) || null;
    if (active?.delivery_id) return active;
  }
  throw new Error("No active delivery after accept/pay");
}

async function drivePath({ dTok, offerId, points, title }) {
  console.log(`\n>>> ${title}`);
  for (const point of points) {
    await setLocation(dTok, point.lat, point.lng);
    let routeInfo = "";
    if (offerId) {
      try {
        const route = await api(
          dTok,
          "GET",
          `/jobs/offers/${offerId}/route?lat=${point.lat}&lng=${point.lng}`
        );
        const r = route.data || {};
        const km = r.remaining_km ?? r.to_pickup_km ?? r.to_dropoff_km ?? r.pickup_to_dropoff_km;
        const min =
          r.remaining_minutes ?? r.to_pickup_minutes ?? r.to_dropoff_minutes ?? r.pickup_to_dropoff_minutes;
        routeInfo = ` | phase=${r.phase} remaining≈${km} km ~${min} min`;
      } catch {
        routeInfo = "";
      }
    }
    console.log(`  → ${point.label}${routeInfo}`);
    await sleep(STEP_MS);
  }
}

function log(step, msg) {
  console.log(`\n=== [${step}] ${msg}`);
}

async function main() {
  console.log("======================================================");
  console.log(" LODIT live tracking demo (customer monitors driver)");
  console.log("======================================================");
  console.log("1) Open http://localhost:3004 as customerone@gmail.com");
  console.log("2) Go to Map (and tap Follow driver when the trip appears)");
  console.log("3) Optional: driverone Map in another window");
  console.log("Starting in 8 seconds...\n");
  await sleep(8000);

  log(1, "Logging in customerone + driverone");
  const customer = await login(CUSTOMER);
  const driver = await login(DRIVER);
  const cTok = customer.token;
  const dTok = driver.token;

  log(2, `Place driver at start away from pickup (${DRIVER_START.label})`);
  await setLocation(dTok, DRIVER_START.lat, DRIVER_START.lng);
  await sleep(1000);

  log(3, "Customer books Westlands → JKIA with driverone vehicle");
  const req = await api(cTok, "POST", "/transport-requests", {
    pickup_address_text: PICKUP.address,
    pickup_latitude: PICKUP.lat,
    pickup_longitude: PICKUP.lng,
    delivery_address_text: DROPOFF.address,
    delivery_latitude: DROPOFF.lat,
    delivery_longitude: DROPOFF.lng,
    requested_service: "household",
    status: "open",
    notes: "Uber full-path demo",
  });
  const requestId = req.data.id;

  await api(cTok, "POST", `/transport-requests/${requestId}/cargo-items`, {
    item_name: "Demo boxes",
    description: "Full path simulation",
    quantity: 2,
    declared_weight_kg: 80,
    auto_estimate: true,
  });

  const match = await api(cTok, "POST", `/transport-requests/${requestId}/match`, {
    persist_quotes: true,
  });
  const matches = match.data?.matches || [];
  if (!matches.length) throw new Error("No vehicle matches");

  const chosen =
    matches.find((m) => m.vehicle_id === DRIVERONE_VEHICLE_ID) ||
    matches.find((m) => m.transporter_id === DRIVERONE_TRANSPORTER_ID) ||
    matches.find((m) => String(m.registration_number || "").toUpperCase().includes("KDG 482T"));
  if (!chosen) throw new Error("No match for driverone (KDG 482T)");

  await api(cTok, "PATCH", `/quotes/${chosen.quote_id}/accept`);
  const booking = await api(cTok, "POST", "/bookings", {
    quote_id: chosen.quote_id,
    transporter_id: chosen.transporter_id,
    vehicle_id: chosen.vehicle_id,
    total_amount: chosen.total_amount_with_fees || chosen.total_amount,
    insurance_selected: false,
  });
  const bookingId = booking.data.id;
  console.log("Booking:", booking.data.booking_number);

  log(4, "Driver accepts offer");
  let offer = null;
  for (let attempt = 1; attempt <= 8; attempt++) {
    await sleep(attempt === 1 ? 5500 : 1500);
    const jobs = await api(dTok, "GET", "/jobs/driver");
    offer = (jobs.data?.offers || []).find((o) => o.booking_id === bookingId) || null;
    console.log(`  poll ${attempt}: offers=${(jobs.data?.offers || []).length}`);
    if (offer) break;
  }
  if (!offer) throw new Error("No pending offer for driverone");
  await api(dTok, "POST", `/jobs/offers/${offer.id}/accept`);
  console.log("Offer accepted:", offer.id);

  log(5, "Customer simulates payment");
  const pay = await api(cTok, "POST", `/bookings/${bookingId}/pay`, {
    phone: "254712345678",
  });
  const paymentId = pay.data?.payment_id;
  if (!paymentId) throw new Error("No payment id returned");
  await api(cTok, "POST", `/payments/${paymentId}/simulate-confirm`);
  console.log("Paid. Customer map should show driver heading to pickup.");
  await sleep(2500);

  const active = await waitForActive(dTok, bookingId);

  log(6, "Drive to pickup — on-road samples from OSRM (watch both maps)");
  const toPickupRoute = await api(
    dTok,
    "GET",
    `/jobs/offers/${active.id}/route?lat=${DRIVER_START.lat}&lng=${DRIVER_START.lng}`
  );
  const pathToPickup = sampleAlongPolyline(
    toPickupRoute.data?.to_pickup || toPickupRoute.data?.nav_line,
    400,
    "To pickup"
  );
  if (!pathToPickup.length) throw new Error("No to_pickup geometry to sample");
  await drivePath({
    dTok,
    offerId: active.id,
    points: pathToPickup,
    title: "BOTH MAPS: vehicle should follow the blue/yellow ROAD to pickup",
  });

  log(7, "Driver taps pickup");
  const form = new FormData();
  const pickupRes = await fetch(`${base}/deliveries/${active.delivery_id}/pickup`, {
    method: "POST",
    headers: authHeaders(dTok, false),
    body: form,
  });
  const pickupBody = await pickupRes.json().catch(() => ({}));
  if (!pickupRes.ok || pickupBody.success === false) {
    throw new Error(pickupBody.message || "Pickup failed");
  }
  console.log("Picked up → snap corridor becomes pickup→drop-off");
  await sleep(3000);

  log(8, "Drive to drop-off — denser on-road GPS (watch both maps)");
  const toDropRoute = await api(
    dTok,
    "GET",
    `/jobs/offers/${active.id}/route?lat=${PICKUP.lat}&lng=${PICKUP.lng}`
  );
  const corridor =
    toDropRoute.data?.nav_line ||
    toDropRoute.data?.pickup_to_dropoff ||
    toDropRoute.data?.to_dropoff;
  const pathToDropoff = sampleAlongPolyline(corridor, 500, "To drop-off");
  if (!pathToDropoff.length) throw new Error("No drop-off corridor geometry to sample");
  await drivePath({
    dTok,
    offerId: active.id,
    points: pathToDropoff,
    title: "BOTH MAPS: vehicle should stay ON the orange road to drop-off",
  });

  log(9, "Completing delivery so customer map does not keep a leftover card");
  try {
    // Load OTP from customer tracking (receiver_code), then deliver.
    let otp = null;
    for (let i = 0; i < 5 && !otp; i++) {
      await sleep(800);
      const track = await api(cTok, "GET", "/jobs/customer/active");
      const row = (track.data || []).find((t) => t.delivery_id === active.delivery_id);
      otp = row?.receiver_code || null;
    }
    if (!otp) throw new Error("No receiver OTP on tracking payload");
    const form = new FormData();
    form.append("otp", String(otp));
    form.append("recipient_name", "Demo Receiver");
    const deliverRes = await fetch(`${base}/deliveries/${active.delivery_id}/deliver`, {
      method: "POST",
      headers: authHeaders(dTok, false),
      body: form,
    });
    const deliverBody = await deliverRes.json().catch(() => ({}));
    if (!deliverRes.ok || deliverBody.success === false) {
      throw new Error(deliverBody.message || "Deliver failed");
    }
    console.log("Delivered — tracking card should clear on refresh.");
  } catch (err) {
    console.warn("Could not auto-deliver:", err.message);
    console.warn("Complete in the UI with the customer OTP if the card remains.");
  }

  console.log("\n======================================================");
  console.log(" Demo finished.");
  console.log(` Booking ${booking.data.booking_number}`);
  console.log(` Delivery ${active.delivery_id}`);
  console.log("======================================================");
}

main().catch((err) => {
  console.error("\nDemo failed:", err.message);
  if (err.data) console.error(JSON.stringify(err.data).slice(0, 500));
  process.exit(1);
});
