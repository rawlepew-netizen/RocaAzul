export interface ParsedCoords {
  lat: number;
  lng: number;
}

function isValidCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001)
  );
}

export function extractCoordsFromText(rawInput: string): ParsedCoords | null {
  if (!rawInput || typeof rawInput !== 'string') return null;

  let text = rawInput.trim();
  try {
    text = decodeURIComponent(text);
  } catch {
    // Keep original if malformed URI sequence
  }

  // 1. Google Maps !3dLAT!4dLNG (most accurate pin coordinate in full URLs)
  const bangMatch = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (isValidCoords(lat, lng)) return {lat, lng};
  }

  // 2. Query parameters used by WhatsApp & Google Maps: q=, query=, ll=, center=, sll=
  const paramMatch = text.match(
    /[?&](?:q|query|ll|center|sll|destination)=(?:loc:)?(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/i,
  );
  if (paramMatch) {
    const lat = Number(paramMatch[1]);
    const lng = Number(paramMatch[2]);
    if (isValidCoords(lat, lng)) return {lat, lng};
  }

  // 3. @LAT,LNG format in Google Maps URLs
  const atMatch = text.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidCoords(lat, lng)) return {lat, lng};
  }

  // 4. geo:LAT,LNG or plain coordinates anywhere in pasted WhatsApp text
  const plainMatch = text.match(/(?:geo:)?(-?\d{1,2}\.\d{3,})\s*[,\s]\s*(-?\d{1,3}\.\d{3,})/);
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (isValidCoords(lat, lng)) return {lat, lng};
  }

  return null;
}

export function extractFirstHttpsUrl(rawInput: string): string | null {
  const match = rawInput.match(/https:\/\/[^\s<>"']+/i);
  return match ? match[0] : null;
}
