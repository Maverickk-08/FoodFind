/**
 * Accurate client-side reverse geocoding utility for FoodFind.
 * Resolves GPS coordinates to real micro-localities (e.g. Gowlidoddi, Madhapur, Hyderabad)
 * instead of broad administrative mandals like Gandipet.
 */

const MICRO_LOCALITIES = [
  { name: 'Gowlidoddi', city: 'Hyderabad', lat: 17.4292, lng: 78.3378 },
  { name: 'Financial District', city: 'Hyderabad', lat: 17.4195, lng: 78.3435 },
  { name: 'Nanakramguda', city: 'Hyderabad', lat: 17.4168, lng: 78.3490 },
  { name: 'Gachibowli', city: 'Hyderabad', lat: 17.4401, lng: 78.3489 },
  { name: 'Hitec City', city: 'Hyderabad', lat: 17.4435, lng: 78.3772 },
  { name: 'Madhapur', city: 'Hyderabad', lat: 17.4483, lng: 78.3915 },
  { name: 'Kondapur', city: 'Hyderabad', lat: 17.4687, lng: 78.3615 },
  { name: 'KPHB Colony', city: 'Hyderabad', lat: 17.4933, lng: 78.3914 },
  { name: 'Jubilee Hills', city: 'Hyderabad', lat: 17.4319, lng: 78.4073 },
  { name: 'Banjara Hills', city: 'Hyderabad', lat: 17.4156, lng: 78.4357 }
];

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function findNearestLocality(lat, lng, fallbackHubs = [], maxKm = 1.5) {
  const candidates = [...MICRO_LOCALITIES, ...(Array.isArray(fallbackHubs) ? fallbackHubs : [])];
  let closest = null;
  let minKm = Number.MAX_VALUE;

  for (const hub of candidates) {
    const hLat = hub.latitude ?? hub.lat;
    const hLng = hub.longitude ?? hub.lng;
    if (hLat == null || hLng == null) continue;
    const km = haversineKm(lat, lng, hLat, hLng);
    if (km < minKm) {
      minKm = km;
      closest = hub;
    }
  }

  if (closest && minKm <= maxKm) {
    return closest.city ? `${closest.name}, ${closest.city}` : closest.name;
  }
  return null;
}

export async function reverseGeocode(lat, lng, fallbackHubs = []) {
  if (lat == null || lng == null) return "Unknown Location";

  // 1. Tight micro-locality match (<= 1.5 km) so Gowlidoddi doesn't get labeled as Gandipet mandal
  const tightMatch = findNearestLocality(lat, lng, fallbackHubs, 1.5);
  if (tightMatch) return tightMatch;

  // 2. Primary API: OpenStreetMap Nominatim at street/neighborhood zoom (zoom=18)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18`,
      {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const sub = (
        addr.neighbourhood ||
        addr.suburb ||
        addr.residential ||
        addr.quarter ||
        addr.village ||
        ''
      ).trim();
      const city = (addr.city || addr.town || addr.state_district || '').trim();

      if (sub && city && sub.toLowerCase() !== city.toLowerCase()) {
        return `${sub}, ${city}`;
      }
      if (sub) return sub;
      if (city) return city;
    }
  } catch (e) {
    // Fall through to BigDataCloud
  }

  // 3. Secondary API: BigDataCloud (avoid returning broad mandal "Gandipet" if near a known hub)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const locality = (data.locality || data.neighbourhood || '').trim();
      const city = (data.city || data.principalSubdivision || '').trim();

      const nearHub = findNearestLocality(lat, lng, fallbackHubs, 3.5);
      if (nearHub && /gandipet|gundipet|serilingampally/i.test(locality)) {
        return nearHub;
      }

      if (locality && city && locality.toLowerCase() !== city.toLowerCase()) {
        return `${locality}, ${city}`;
      }
      if (locality) return locality;
      if (city) return city;
    }
  } catch (e) {
    // Fall through to fallback hubs
  }

  // 4. Fallback: nearest known food hub within ~20 km
  const fallbackMatch = findNearestLocality(lat, lng, fallbackHubs, 20);
  if (fallbackMatch) return fallbackMatch;

  // 5. Ultimate clean fallback
  return `Live GPS (${lat.toFixed(3)}°, ${lng.toFixed(3)}°)`;
}

export async function forwardGeocode(query) {
  const trimmed = (query || '').trim();
  if (!trimmed) return null;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    const searchQuery = /hyderabad/i.test(trimmed) ? trimmed : `${trimmed}, Hyderabad, India`;

    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(searchQuery)}`,
      {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      }
    );
    clearTimeout(timeoutId);

    if (res.ok) {
      const results = await res.json();
      if (Array.isArray(results) && results.length > 0) {
        const hit = results[0];
        const lat = parseFloat(hit.lat);
        const lng = parseFloat(hit.lon);
        if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
          return {
            latitude: lat,
            longitude: lng,
            name: `${trimmed}, Hyderabad`
          };
        }
      }
    }
  } catch (e) {
    // Network or timeout
  }
  return null;
}
