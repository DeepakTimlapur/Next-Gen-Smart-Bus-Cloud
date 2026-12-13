import { NextRequest, NextResponse } from "next/server";

type Address = {
  display_name: string;
  area: string;
  city: string;
  state: string;
  country: string;
};

const cache = new Map<string, {
  data: Address;
  expires: number;
}>();

const pending = new Map<string, Promise<Address>>();

const CACHE_TTL = 10 * 60 * 1000;
const MAX_CACHE = 1000;

let lastRequest = 0;
let queue: Promise<unknown> = Promise.resolve();

function lookup(lat: number, lon: number): Promise<Address> {
  const task = queue.then(async () => {
    const delay = Math.max(0, 1100 - (Date.now() - lastRequest));

    if (delay > 0) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    lastRequest = Date.now();

    const url = new URL(
      "https://nominatim.openstreetmap.org/reverse"
    );

    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lon));
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("zoom", "18");

    const response = await fetch(url, {
      headers: {
        "User-Agent": "SmartBusTransit/1.0 (GPS tracking application)"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      throw new Error("Geocoding provider unavailable");
    }

    const data = await response.json();
    const a = data.address ?? {};

    return {
      display_name: data.display_name ?? "",
      area: a.road ?? a.neighbourhood ?? a.suburb ??
        a.residential ?? a.village ?? a.town ?? a.city ?? "",
      city: a.city ?? a.town ?? a.village ?? a.municipality ?? "",
      state: a.state ?? "",
      country: a.country ?? ""
    };
  });

  queue = task.catch(() => undefined);
  return task;
}

export async function GET(request: NextRequest) {
  const rawLat = request.nextUrl.searchParams.get("lat");
  const rawLon = request.nextUrl.searchParams.get("lon");

  const lat = Number(rawLat);
  const lon = Number(rawLon);

  if (
    !rawLat?.trim() ||
    !rawLon?.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  ) {
    return NextResponse.json(
      { error: "Valid GPS coordinates are required." },
      { status: 400 }
    );
  }

  const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  const cached = cache.get(key);

  if (cached && cached.expires > Date.now()) {
    return NextResponse.json({
      ...cached.data,
      latitude: lat,
      longitude: lon,
      cached: true
    });
  }

  try {
    let task = pending.get(key);

    if (!task) {
      if (pending.size >= 3) {
        return NextResponse.json(
          { error: "Geocoding temporarily busy." },
          { status: 429 }
        );
      }

      task = lookup(lat, lon);
      pending.set(key, task);
    }

    const data = await task;

    if (cache.size >= MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }

    cache.set(key, {
      data,
      expires: Date.now() + CACHE_TTL
    });

    return NextResponse.json({
      ...data,
      latitude: lat,
      longitude: lon,
      cached: false
    });

  } catch {
    return NextResponse.json(
      { error: "Unable to resolve GPS location." },
      { status: 502 }
    );
  } finally {
    pending.delete(key);
  }
}