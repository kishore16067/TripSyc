const EARTH_RADIUS_KM = 6371;

// Approximate city, state, and country coordinates [latitude, longitude] for route distance estimation.
const LOCATION_COORDS = {
  // Major Indian cities & hubs
  chennai: [13.0827, 80.2707],
  madurai: [9.9252, 78.1198],
  bengaluru: [12.9716, 77.5946],
  bangalore: [12.9716, 77.5946],
  mumbai: [19.076, 72.8777],
  delhi: [28.6139, 77.209],
  "new delhi": [28.6139, 77.209],
  kolkata: [22.5726, 88.3639],
  hyderabad: [17.385, 78.4867],
  pune: [18.5204, 73.8567],
  ahmedabad: [23.0225, 72.5714],
  jaipur: [26.9124, 75.7873],
  udaipur: [24.5854, 73.7125],
  jodhpur: [26.2389, 73.0243],
  jaisalmer: [26.9157, 70.9083],
  goa: [15.2993, 74.124],
  panaji: [15.4909, 73.8278],
  kochi: [9.9312, 76.2673],
  cochin: [9.9312, 76.2673],
  munnar: [10.0889, 77.0595],
  alleppey: [9.4981, 76.3388],
  alappuzha: [9.4981, 76.3388],
  thiruvananthapuram: [8.5241, 76.9366],
  trivandrum: [8.5241, 76.9366],
  wayanad: [11.6854, 76.132],
  varkala: [8.7379, 76.7163],
  coorg: [12.3375, 75.8069],
  madikeri: [12.4244, 75.7382],
  mysore: [12.2958, 76.6394],
  mysuru: [12.2958, 76.6394],
  hampi: [15.335, 76.46],
  gokarna: [14.5479, 74.3188],
  ooty: [11.4102, 76.695],
  kodaikanal: [10.2381, 77.4892],
  rameswaram: [9.2876, 79.3129],
  kanyakumari: [8.0883, 77.5385],
  coimbatore: [11.0168, 76.9558],
  pondicherry: [11.9416, 79.8083],
  puducherry: [11.9416, 79.8083],
  mahabalipuram: [12.6208, 80.1945],
  thanjavur: [10.787, 79.1378],
  shimla: [31.1048, 77.1734],
  manali: [32.2432, 77.1892],
  dharamshala: [32.219, 76.3234],
  kasol: [32.01, 77.315],
  spiti: [32.2461, 78.0349],
  "spiti valley": [32.2461, 78.0349],
  rishikesh: [30.0869, 78.2676],
  haridwar: [29.9457, 78.1642],
  nainital: [29.3919, 79.4542],
  mussoorie: [30.4598, 78.0644],
  dehradun: [30.3165, 78.0322],
  agra: [27.1767, 78.0081],
  varanasi: [25.3176, 82.9739],
  lucknow: [26.8467, 80.9462],
  ayodhya: [26.7922, 82.1998],
  amritsar: [31.634, 74.8723],
  chandigarh: [30.7333, 76.7794],
  srinagar: [34.0837, 74.7973],
  leh: [34.1526, 77.5771],
  ladakh: [34.1526, 77.5771],
  gangtok: [27.3314, 88.6138],
  darjeeling: [27.041, 88.2663],
  shillong: [25.5788, 91.8933],
  guwahati: [26.1445, 91.7362],
  bhubaneswar: [20.2961, 85.8245],
  puri: [19.8135, 85.8312],
  visakhapatnam: [17.6868, 83.2185],
  tirupati: [13.6288, 79.4192],
  indore: [22.7196, 75.8577],
  bhopal: [23.2599, 77.4126],
  khajuraho: [24.8318, 79.9199],
  nagpur: [21.1458, 79.0882],
  lonavala: [18.7557, 73.4091],
  mahabaleshwar: [17.9307, 73.6477],
  surat: [21.1702, 72.8311],
  vadodara: [22.3072, 73.1812],
  patna: [25.5941, 85.1376],
  ranchi: [23.3441, 85.3096],
  raipur: [21.2514, 81.6296],
  "port blair": [11.6234, 92.7265],
  andaman: [11.7401, 92.6586],
  lakshadweep: [10.5667, 72.6417],

  // Indian states & UTs (centroids / capitals)
  "andhra pradesh": [15.9129, 79.74],
  "arunachal pradesh": [28.218, 94.7278],
  assam: [26.2006, 92.9376],
  bihar: [25.0961, 85.3131],
  chhattisgarh: [21.2787, 81.8661],
  gujarat: [22.2587, 71.1924],
  haryana: [29.0588, 76.0856],
  "himachal pradesh": [31.1048, 77.1734],
  jharkhand: [23.6102, 85.2799],
  karnataka: [15.3173, 75.7139],
  kerala: [10.8505, 76.2711],
  "madhya pradesh": [22.9734, 78.6569],
  maharashtra: [19.7515, 75.7139],
  manipur: [24.6637, 93.9063],
  meghalaya: [25.467, 91.3662],
  mizoram: [23.1645, 92.9376],
  nagaland: [26.1584, 94.5624],
  odisha: [20.9517, 85.0985],
  punjab: [31.1471, 75.3412],
  rajasthan: [27.0238, 74.2179],
  sikkim: [27.533, 88.5122],
  "tamil nadu": [11.1271, 78.6569],
  telangana: [18.1124, 79.0193],
  tripura: [23.9408, 91.9882],
  "uttar pradesh": [26.8467, 80.9462],
  uttarakhand: [30.0668, 79.0193],
  "west bengal": [22.9868, 87.855],
  "jammu and kashmir": [33.7782, 76.5762],
  india: [20.5937, 78.9629],

  // International cities & countries
  tokyo: [35.6762, 139.6503],
  kyoto: [35.0116, 135.7681],
  japan: [36.2048, 138.2529],
  bangkok: [13.7563, 100.5018],
  phuket: [7.8804, 98.3923],
  thailand: [15.87, 100.9925],
  singapore: [1.3521, 103.8198],
  "kuala lumpur": [3.139, 101.6869],
  malaysia: [4.2105, 101.9758],
  bali: [-8.3405, 115.092],
  indonesia: [-0.7893, 113.9213],
  hanoi: [21.0285, 105.8542],
  vietnam: [14.0583, 108.2772],
  colombo: [6.9271, 79.8612],
  "sri lanka": [7.8731, 80.7718],
  kathmandu: [27.7172, 85.324],
  nepal: [28.3949, 84.124],
  bhutan: [27.5142, 90.4336],
  maldives: [3.2028, 73.2207],
  dubai: [25.2048, 55.2708],
  "abu dhabi": [24.4539, 54.3773],
  "united arab emirates": [23.4241, 53.8478],
  istanbul: [41.0082, 28.9784],
  turkey: [38.9637, 35.2433],
  seoul: [37.5665, 126.978],
  "south korea": [35.9078, 127.7669],
  beijing: [39.9042, 116.4074],
  china: [35.8617, 104.1954],
  manila: [14.5995, 120.9842],
  philippines: [12.8797, 121.774],
  paris: [48.8566, 2.3522],
  france: [46.2276, 2.2137],
  rome: [41.9028, 12.4964],
  venice: [45.4408, 12.3155],
  italy: [41.8719, 12.5674],
  barcelona: [41.3874, 2.1686],
  madrid: [40.4168, -3.7038],
  spain: [40.4637, -3.7492],
  zurich: [47.3769, 8.5417],
  switzerland: [46.8182, 8.2275],
  berlin: [52.52, 13.405],
  germany: [51.1657, 10.4515],
  london: [51.5072, -0.1276],
  "united kingdom": [55.3781, -3.436],
  athens: [37.9838, 23.7275],
  greece: [39.0742, 21.8243],
  amsterdam: [52.3676, 4.9041],
  netherlands: [52.1326, 5.2913],
  vienna: [48.2082, 16.3738],
  austria: [47.5162, 14.5501],
  lisbon: [38.7223, -9.1393],
  portugal: [39.3999, -8.2245],
  prague: [50.0755, 14.4378],
  reykjavik: [64.1466, -21.9426],
  iceland: [64.9631, -19.0208],
  oslo: [59.9139, 10.7522],
  norway: [60.472, 8.4689],
  "new york": [40.7128, -74.006],
  "los angeles": [34.0522, -118.2437],
  "san francisco": [37.7749, -122.4194],
  "united states": [37.0902, -95.7129],
  toronto: [43.6532, -79.3832],
  vancouver: [49.2827, -123.1207],
  canada: [56.1304, -106.3468],
  "mexico city": [19.4326, -99.1332],
  mexico: [23.6345, -102.5528],
  "rio de janeiro": [-22.9068, -43.1729],
  brazil: [-14.235, -51.9253],
  "buenos aires": [-34.6037, -58.3816],
  argentina: [-38.4161, -63.6167],
  lima: [-12.0464, -77.0428],
  peru: [-9.19, -75.0152],
  cairo: [30.0444, 31.2357],
  egypt: [26.8206, 30.8025],
  marrakech: [31.6295, -7.9811],
  morocco: [31.7917, -7.0926],
  "cape town": [-33.9249, 18.4241],
  "south africa": [-30.5595, 22.9375],
  nairobi: [-1.2921, 36.8219],
  kenya: [-0.0236, 37.9062],
  sydney: [-33.8688, 151.2093],
  melbourne: [-37.8136, 144.9631],
  australia: [-25.2744, 133.7751],
  auckland: [-36.8509, 174.7645],
  "new zealand": [-40.9006, 174.886],
};

function normalizePlace(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/,\s*(india|airport|junction|station)$/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function lookupCoords(place) {
  const normalized = normalizePlace(place);
  if (!normalized) return null;
  if (LOCATION_COORDS[normalized]) return LOCATION_COORDS[normalized];
  for (const [key, coords] of Object.entries(LOCATION_COORDS)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return coords;
    }
  }
  return null;
}

function haversineKm([lat1, lon1], [lat2, lon2]) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

function estimateRouteDistanceKm(origin, destination, options = {}) {
  const { transportMode = "mixed", scope = "", roundTrip = false, fallbackCoords = null } = options;
  const normOrigin = normalizePlace(origin);
  const normDest = normalizePlace(destination);

  if (normOrigin && normDest && normOrigin === normDest) {
    const oneWay = 25;
    return {
      oneWayKm: oneWay,
      distanceKm: roundTrip ? oneWay * 2 : oneWay,
      source: "same-city",
    };
  }

  const originCoords = lookupCoords(origin) || (fallbackCoords && fallbackCoords.origin) || null;
  const destCoords = lookupCoords(destination) || (fallbackCoords && fallbackCoords.destination) || null;

  if (originCoords && destCoords) {
    const straightKm = haversineKm(originCoords, destCoords);
    const routeFactor = transportMode === "flight" ? 1.05 : 1.18;
    const oneWay = Math.max(15, Math.round(straightKm * routeFactor));
    return {
      oneWayKm: oneWay,
      distanceKm: roundTrip ? oneWay * 2 : oneWay,
      source: "haversine",
    };
  }

  const isInternational = String(scope).toLowerCase() === "international";
  const oneWay = isInternational ? 4200 : 450;
  return {
    oneWayKm: oneWay,
    distanceKm: roundTrip ? oneWay * 2 : oneWay,
    source: "regional-fallback",
  };
}

module.exports = {
  LOCATION_COORDS,
  normalizePlace,
  lookupCoords,
  haversineKm,
  estimateRouteDistanceKm,
};
