import type {
  AboundVillaSpec,
  DateFlexPoint,
  FloorplanSvgSchema,
  InventoryRing,
  MiniMapAnchorData,
  MosaicItem,
  PanoramaHotspot,
  TraitPhysicsSpec,
  Vertical,
} from '../types';
import { wrapBackstageOnly } from '../types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PHOTO_POOLS: Record<Vertical, string[]> = {
  resort: [
    'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1573843981267-be1999ff37cd?auto=format&fit=crop&w=900&q=80',
  ],
  hotel: [
    'https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=900&q=80',
  ],
  cruise: [
    'https://images.unsplash.com/photo-1548574505-5e239809ee19?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1599640842225-85d111c60e6b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1567899378494-47b22a2ae96a?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1519046904884-53103b34b206?auto=format&fit=crop&w=900&q=80',
  ],
  private_jet: [
    'https://images.unsplash.com/photo-1540962351504-03099e0a754b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1474302770737-173ee21bab63?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1569629743817-70d8db6c323b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1559628233-100c798642d4?auto=format&fit=crop&w=900&q=80',
  ],
  airbnb_cabin: [
    'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1510798831971-661eb04b3739?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1542718610-a1d656d1884c?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1587061949409-02df41d5e562?auto=format&fit=crop&w=900&q=80',
  ],
  experience: [
    'https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=900&q=80',
    'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=80',
  ],
};

const GRADIENTS: Record<Vertical, string[]> = {
  resort: [
    'linear-gradient(135deg, #7fd3d8 0%, #bfe6dc 55%, #f6dfb8 100%)',
    'linear-gradient(135deg, #8ecbe6 0%, #a9e0d3 55%, #d9f0df 100%)',
  ],
  hotel: [
    'linear-gradient(135deg, #c9bfe6 0%, #e0d3ea 55%, #f3dfcb 100%)',
    'linear-gradient(135deg, #b9cbe6 0%, #d5dcec 55%, #efe2d0 100%)',
  ],
  cruise: [
    'linear-gradient(135deg, #7fb6e3 0%, #a9d2ee 55%, #d8edf7 100%)',
    'linear-gradient(135deg, #8fc0e0 0%, #b7d9ec 50%, #e3f1f7 100%)',
  ],
  private_jet: [
    'linear-gradient(135deg, #b8c4d6 0%, #d2dae6 55%, #f0e2c8 100%)',
    'linear-gradient(135deg, #b3c1d1 0%, #cdd7e2 60%, #e8edf2 100%)',
  ],
  airbnb_cabin: [
    'linear-gradient(135deg, #a3cdb0 0%, #c7dfc6 55%, #ead9bd 100%)',
    'linear-gradient(135deg, #a9c8c4 0%, #c6dad2 55%, #e6d9c6 100%)',
  ],
  experience: [
    'linear-gradient(135deg, #f3b9a4 0%, #f7d0b3 55%, #fbe6b8 100%)',
    'linear-gradient(135deg, #b5bfe8 0%, #d3cfea 55%, #f6d9b9 100%)',
  ],
};

interface DestinationSeed {
  location: string;
  region: string;
  lat: number;
  lng: number;
  avgTempF: number;
  baseFlightHours: number;
  centerLabel: string;
}

const DESTINATIONS: DestinationSeed[] = [
  { location: 'Ka’anapali, Maui, Hawaii', region: 'Pacific', lat: 20.922, lng: -156.695, avgTempF: 82, baseFlightHours: 6.4, centerLabel: 'Ka’anapali Beach' },
  { location: 'Ko Olina, Oahu, Hawaii', region: 'Pacific', lat: 21.338, lng: -158.122, avgTempF: 83, baseFlightHours: 6.1, centerLabel: 'Ko Olina Lagoons' },
  { location: 'Scottsdale, Arizona', region: 'North America', lat: 33.625, lng: -111.926, avgTempF: 79, baseFlightHours: 3.3, centerLabel: 'Kierland Commons' },
  { location: 'Park City, Utah', region: 'Mountain West', lat: 40.651, lng: -111.508, avgTempF: 43, baseFlightHours: 3.4, centerLabel: 'Park City Base' },
  { location: 'Amalfi Coast, Italy', region: 'Mediterranean', lat: 40.634, lng: 14.602, avgTempF: 78, baseFlightHours: 9.2, centerLabel: 'Positano Marina' },
  { location: 'Juneau & Glacier Bay, Alaska', region: 'Alaska', lat: 58.301, lng: -134.419, avgTempF: 52, baseFlightHours: 5.5, centerLabel: 'Glacier Bay Pier' },
  { location: 'Manhattan, New York', region: 'North America', lat: 40.764, lng: -73.978, avgTempF: 64, baseFlightHours: 2.4, centerLabel: 'Central Park South' },
  { location: 'Las Vegas Strip, Nevada', region: 'North America', lat: 36.112, lng: -115.176, avgTempF: 84, baseFlightHours: 3.1, centerLabel: 'Bellagio Fountains' },
  { location: 'Bora Bora, French Polynesia', region: 'South Pacific', lat: -16.500, lng: -151.741, avgTempF: 83, baseFlightHours: 11.2, centerLabel: 'Mount Otemanu Lagoon' },
  { location: 'Jackson Hole, Wyoming', region: 'Mountain West', lat: 43.582, lng: -110.822, avgTempF: 49, baseFlightHours: 3.6, centerLabel: 'Teton Village' },
  { location: 'Tokyo, Japan', region: 'Asia', lat: 35.676, lng: 139.750, avgTempF: 66, baseFlightHours: 12.8, centerLabel: 'Ginza / Marunouchi' },
  { location: 'Kyoto, Japan', region: 'Asia', lat: 35.011, lng: 135.768, avgTempF: 68, baseFlightHours: 13.1, centerLabel: 'Gion District' },
  { location: 'Santorini, Greece', region: 'Mediterranean', lat: 36.461, lng: 25.375, avgTempF: 80, baseFlightHours: 10.6, centerLabel: 'Oia Caldera' },
  { location: 'Aspen, Colorado', region: 'Mountain West', lat: 39.191, lng: -106.817, avgTempF: 44, baseFlightHours: 3.2, centerLabel: 'Ajax Gondola' },
  { location: 'Maldives Atoll', region: 'Indian Ocean', lat: 4.175, lng: 73.509, avgTempF: 86, baseFlightHours: 16.5, centerLabel: 'Coral Atoll Jetty' },
  { location: 'Lake Como, Italy', region: 'Mediterranean', lat: 45.987, lng: 9.257, avgTempF: 73, baseFlightHours: 8.9, centerLabel: 'Bellagio Ferry' },
  { location: 'Lisbon & Cascais, Portugal', region: 'Europe', lat: 38.711, lng: -9.139, avgTempF: 72, baseFlightHours: 7.4, centerLabel: 'Chiado Quarter' },
  { location: 'Zermatt, Switzerland', region: 'Europe', lat: 46.020, lng: 7.749, avgTempF: 42, baseFlightHours: 8.7, centerLabel: 'Matterhorn Bahn' },
  { location: 'Paris, France', region: 'Europe', lat: 48.868, lng: 2.331, avgTempF: 65, baseFlightHours: 7.9, centerLabel: 'Place Vendôme' },
  { location: 'Turks & Caicos', region: 'Caribbean', lat: 21.796, lng: -72.177, avgTempF: 85, baseFlightHours: 3.5, centerLabel: 'Grace Bay' },
  { location: 'St. Barths, Caribbean', region: 'Caribbean', lat: 17.896, lng: -62.849, avgTempF: 84, baseFlightHours: 4.5, centerLabel: 'Gustavia Harbor' },
  { location: 'Queenstown, New Zealand', region: 'South Pacific', lat: -45.031, lng: 168.662, avgTempF: 59, baseFlightHours: 15.2, centerLabel: 'Lake Wakatipu' },
  { location: 'Reykjavik, Iceland', region: 'Nordics', lat: 64.146, lng: -21.942, avgTempF: 46, baseFlightHours: 6.2, centerLabel: 'Old Harbour' },
  { location: 'Big Sur, California', region: 'West Coast', lat: 36.270, lng: -121.808, avgTempF: 66, baseFlightHours: 4.1, centerLabel: 'Bixby Coastline' },
];

const ADJECTIVES: Record<Vertical, string[]> = {
  resort: ['Azure', 'Solstice', 'Belvedere', 'Coral', 'Saffron', 'Palazzo', 'Aurelia', 'Sovereign', 'Cove', 'Mirage'],
  hotel: ['The Mercer', 'Atelier', 'Maison', 'Vesper', 'NoMad', 'Monolith', 'Gilded', 'Crosby', 'Conservatory', 'Marlowe'],
  cruise: ['Aurora', 'Silver Sea', 'Nordic', 'Odyssey', 'Caledonian', 'Horizon', 'Fjord Explorer', 'Celestial', 'Seabourn', 'Polaris'],
  private_jet: ['Gulfstream G650ER', 'Global 7500', 'Challenger 650', 'Phenom 300E', 'Citation Longitude', 'Falcon 8X', 'Praetor 600'],
  airbnb_cabin: ['Timberline', 'Cedar Ridge', 'Glasshouse', 'Cloudbreak', 'Nordic Pine', 'Stargazer', 'Moss Creek', 'Summit'],
  experience: ['Private Sommelier', 'Heli-Glacier', 'Chef’s Counter', 'Sunset Catamaran', 'After-Hours Museum', 'Truffle Foraging', 'Thermal Sanctuary', 'Trackside VIP'],
};

const NOUNS: Record<Vertical, string[]> = {
  resort: ['Beach Club & Spa', 'Cliffside Sanctuary', 'Lagoon Reserve', 'Estate & Villas', 'Thermal Resort', 'Oceanfront Retreat'],
  hotel: ['Boutique Hotel', 'Grand Suites', 'Skyline Penthouse', 'Heritage Townhouse', 'Design Hotel', 'Palace Wing'],
  cruise: ['Veranda Suite Voyage', 'Glacier Expedition', 'Mediterranean Crossing', 'Penthouse Deck Sail', 'Fjord Discovery'],
  private_jet: ['Direct Charter', 'Empty-Leg Private Hop', 'Bespoke Jet Mission', 'VIP Tarmac Charter'],
  airbnb_cabin: ['A-Frame Cabin', 'Architectural Glass Villa', 'Cedar Treehouse', 'Lakefront Chalet', 'Alpine Casita'],
  experience: ['Tasting & Cellar Tour', 'Private Yacht Excursion', 'Guided Backcountry Trek', 'Artisan Workshop', 'Wellness Ritual'],
};

const ALL_GOALS = [
  'Anniversary',
  'Culinary',
  'Digital Detox',
  'Adventure',
  'Wellness & Spa',
  'Nightlife & Energy',
  'Family Bonding',
  'Client Hosting',
];

const PERK_POOL = [
  'Free Breakfast',
  '45k pts',
  '60k pts',
  'Suite Upgrade',
  '$100 Resort Credit',
  'Late Checkout 4PM',
  'Lounge Access',
  'Private Transfer',
  'Virtuoso VIP',
  'No Resort Fee',
  'Direct Tarmac',
  'Free Cancellation',
];

function buildGallery(vertical: Vertical, seedIdx: number): string[] {
  const pool = PHOTO_POOLS[vertical];
  const count = seedIdx % 2 === 0 ? 5 : 4;
  const result: string[] = [];
  for (let i = 0; i < count; i++) {
    result.push(pool[(seedIdx + i) % pool.length]);
  }
  return result;
}

function build14DayCurve(basePrice: number, rng: () => number): DateFlexPoint[] {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const curve: DateFlexPoint[] = [];
  for (let d = 0; d < 14; d++) {
    const dow = d % 7;
    const isWeekend = dow === 5 || dow === 6;
    const weekendFactor = isWeekend ? 1.16 : 0.93;
    const jitter = 0.92 + rng() * 0.16;
    const price = Math.max(85, Math.round((basePrice * weekendFactor * jitter) / 5) * 5);
    curve.push({
      offsetDays: d,
      label: `${days[dow]} +${d}d`,
      price,
      isWeekend,
    });
  }
  return curve;
}

function buildMiniMap(dest: DestinationSeed, distMi: number, rng: () => number): MiniMapAnchorData {
  const walkMin = Math.max(2, Math.round(distMi * 13 + 3));
  const transitMin = Math.max(4, Math.round(distMi * 5.2 + 5));
  const driveMin = Math.max(3, Math.round(distMi * 2.4 + 3));
  const anchorX = Math.round(28 + rng() * 44);
  const anchorY = Math.round(24 + rng() * 52);
  return {
    lat: Number((dest.lat + (rng() - 0.5) * 0.04).toFixed(4)),
    lng: Number((dest.lng + (rng() - 0.5) * 0.04).toFixed(4)),
    anchorX,
    anchorY,
    centerLabel: dest.centerLabel,
    walkMin,
    transitMin,
    driveMin,
    pois: [
      { name: `${dest.centerLabel} Hub`, kind: 'transit', x: Math.max(10, anchorX - 18), y: Math.max(15, anchorY - 14) },
      { name: 'Signature Dining Row', kind: 'dining', x: Math.min(90, anchorX + 20), y: Math.max(18, anchorY - 8) },
      { name: 'Waterfront / Promenade', kind: 'landmark', x: Math.min(88, anchorX + 12), y: Math.min(84, anchorY + 22) },
    ],
  };
}

function buildTraitPhysics(vertical: Vertical, rng: () => number, forceElite = false): TraitPhysicsSpec {
  const wifiMbps =
    vertical === 'private_jet'
      ? Math.round(140 + rng() * 140)
      : forceElite
        ? Math.round(220 + rng() * 280)
        : Math.round(65 + rng() * 340);
  const workspaceOptions: TraitPhysicsSpec['workspaceType'][] = [
    'private_office',
    'ergonomic_desk',
    'dining_table',
    'lounge_only',
  ];
  const workspaceType = forceElite
    ? 'ergonomic_desk'
    : workspaceOptions[Math.floor(rng() * workspaceOptions.length)];
  const stepFreeEntry = forceElite || rng() > 0.34;
  const stepFreeDoorWidthIn = stepFreeEntry ? Math.round(34 + rng() * 4) : Math.round(29 + rng() * 3);
  const rollInShower = stepFreeEntry && (forceElite || rng() > 0.35);
  const showerClearanceIn = rollInShower ? Math.round(60 + rng() * 6) : Math.round(36 + rng() * 10);
  const elevatorWidthIn = stepFreeEntry ? Math.round(42 + rng() * 8) : Math.round(34 + rng() * 4);
  const cabinPetMaxLbs =
    vertical === 'private_jet'
      ? 90
      : rng() > 0.42
        ? Math.round(20 + rng() * 35)
        : 0;
  const cabinPetQuotaRemaining = cabinPetMaxLbs > 0 ? Math.max(1, Math.floor(1 + rng() * 4)) : 0;
  return {
    wifiMbps,
    workspaceType,
    stepFreeEntry,
    stepFreeDoorWidthIn,
    rollInShower,
    showerClearanceIn,
    elevatorWidthIn,
    cabinPetMaxLbs,
    cabinPetQuotaRemaining,
  };
}

function buildFloorplan(
  vertical: Vertical,
  title: string,
  sqft: number,
  physics: TraitPhysicsSpec,
): FloorplanSvgSchema {
  const doorNote = `${physics.stepFreeDoorWidthIn}" door · ${physics.rollInShower ? `${physics.showerClearanceIn}" roll-in` : 'curbed bath'}`;
  if (vertical === 'private_jet') {
    return {
      schemaKind: 'seat_map',
      title: `${title} — Cabin Seat Map`,
      viewBox: '0 0 320 130',
      outlinePath: 'M24,65 Q52,18 110,18 L272,18 Q304,18 304,65 Q304,112 272,112 L110,112 Q52,112 24,65 Z',
      zones: [
        { id: 'z-flight-galley', label: 'Forward Galley & Crew', category: 'galley', x: 56, y: 26, width: 46, height: 78, sqft: 68, dimensions: '7.5 ft × 9 ft', accessibilityNote: 'Wide 36" boarding airstair' },
        { id: 'z-club-four', label: 'Club-4 Work Salon', category: 'cabin', x: 108, y: 26, width: 82, height: 78, sqft: 165, dimensions: '14 ft × 8.2 ft', accessibilityNote: `Ka-band ${physics.wifiMbps} Mbps · Full conference tables` },
        { id: 'z-divan-stateroom', label: 'Aft Lie-Flat Divan Suite', category: 'sleeping', x: 196, y: 26, width: 78, height: 78, sqft: 177, dimensions: '13 ft × 8.2 ft', accessibilityNote: `In-cabin pet friendly up to ${physics.cabinPetMaxLbs} lbs` },
      ],
    };
  }
  if (vertical === 'cruise') {
    return {
      schemaKind: 'deck_plan',
      title: `${title} — Veranda Deck Plan`,
      viewBox: '0 0 320 150',
      outlinePath: 'M16,24 L268,24 L306,75 L268,126 L16,126 Z',
      zones: [
        { id: 'z-veranda', label: 'Heated Glacier Balcony', category: 'deck', x: 24, y: 30, width: 64, height: 90, sqft: 145, dimensions: '24 ft × 6 ft', accessibilityNote: 'Flush threshold veranda ramp' },
        { id: 'z-berth', label: 'Master King Stateroom', category: 'sleeping', x: 94, y: 30, width: 106, height: 90, sqft: Math.round(sqft * 0.55), dimensions: '22 ft × 14 ft', accessibilityNote: doorNote },
        { id: 'z-bath', label: 'Spa Bath & Butler Pantry', category: 'bath', x: 206, y: 30, width: 68, height: 90, sqft: Math.round(sqft * 0.24), dimensions: '12 ft × 11 ft', accessibilityNote: `${physics.showerClearanceIn}" turning radius` },
      ],
    };
  }
  return {
    schemaKind: 'floorplan',
    title: `${title} — Architectural Floorplan`,
    viewBox: '0 0 320 160',
    outlinePath: 'M16,16 L304,16 L304,144 L16,144 Z',
    zones: [
      { id: 'z-living', label: 'Great Room & Lanai / Terrace', category: 'living', x: 24, y: 24, width: 118, height: 112, sqft: Math.round(sqft * 0.45), dimensions: '24 ft × 18 ft', accessibilityNote: `Step-free ${physics.stepFreeDoorWidthIn}" entry · ${physics.wifiMbps} Mbps` },
      { id: 'z-master', label: 'Primary King Suite', category: 'sleeping', x: 148, y: 24, width: 84, height: 74, sqft: Math.round(sqft * 0.34), dimensions: '17 ft × 14 ft', accessibilityNote: 'Ergonomic desk & blackout drapes' },
      { id: 'z-bath', label: 'Spa Bath / Roll-In Wetroom', category: 'bath', x: 238, y: 24, width: 58, height: 74, sqft: Math.round(sqft * 0.13), dimensions: '11 ft × 10 ft', accessibilityNote: doorNote },
      { id: 'z-lockoff', label: 'Guest / Lock-Off Studio Wing', category: 'outdoor', x: 148, y: 104, width: 148, height: 32, sqft: Math.round(sqft * 0.18), dimensions: '22 ft × 9 ft', accessibilityNote: 'Separate keyless entrance & kitchenette' },
    ],
  };
}

function buildHotspots(vertical: Vertical, physics: TraitPhysicsSpec): PanoramaHotspot[] {
  if (vertical === 'cruise') {
    return [
      { id: 'hs-1', label: 'Private Glacier Balcony', detail: '145 sq ft heated teak veranda with unobstructed starboard glacier views.', verifiedSpec: 'Flush threshold ramp · Windscreen glass', xPct: 24, yPct: 48 },
      { id: 'hs-2', label: 'Master King Berth', detail: 'Italian Frette linens, acoustic swell dampening, and panoramic porthole.', verifiedSpec: `${physics.stepFreeDoorWidthIn}" clear door width`, xPct: 54, yPct: 54 },
      { id: 'hs-3', label: 'Butler Pantry & Wine Wall', detail: '24/7 suite butler with curated vintage cellar and espresso bar.', verifiedSpec: `Starlink Maritime ${physics.wifiMbps} Mbps`, xPct: 80, yPct: 42 },
    ];
  }
  if (vertical === 'private_jet') {
    return [
      { id: 'hs-1', label: 'Club-4 Work Salon', detail: 'Widebody executive seating with dual conference tables and 4K telemetry.', verifiedSpec: `Ka-Band ${physics.wifiMbps} Mbps · Private cabin`, xPct: 28, yPct: 52 },
      { id: 'hs-2', label: 'Private Michelin Galley', detail: 'Bespoke hot catering & Sommelier cellar pre-stocked to preference.', verifiedSpec: 'Allergy-isolated prep bay', xPct: 60, yPct: 46 },
      { id: 'hs-3', label: 'Panoramic Oval Windows', detail: '16 signature panoramic ovals with 100% fresh air refresh every 2 min.', verifiedSpec: `In-cabin pet limit ${physics.cabinPetMaxLbs} lbs`, xPct: 82, yPct: 38 },
    ];
  }
  return [
    { id: 'hs-1', label: 'Panoramic Terrace / Lanai', detail: 'Retractable floor-to-ceiling glass opening directly onto horizon views.', verifiedSpec: `Step-free ${physics.stepFreeDoorWidthIn}" threshold`, xPct: 24, yPct: 52 },
    { id: 'hs-2', label: 'Primary Suite & Desk', detail: 'Calming acoustic envelope with dedicated video-call lighting and fiber Wi-Fi.', verifiedSpec: `${physics.wifiMbps} Mbps · ${physics.workspaceType.replace('_', ' ')}`, xPct: 54, yPct: 46 },
    { id: 'hs-3', label: 'Spa Wetroom & Soaking Bath', detail: 'Natural stone soaking sanctuary with zero-curb rain shower inspection.', verifiedSpec: physics.rollInShower ? `Verified ${physics.showerClearanceIn}" roll-in shower` : 'Walk-in glass shower', xPct: 79, yPct: 56 },
  ];
}

function makeAboundVillaSpec(
  sunThu1Br: number,
  friSat1Br: number,
  marginalTaxPerNight: number,
  cashRackRateFriSat: number,
  nearbyBonvoyHotelName: string,
  nearbyBonvoyPtsPerNight: number,
  homeResortBrand: AboundVillaSpec['homeResortBrand'],
): AboundVillaSpec {
  return {
    villaLayouts: ['Studio', '1BR', '2BR Lock-Off'],
    sunThuPtsPerNight: sunThu1Br,
    friSatPtsPerNight: friSat1Br,
    unitSchedules: {
      Studio: { sunThuPts: Math.round(sunThu1Br * 0.65), friSatPts: Math.round(friSat1Br * 0.65), sqft: 490, maxGuests: 4 },
      '1BR': { sunThuPts: sunThu1Br, friSatPts: friSat1Br, sqft: 920, maxGuests: 4 },
      '2BR Lock-Off': { sunThuPts: Math.round(sunThu1Br * 1.48), friSatPts: Math.round(friSat1Br * 1.48), sqft: 1410, maxGuests: 8 },
    },
    marginalTaxPerNight,
    cashRackRateFriSat,
    nearbyBonvoyHotelName,
    nearbyBonvoyPtsPerNight,
    homeResortBrand,
  };
}

interface CuratedSeedInput {
  id: string;
  title: string;
  vertical: Vertical;
  ring: InventoryRing;
  destIndex: number;
  price: number;
  effectiveCost: number;
  mandatoryLocalFee: number;
  rating: number;
  distanceToCenterMi: number;
  basePriority: number;
  goalTags: string[];
  perkBadges: string[];
  summary: string;
  sqft: number;
  bedrooms: number;
  maxGuests: number;
  style: string;
  vesselOrAircraft?: string;
  aboundVilla?: AboundVillaSpec;
  bonvoyBridge?: MosaicItem['bonvoyBridge'];
  isHero?: boolean;
}

const CURATED_SEEDS: CuratedSeedInput[] = [
  // 6 Flagship Showcases
  {
    id: 'hero-alaskan-glacier-cruise',
    title: 'Alaskan Glacier Voyage Balcony Suite',
    vertical: 'cruise',
    ring: 3,
    destIndex: 5,
    price: 4280,
    effectiveCost: 3490,
    mandatoryLocalFee: 185,
    rating: 4.94,
    distanceToCenterMi: 0.4,
    basePriority: 2.38,
    goalTags: ['Anniversary', 'Adventure', 'Wellness & Spa'],
    perkBadges: ['Free Breakfast', '$300 Onboard Credit', 'Virtuoso VIP'],
    summary: '7-night ultra-luxury Inside Passage expedition with heated veranda, dedicated butler, and zodiac glacier landings.',
    sqft: 685,
    bedrooms: 1,
    maxGuests: 4,
    style: 'Expedition Luxury',
    vesselOrAircraft: 'M/S Silver Nova',
    isHero: true,
  },
  {
    id: 'hero-amalfi-gulfstream-g650',
    title: 'Amalfi Gulfstream G650 Charter',
    vertical: 'private_jet',
    ring: 3,
    destIndex: 4,
    price: 18900,
    effectiveCost: 16400,
    mandatoryLocalFee: 450,
    rating: 4.98,
    distanceToCenterMi: 1.8,
    basePriority: 2.42,
    goalTags: ['Client Hosting', 'Anniversary', 'Culinary'],
    perkBadges: ['Direct Tarmac', 'Heli Transfer', 'No Wait Time'],
    summary: 'Nonstop heavy-jet charter into Naples Private Terminal with seamless Agusta helicopter hop to Ravello & Positano.',
    sqft: 410,
    bedrooms: 1,
    maxGuests: 14,
    style: 'Private Aviation',
    vesselOrAircraft: 'Gulfstream G650ER (N650OA)',
    isHero: true,
  },
  {
    id: 'hero-manhattan-grand-penthouse',
    title: 'Manhattan Grand Penthouse Suite',
    vertical: 'hotel',
    ring: 3,
    destIndex: 6,
    price: 2150,
    effectiveCost: 1480,
    mandatoryLocalFee: 65,
    rating: 4.91,
    distanceToCenterMi: 0.2,
    basePriority: 2.28,
    goalTags: ['Client Hosting', 'Culinary', 'Nightlife & Energy'],
    perkBadges: ['Free Breakfast', '60k pts', 'Suite Upgrade'],
    summary: '52nd-floor architectural glass penthouse over Central Park South with private elevator landing and Maybach house car.',
    sqft: 2100,
    bedrooms: 2,
    maxGuests: 4,
    style: 'Boutique Penthouse',
    isHero: true,
  },
  {
    id: 'hero-bellagio-resort-casino',
    title: 'Bellagio Resort & Casino',
    vertical: 'resort',
    ring: 3,
    destIndex: 7,
    price: 890,
    effectiveCost: 590,
    mandatoryLocalFee: 55,
    rating: 4.82,
    distanceToCenterMi: 0.1,
    basePriority: 2.18,
    goalTags: ['Nightlife & Energy', 'Culinary', 'Client Hosting'],
    perkBadges: ['45k pts', '$100 Resort Credit', 'Lounge Access'],
    summary: 'Fountain-view Salone suite overlooking the choreographed Strip lakes with VIP cabana access and Prime Steakhouse priority.',
    sqft: 1020,
    bedrooms: 1,
    maxGuests: 4,
    style: 'Luxury Casino Resort',
    isHero: true,
  },
  {
    id: 'hero-overwater-bungalow',
    title: 'Overwater Step-In Bungalow',
    vertical: 'resort',
    ring: 3,
    destIndex: 8,
    price: 2380,
    effectiveCost: 1720,
    mandatoryLocalFee: 45,
    rating: 4.96,
    distanceToCenterMi: 2.1,
    basePriority: 2.36,
    goalTags: ['Anniversary', 'Digital Detox', 'Wellness & Spa'],
    perkBadges: ['Free Breakfast', 'Private Transfer', 'Suite Upgrade'],
    summary: 'Suspended above turquoise coral gardens facing Mount Otemanu, with infinity plunge deck and canoe-delivered breakfast.',
    sqft: 1580,
    bedrooms: 1,
    maxGuests: 3,
    style: 'Overwater Sanctuary',
    isHero: true,
  },
  {
    id: 'hero-aframe-mountain-cabin',
    title: 'A-Frame Mountain Cabin',
    vertical: 'airbnb_cabin',
    ring: 3,
    destIndex: 9,
    price: 760,
    effectiveCost: 690,
    mandatoryLocalFee: 0,
    rating: 4.89,
    distanceToCenterMi: 4.8,
    basePriority: 2.22,
    goalTags: ['Digital Detox', 'Adventure', 'Family Bonding'],
    perkBadges: ['Free Cancellation', 'No Resort Fee', 'Private Sauna'],
    summary: 'Architectural cedar A-frame in old-growth Tetons pine forest with 28-ft ridge glass, outdoor hot tub, and barrel sauna.',
    sqft: 2450,
    bedrooms: 3,
    maxGuests: 6,
    style: 'Architectural Cabin',
    isHero: true,
  },
  // Ring 1 — MVC Abound Club Villas (4 Flagships + 8 Regional Club Villas)
  {
    id: 'mvc-maui-ocean-club',
    title: "Marriott's Maui Ocean Club",
    vertical: 'resort',
    ring: 1,
    destIndex: 0,
    price: 3850,
    effectiveCost: 195,
    mandatoryLocalFee: 28,
    rating: 4.92,
    distanceToCenterMi: 1.2,
    basePriority: 2.34,
    goalTags: ['Anniversary', 'Family Bonding', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 425 pts/nt', '2BR Lock-Off', 'No Resort Fee'],
    summary: 'Oceanfront Ka’anapali Abound Vacation Club resort with 3.5-acre superpool, studio to two-bedroom villas, and cheaper points midweek.',
    sqft: 1410,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Club Villa',
    aboundVilla: makeAboundVillaSpec(425, 700, 28, 780, 'The Ritz-Carlton Maui, Kapalua', 72000, 'MVC'),
    isHero: true,
  },
  {
    id: 'mvc-ko-olina-beach-club',
    title: "Marriott's Ko Olina Beach Club",
    vertical: 'resort',
    ring: 1,
    destIndex: 1,
    price: 3420,
    effectiveCost: 175,
    mandatoryLocalFee: 25,
    rating: 4.89,
    distanceToCenterMi: 4.5,
    basePriority: 2.24,
    goalTags: ['Family Bonding', 'Digital Detox', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 375 pts/nt', 'Lagoon Beach', '2BR Lock-Off'],
    summary: 'Protected turquoise lagoon resort on Oahu’s sunny leeward coast with full-kitchen villas and easy five-night midweek club stays.',
    sqft: 1240,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Club Villa',
    aboundVilla: makeAboundVillaSpec(375, 635, 25, 690, 'The Royal Hawaiian, Waikiki', 64000, 'MVC'),
    isHero: true,
  },
  {
    id: 'mvc-westin-kierland-villas',
    title: 'Westin Kierland Villas',
    vertical: 'resort',
    ring: 1,
    destIndex: 2,
    price: 2450,
    effectiveCost: 140,
    mandatoryLocalFee: 20,
    rating: 4.86,
    distanceToCenterMi: 2.4,
    basePriority: 2.2,
    goalTags: ['Wellness & Spa', 'Digital Detox', 'Client Hosting'],
    perkBadges: ['Abound Villa · 280 pts/nt', 'Vistana 12-Mo', '2BR Lock-Off'],
    summary: 'Sonoran Desert Vistana / Abound villa sanctuary steps from Kierland Commons & golf with 1BR and 2BR Lock-Off layouts.',
    sqft: 1470,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Vistana Villa',
    aboundVilla: makeAboundVillaSpec(280, 500, 20, 540, 'The Westin Kierland Resort & Spa', 52000, 'Westin'),
    isHero: true,
  },
  {
    id: 'mvc-mountainside-park-city',
    title: "Marriott's Mountainside Park City",
    vertical: 'resort',
    ring: 1,
    destIndex: 3,
    price: 3980,
    effectiveCost: 210,
    mandatoryLocalFee: 30,
    rating: 4.91,
    distanceToCenterMi: 0.3,
    basePriority: 2.28,
    goalTags: ['Adventure', 'Family Bonding', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 460 pts/nt', 'Ski-In/Ski-Out', '2BR Lock-Off'],
    summary: 'True ski-in/ski-out Abound mountain club at Park City Mountain base with slope-side pools, ski valet, and 2BR Lock-Off villas.',
    sqft: 1290,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Ski-In Villa',
    aboundVilla: makeAboundVillaSpec(460, 800, 30, 890, 'The St. Regis Deer Valley', 88000, 'MVC'),
    isHero: true,
  },
  {
    id: 'mvc-westin-kaanapali-ocean-resort',
    title: 'The Westin Ka’anapali Ocean Resort Villas',
    vertical: 'resort',
    ring: 1,
    destIndex: 0,
    price: 3680,
    effectiveCost: 190,
    mandatoryLocalFee: 28,
    rating: 4.88,
    distanceToCenterMi: 1.9,
    basePriority: 2.15,
    goalTags: ['Family Bonding', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 410 pts/nt', '2BR Lock-Off', 'Snorkel Reef'],
    summary: 'North Ka’anapali Vistana/Abound oceanfront club villas featuring Heavenly Beds, dual-entry lock-offs, and reef snorkeling.',
    sqft: 1480,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Vistana Villa',
    aboundVilla: makeAboundVillaSpec(410, 680, 28, 760, 'The Ritz-Carlton Maui, Kapalua', 72000, 'Westin'),
  },
  {
    id: 'mvc-summit-watch-park-city',
    title: "Marriott's Summit Watch",
    vertical: 'resort',
    ring: 1,
    destIndex: 3,
    price: 3320,
    effectiveCost: 185,
    mandatoryLocalFee: 26,
    rating: 4.84,
    distanceToCenterMi: 0.2,
    basePriority: 2.08,
    goalTags: ['Adventure', 'Culinary', 'Family Bonding'],
    perkBadges: ['Abound Villa · 390 pts/nt', 'Main St Lift', '2BR Lock-Off'],
    summary: 'Historic Main Street Abound ski club adjacent to Town Lift with heated indoor/outdoor lap pool and full-kitchen lock-offs.',
    sqft: 1260,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Club Villa',
    aboundVilla: makeAboundVillaSpec(390, 690, 26, 740, 'The St. Regis Deer Valley', 88000, 'MVC'),
  },
  {
    id: 'mvc-ritz-carlton-club-aspen',
    title: 'The Ritz-Carlton Club, Aspen Highlands',
    vertical: 'resort',
    ring: 1,
    destIndex: 13,
    price: 5400,
    effectiveCost: 295,
    mandatoryLocalFee: 45,
    rating: 4.95,
    distanceToCenterMi: 1.5,
    basePriority: 2.24,
    goalTags: ['Adventure', 'Anniversary', 'Wellness & Spa'],
    perkBadges: ['Abound Luxury · 625 pts/nt', '13-Mo Executive+', 'Ski Valet'],
    summary: 'Ritz-Carlton Club Abound-eligible ski residence with private mountain concierge, slopeside spa, and 2BR Lock-Off residences.',
    sqft: 1680,
    bedrooms: 2,
    maxGuests: 6,
    style: 'Abound Luxury Residence',
    aboundVilla: makeAboundVillaSpec(625, 1050, 45, 1380, 'The St. Regis Aspen Resort', 98000, 'Ritz-Carlton Club'),
  },
  {
    id: 'mvc-waiohai-beach-club',
    title: "Marriott's Waiohai Beach Club",
    vertical: 'resort',
    ring: 1,
    destIndex: 1,
    price: 3560,
    effectiveCost: 185,
    mandatoryLocalFee: 27,
    rating: 4.9,
    distanceToCenterMi: 3.2,
    basePriority: 2.14,
    goalTags: ['Digital Detox', 'Family Bonding'],
    perkBadges: ['Abound Villa · 400 pts/nt', 'Poipu Beach', '2BR Lock-Off'],
    summary: 'Lush beachfront Hawaiian garden courtyard club villas with full kitchens, lanais, and protected reef swimming.',
    sqft: 1245,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Club Villa',
    aboundVilla: makeAboundVillaSpec(400, 660, 27, 720, 'The Royal Hawaiian, Waikiki', 64000, 'MVC'),
  },
  {
    id: 'mvc-frenchmans-cove',
    title: "Marriott's Frenchman's Cove",
    vertical: 'resort',
    ring: 1,
    destIndex: 20,
    price: 3180,
    effectiveCost: 170,
    mandatoryLocalFee: 24,
    rating: 4.85,
    distanceToCenterMi: 2.8,
    basePriority: 2.06,
    goalTags: ['Family Bonding', 'Adventure'],
    perkBadges: ['Abound Villa · 360 pts/nt', 'Harbor Views', '2BR Lock-Off'],
    summary: 'Hillside Caribbean village Abound club overlooking Pacquereau Bay with private beach cove and water-taxi dock.',
    sqft: 1310,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Club Villa',
    aboundVilla: makeAboundVillaSpec(360, 610, 24, 650, 'The Ritz-Carlton, St. Thomas', 78000, 'MVC'),
  },
  {
    id: 'mvc-paris-ile-de-france',
    title: "Marriott's Village d'Ile-de-France",
    vertical: 'resort',
    ring: 1,
    destIndex: 18,
    price: 2290,
    effectiveCost: 135,
    mandatoryLocalFee: 18,
    rating: 4.82,
    distanceToCenterMi: 6.4,
    basePriority: 2.02,
    goalTags: ['Family Bonding', 'Culinary'],
    perkBadges: ['Abound Villa · 275 pts/nt', 'Golf Views', '2BR Lock-Off'],
    summary: 'Countryside French townhouse villas on Golf Disneyland with private patios and quick RER access into central Paris.',
    sqft: 1180,
    bedrooms: 2,
    maxGuests: 6,
    style: 'Abound European Villa',
    aboundVilla: makeAboundVillaSpec(275, 480, 18, 520, 'Prince de Galles, a Luxury Collection Hotel', 82000, 'MVC'),
  },
  {
    id: 'mvc-sheraton-desert-oasis',
    title: 'Sheraton Desert Oasis Villas',
    vertical: 'resort',
    ring: 1,
    destIndex: 2,
    price: 1920,
    effectiveCost: 115,
    mandatoryLocalFee: 18,
    rating: 4.78,
    distanceToCenterMi: 3.1,
    basePriority: 1.98,
    goalTags: ['Digital Detox', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 225 pts/nt', '2BR Lock-Off', 'Low Point Burn'],
    summary: 'Scottsdale club villas that split in two. A good use for points about to expire.',
    sqft: 1280,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Vistana Villa',
    aboundVilla: makeAboundVillaSpec(225, 410, 18, 440, 'The Westin Kierland Resort & Spa', 52000, 'Sheraton'),
  },
  {
    id: 'mvc-newport-coast-villas',
    title: "Marriott's Newport Coast Villas",
    vertical: 'resort',
    ring: 1,
    destIndex: 23,
    price: 3480,
    effectiveCost: 180,
    mandatoryLocalFee: 26,
    rating: 4.9,
    distanceToCenterMi: 2.2,
    basePriority: 2.16,
    goalTags: ['Anniversary', 'Family Bonding', 'Wellness & Spa'],
    perkBadges: ['Abound Villa · 395 pts/nt', 'Pacific Bluffs', '2BR Lock-Off'],
    summary: 'Tuscan-inspired coastal bluff Abound villas overlooking Laguna Beach and Pelican Hill with five saltwater pools.',
    sqft: 1250,
    bedrooms: 2,
    maxGuests: 8,
    style: 'Abound Club Villa',
    aboundVilla: makeAboundVillaSpec(395, 675, 26, 730, 'The Ritz-Carlton, Laguna Niguel', 76000, 'MVC'),
  },
  // Ring 2 — Marriott Bonvoy Sister Hotel Bridges
  {
    id: 'bonvoy-ritz-carlton-maui',
    title: 'The Ritz-Carlton Maui, Kapalua',
    vertical: 'hotel',
    ring: 2,
    destIndex: 0,
    price: 1280,
    effectiveCost: 780,
    mandatoryLocalFee: 55,
    rating: 4.9,
    distanceToCenterMi: 3.1,
    basePriority: 2.16,
    goalTags: ['Anniversary', 'Culinary', 'Wellness & Spa'],
    perkBadges: ['Bonvoy · 72k pts/nt', '5th Night Free', 'Linked Elite Breakfast'],
    summary: 'Marriott Bonvoy resort 10 minutes from Maui Ocean Club. Good for the weekend after a midweek club stay, with your elite perks.',
    sqft: 720,
    bedrooms: 1,
    maxGuests: 4,
    style: 'Bonvoy Luxury Bridge',
    bonvoyBridge: {
      pointsPerNight: 72000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      elitePerks: ['Linked Titanium Upgrade', '4PM Late Checkout', '5th Night Free'],
      brand: 'Ritz-Carlton',
    },
    isHero: true,
  },
  {
    id: 'bonvoy-royal-hawaiian-waikiki',
    title: 'The Royal Hawaiian, a Luxury Collection Resort',
    vertical: 'hotel',
    ring: 2,
    destIndex: 1,
    price: 960,
    effectiveCost: 610,
    mandatoryLocalFee: 50,
    rating: 4.85,
    distanceToCenterMi: 0.4,
    basePriority: 2.08,
    goalTags: ['Anniversary', 'Culinary', 'Nightlife & Energy'],
    perkBadges: ['Bonvoy · 64k pts/nt', '5th Night Free', 'Linked Elite Breakfast'],
    summary: 'The famous Pink Palace on Waikiki Beach. Pairs well with a midweek club stay at Ko Olina.',
    sqft: 580,
    bedrooms: 1,
    maxGuests: 4,
    style: 'Bonvoy Heritage Bridge',
    bonvoyBridge: {
      pointsPerNight: 64000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      elitePerks: ['Platinum Daily Breakfast', 'Suite Night Awards', '5th Night Free'],
      brand: 'Luxury Collection',
    },
  },
  {
    id: 'bonvoy-westin-kierland-resort',
    title: 'The Westin Kierland Resort & Spa',
    vertical: 'hotel',
    ring: 2,
    destIndex: 2,
    price: 680,
    effectiveCost: 420,
    mandatoryLocalFee: 45,
    rating: 4.83,
    distanceToCenterMi: 2.1,
    basePriority: 2.04,
    goalTags: ['Wellness & Spa', 'Client Hosting', 'Family Bonding'],
    perkBadges: ['Bonvoy · 52k pts/nt', '5th Night Free', 'Linked Elite Lounge'],
    summary: 'Bonvoy resort right beside Westin Kierland Villas, so adding a weekend is easy.',
    sqft: 560,
    bedrooms: 1,
    maxGuests: 4,
    style: 'Bonvoy Sister Bridge',
    bonvoyBridge: {
      pointsPerNight: 52000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      elitePerks: ['Club Lounge Access', '4PM Late Checkout', '5th Night Free'],
      brand: 'Westin',
    },
  },
  {
    id: 'bonvoy-st-regis-deer-valley',
    title: 'The St. Regis Deer Valley',
    vertical: 'hotel',
    ring: 2,
    destIndex: 3,
    price: 1540,
    effectiveCost: 920,
    mandatoryLocalFee: 60,
    rating: 4.93,
    distanceToCenterMi: 1.4,
    basePriority: 2.14,
    goalTags: ['Anniversary', 'Culinary', 'Wellness & Spa'],
    perkBadges: ['Bonvoy · 88k pts/nt', '5th Night Free', 'Butler Service'],
    summary: 'Alpine hotel reached by funicular. Pairs well with a midweek stay at Marriott’s Mountainside in Park City.',
    sqft: 680,
    bedrooms: 1,
    maxGuests: 4,
    style: 'Bonvoy Luxury Bridge',
    bonvoyBridge: {
      pointsPerNight: 88000,
      fifthNightFreeEligible: true,
      eliteBreakfastIncluded: true,
      elitePerks: ['Butler Service', 'Titanium Breakfast', '5th Night Free'],
      brand: 'St. Regis',
    },
    isHero: true,
  },
];

const BONVOY_BRANDS = [
  'Ritz-Carlton',
  'St. Regis',
  'EDITION',
  'Luxury Collection',
  'W Hotels',
  'JW Marriott',
  'Westin',
];

function hydrateCuratedItem(seed: CuratedSeedInput, idx: number, rng: () => number): MosaicItem {
  const dest = DESTINATIONS[seed.destIndex % DESTINATIONS.length];
  const galleryUrls = buildGallery(seed.vertical, idx);
  const physics = buildTraitPhysics(seed.vertical, rng, true);
  const floorplan = buildFloorplan(seed.vertical, seed.title, seed.sqft, physics);
  const hotspots = buildHotspots(seed.vertical, physics);
  const gradients = GRADIENTS[seed.vertical];

  return {
    id: seed.id,
    title: seed.title,
    vertical: seed.vertical,
    ring: seed.ring,
    location: dest.location,
    region: dest.region,
    price: seed.price,
    effectiveCost: seed.effectiveCost,
    mandatoryLocalFee: seed.mandatoryLocalFee,
    rating: seed.rating,
    durationHours: dest.baseFlightHours,
    avgTempF: dest.avgTempF,
    distanceToCenterMi: seed.distanceToCenterMi,
    basePriority: seed.basePriority,
    goalTags: seed.goalTags,
    perkBadges: seed.perkBadges,
    summary: seed.summary,
    imageUrl: galleryUrls[0],
    galleryUrls,
    panoramaUrl: galleryUrls[galleryUrls.length - 1],
    fallbackGradient: gradients[idx % gradients.length],
    isHero: seed.isHero,
    dateFlexCurve: build14DayCurve(seed.price, rng),
    miniMap: buildMiniMap(dest, seed.distanceToCenterMi, rng),
    traitPhysics: physics,
    floorplan,
    hotspots,
    aboundVilla: seed.aboundVilla,
    bonvoyBridge: seed.bonvoyBridge,
    advisorBackstage: wrapBackstageOnly({
      commissionPercent: seed.vertical === 'cruise' ? 16 : seed.vertical === 'private_jet' ? 10 : 12,
      grossClientRate: seed.price,
      netRate: Math.round(seed.price * 0.86),
      agencyMarkup: Math.round(seed.price * 0.04),
      hostSplitPercent: 85,
      gdsBookingClass: seed.vertical === 'private_jet' ? 'F-CHARTER' : 'STARS-VIP',
      consortiumProgram: seed.ring <= 2 ? 'Marriott STARS & Luminous' : 'Virtuoso Preferred',
      clientConsortiumPerks: ['Daily Breakfast for 2', '$100 Resort Credit', 'VIP Upgrade Priority'],
      internalSupplierNotes: `Verified direct desk allocation for ${seed.title}.`,
    }),
    specs: {
      maxGuests: seed.maxGuests,
      bedrooms: seed.bedrooms,
      sqft: seed.sqft,
      vesselOrAircraft: seed.vesselOrAircraft,
      directFlight: dest.baseFlightHours <= 9.5,
      refundable: true,
      style: seed.style,
      conciergeName: 'Elena Vance, Oasis Desk',
      conciergePhone: '+1 (808) 555-0148',
      qrPassCode: `OAS-${seed.vertical.slice(0, 3).toUpperCase()}-${1000 + idx}`,
      localTaxiAddress: `${100 + idx * 7} ${dest.centerLabel} Way, ${dest.location}`,
      tiers: seed.aboundVilla
        ? [
            { id: 'v-studio', name: 'Studio Guestroom Villa', priceDelta: -580, perks: ['Kitchenette', 'Lanai'], remaining: 5 },
            { id: 'v-1br', name: '1BR Oceanview Villa', priceDelta: 0, perks: ['Full Kitchen', 'Washer/Dryer'], remaining: 3 },
            { id: 'v-2br', name: '2BR Lock-Off Residence', priceDelta: 920, perks: ['Dual Entry Lock-Off', '2 Full Baths'], remaining: 2 },
          ]
        : [
            { id: 't-std', name: `Signature ${seed.style}`, priceDelta: 0, perks: ['Daily Breakfast', 'Flexible Cancel'], remaining: 4 },
            { id: 't-vip', name: 'Penthouse / Reserve Upgrade', priceDelta: Math.round(seed.price * 0.28), perks: ['Private Transfer', 'Butler Service', '$150 Credit'], remaining: 2 },
          ],
    },
  };
}

const VERTICALS: Vertical[] = [
  'resort',
  'hotel',
  'cruise',
  'private_jet',
  'airbnb_cabin',
  'experience',
];

export function generateCatalog(totalCount = 648, seed = 20260401): MosaicItem[] {
  const rng = mulberry32(seed);
  const items: MosaicItem[] = [];

  for (let i = 0; i < CURATED_SEEDS.length && items.length < totalCount; i++) {
    items.push(hydrateCuratedItem(CURATED_SEEDS[i], i, rng));
  }

  // Add 14 more Ring 2 Bonvoy Sister Bridges across destinations (18 Ring 2 total)
  for (let b = 0; b < 14 && items.length < totalCount; b++) {
    const dest = DESTINATIONS[(b + 4) % DESTINATIONS.length];
    const brand = BONVOY_BRANDS[b % BONVOY_BRANDS.length];
    const price = Math.round((460 + rng() * 980) / 10) * 10;
    const effectiveCost = Math.round((price * (0.58 + rng() * 0.16)) / 10) * 10;
    const pts = Math.round((44000 + rng() * 48000) / 1000) * 1000;
    const distMi = Number((0.3 + rng() * 3.8).toFixed(1));
    const idx = items.length;
    const galleryUrls = buildGallery('hotel', idx);
    const physics = buildTraitPhysics('hotel', rng, b % 2 === 0);
    const title = `${brand} ${dest.centerLabel}`;
    const sqft = Math.round(520 + rng() * 380);

    items.push({
      id: `bonvoy-bridge-${b + 1}`,
      title,
      vertical: 'hotel',
      ring: 2,
      location: dest.location,
      region: dest.region,
      price,
      effectiveCost,
      mandatoryLocalFee: Math.round(25 + rng() * 35),
      rating: Number((4.62 + rng() * 0.34).toFixed(2)),
      durationHours: Number(Math.max(1.5, dest.baseFlightHours + (rng() - 0.5) * 1.4).toFixed(1)),
      avgTempF: Math.round(dest.avgTempF + (rng() - 0.5) * 6),
      distanceToCenterMi: distMi,
      basePriority: Number((1.45 + rng() * 0.65).toFixed(3)),
      goalTags: [ALL_GOALS[b % ALL_GOALS.length], ALL_GOALS[(b + 3) % ALL_GOALS.length]],
      perkBadges: [`Bonvoy · ${Math.round(pts / 1000)}k pts/nt`, '5th Night Free', 'Linked Elite Perks'],
      summary: `Marriott Bonvoy hotel near ${dest.centerLabel}. The fifth night is free with points, and your elite status counts.`,
      imageUrl: galleryUrls[0],
      galleryUrls,
      panoramaUrl: galleryUrls[galleryUrls.length - 1],
      fallbackGradient: GRADIENTS.hotel[idx % GRADIENTS.hotel.length],
      dateFlexCurve: build14DayCurve(price, rng),
      miniMap: buildMiniMap(dest, distMi, rng),
      traitPhysics: physics,
      floorplan: buildFloorplan('hotel', title, sqft, physics),
      hotspots: buildHotspots('hotel', physics),
      bonvoyBridge: {
        pointsPerNight: pts,
        fifthNightFreeEligible: true,
        eliteBreakfastIncluded: true,
        elitePerks: ['5th Night Free', '4PM Late Checkout', 'Linked Elite Breakfast'],
        brand,
      },
      advisorBackstage: wrapBackstageOnly({
        commissionPercent: 11,
        grossClientRate: price,
        netRate: Math.round(price * 0.87),
        agencyMarkup: Math.round(price * 0.03),
        hostSplitPercent: 80,
        gdsBookingClass: 'LUMINOUS',
        consortiumProgram: 'Marriott STARS & Luminous',
        clientConsortiumPerks: ['Daily Breakfast', '$100 Credit', 'Room Upgrade'],
        internalSupplierNotes: `Bonvoy Bridge allocation #${b + 1}`,
      }),
      specs: {
        maxGuests: 4,
        bedrooms: 1,
        sqft,
        directFlight: dest.baseFlightHours <= 9.5,
        refundable: true,
        style: 'Bonvoy Sister Bridge',
        conciergeName: 'Noelani Park, Bonvoy Desk',
        conciergePhone: '+1 (800) 555-0192',
        qrPassCode: `OAS-BNV-${2000 + b}`,
        localTaxiAddress: `${200 + b * 11} ${dest.centerLabel} Blvd, ${dest.location}`,
        tiers: [
          { id: 'b-king', name: 'Deluxe King Suite', priceDelta: 0, perks: ['Elite Upgrade', 'Late Checkout'], remaining: 6 },
          { id: 'b-club', name: 'Club Lounge Floor', priceDelta: Math.round(price * 0.25), perks: ['Lounge Dining', 'Private Check-In'], remaining: 3 },
        ],
      },
    });
  }

  // Fill remaining items across all 6 verticals in Ring 3 Open Market
  while (items.length < totalCount) {
    const idx = items.length;
    const vertical = VERTICALS[idx % VERTICALS.length];
    const dest = DESTINATIONS[Math.floor(rng() * DESTINATIONS.length)];
    const adjs = ADJECTIVES[vertical];
    const nouns = NOUNS[vertical];
    const adj = adjs[Math.floor(rng() * adjs.length)];
    const noun = nouns[Math.floor(rng() * nouns.length)];
    const suffix = Math.floor(idx / VERTICALS.length) + 1;
    const title = `${adj} ${noun} · ${dest.centerLabel.split(' ')[0]} #${suffix}`;

    const basePriceByVertical: Record<Vertical, [number, number]> = {
      resort: [420, 2900],
      hotel: [240, 1850],
      cruise: [1100, 6200],
      private_jet: [6400, 24000],
      airbnb_cabin: [260, 1450],
      experience: [140, 1150],
    };
    const [pMin, pMax] = basePriceByVertical[vertical];
    const price = Math.round((pMin + rng() * (pMax - pMin)) / 10) * 10;
    const perkDiscount = 0.06 + rng() * 0.24;
    const effectiveCost = Math.max(95, Math.round((price * (1 - perkDiscount)) / 10) * 10);
    const mandatoryLocalFee = vertical === 'airbnb_cabin' || vertical === 'experience' ? 0 : Math.round(rng() * 58);
    const rating = Number((4.18 + rng() * 0.8).toFixed(2));
    const durationHours = Number(Math.max(1.2, dest.baseFlightHours + (rng() - 0.5) * 2.4).toFixed(1));
    const avgTempF = Math.round(dest.avgTempF + (rng() - 0.5) * 10);
    const distanceToCenterMi = Number((0.1 + rng() * 9.5).toFixed(1));
    const sqft =
      vertical === 'airbnb_cabin'
        ? Math.round(1200 + rng() * 1800)
        : vertical === 'private_jet'
          ? Math.round(280 + rng() * 210)
          : Math.round(420 + rng() * 1100);
    const bedrooms = vertical === 'airbnb_cabin' ? Math.floor(2 + rng() * 3) : vertical === 'resort' ? Math.floor(1 + rng() * 2) : 1;
    const maxGuests = vertical === 'private_jet' ? Math.floor(8 + rng() * 7) : Math.max(2, bedrooms * 2 + Math.floor(rng() * 3));
    // Verticals repeat every 6 items, so step photos once per round; stepping per item gave every resort one photo.
    const galleryUrls = buildGallery(vertical, Math.floor(idx / VERTICALS.length));
    const physics = buildTraitPhysics(vertical, rng, false);
    const g1 = ALL_GOALS[Math.floor(rng() * ALL_GOALS.length)];
    const g2 = ALL_GOALS[(ALL_GOALS.indexOf(g1) + 2) % ALL_GOALS.length];
    const pk1 = PERK_POOL[Math.floor(rng() * PERK_POOL.length)];
    const pk2 = PERK_POOL[(PERK_POOL.indexOf(pk1) + 3) % PERK_POOL.length];

    items.push({
      id: `item-${vertical}-${idx + 1}`,
      title,
      vertical,
      ring: 3,
      location: dest.location,
      region: dest.region,
      price,
      effectiveCost,
      mandatoryLocalFee,
      rating,
      durationHours,
      avgTempF,
      distanceToCenterMi,
      basePriority: Number((0.85 + rng() * 1.35).toFixed(3)),
      goalTags: [g1, g2],
      perkBadges: [pk1, pk2],
      summary: `Curated ${vertical.replace('_', ' ')} near ${dest.centerLabel} in ${dest.location} with checked access details and all fees shown.`,
      imageUrl: galleryUrls[0],
      galleryUrls,
      panoramaUrl: galleryUrls[galleryUrls.length - 1],
      fallbackGradient: GRADIENTS[vertical][idx % GRADIENTS[vertical].length],
      dateFlexCurve: build14DayCurve(price, rng),
      miniMap: buildMiniMap(dest, distanceToCenterMi, rng),
      traitPhysics: physics,
      floorplan: buildFloorplan(vertical, title, sqft, physics),
      hotspots: buildHotspots(vertical, physics),
      specs: {
        maxGuests,
        bedrooms,
        sqft,
        vesselOrAircraft: vertical === 'private_jet' ? adj : vertical === 'cruise' ? `M/S ${adj}` : undefined,
        directFlight: durationHours <= 8.5 || rng() > 0.45,
        refundable: rng() > 0.25,
        style: `${adj} ${noun.split(' ')[0]}`,
        conciergeName: 'Oasis Travel Concierge',
        conciergePhone: '+1 (415) 555-0199',
        qrPassCode: `OAS-${vertical.slice(0, 3).toUpperCase()}-${3000 + idx}`,
        localTaxiAddress: `${40 + (idx % 400)} ${dest.centerLabel} Rd, ${dest.location}`,
        tiers: [
          { id: 't-base', name: 'Standard Curated Rate', priceDelta: 0, perks: [pk1], remaining: Math.floor(2 + rng() * 7) },
          { id: 't-plus', name: 'Signature Premier Tier', priceDelta: Math.round(price * 0.22), perks: [pk1, pk2, 'Priority Check-In'], remaining: Math.floor(1 + rng() * 3) },
        ],
      },
    });
  }

  return items;
}

export const CATALOG_ITEMS: readonly MosaicItem[] = generateCatalog(648, 20260401);
