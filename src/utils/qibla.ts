// Coordinates of the Kaaba in Mecca.
const KAABA = { latitude: 21.422487, longitude: 39.826206 };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

// Compass bearing from the user position to the Kaaba, in degrees from true
// north (0 = north, 90 = east, 180 = south, 270 = west).
export function qiblaBearing(latitude: number, longitude: number): number {
  const lat = toRadians(latitude);
  const kaabaLat = toRadians(KAABA.latitude);
  const deltaLongitude = toRadians(KAABA.longitude - longitude);

  const y = Math.sin(deltaLongitude) * Math.cos(kaabaLat);
  const x =
    Math.cos(lat) * Math.sin(kaabaLat) -
    Math.sin(lat) * Math.cos(kaabaLat) * Math.cos(deltaLongitude);

  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}
