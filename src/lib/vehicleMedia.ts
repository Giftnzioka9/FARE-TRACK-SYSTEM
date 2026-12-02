import busCbdElectricImg from '../assets/images/bus_cbd_electric_1796225726819.jpg';
import busHighwaySunsetImg from '../assets/images/bus_highway_sunset_1796225724774.jpg';
import busNairobiArchImg from '../assets/images/bus_nairobi_arch_1796225725029.jpg';
import matatuDawnImg from '../assets/images/matatu_transit_dawn_1796214180420.jpg';
import nairobiCbdPanoramaImg from '../assets/images/nairobi_cbd_panorama_1796225726909.jpg';
import nairobiSkylineParkImg from '../assets/images/nairobi_skyline_park_1796225726958.jpg';
import { BLUEPRINT_LIMITS } from './validation';

export const NAIROBI_SKYLINE_HERO = nairobiSkylineParkImg;
export const NAIROBI_CBD_BANNER = nairobiCbdPanoramaImg;

export const BUS_MEDIA = {
  nairobiArch: busNairobiArchImg,
  highwaySunset: busHighwaySunsetImg,
  cbdElectric: busCbdElectricImg,
  matatuDawn: matatuDawnImg,
} as const;

export interface VehicleMedia {
  src: string;
  alt: string;
  caption: string;
}

export const VEHICLE_PHOTO_PRESETS = [
  {
    key: 'preset:nairobi-arch',
    label: 'City Electric',
    src: busNairobiArchImg,
    alt: 'White and green electric transit bus passing under the Welcome to Nairobi City archway',
  },
  {
    key: 'preset:highway-sunset',
    label: 'Sunset Coach',
    src: busHighwaySunsetImg,
    alt: 'Express highway transit coach cruising along dual carriageway at sunrise',
  },
  {
    key: 'preset:cbd-electric',
    label: 'CBD Electric',
    src: busCbdElectricImg,
    alt: 'White and emerald electric city bus parked against Nairobi CBD skyline',
  },
  {
    key: 'preset:matatu-dawn',
    label: 'Commuter Van',
    src: matatuDawnImg,
    alt: 'Kenyan commuter matatu operating on Nairobi morning corridor',
  },
] as const;

const FLEET_ROTATION: VehicleMedia[] = [
  {
    src: busNairobiArchImg,
    alt: 'White and green electric transit bus passing under the Welcome to Nairobi City archway',
    caption: 'Nairobi Expressway Electric',
  },
  {
    src: busHighwaySunsetImg,
    alt: 'Express highway transit coach cruising along dual carriageway at sunrise',
    caption: 'Highway Sunset Coach',
  },
  {
    src: busCbdElectricImg,
    alt: 'White and emerald electric city bus parked against Nairobi CBD skyline',
    caption: 'CBD Electric Fleet',
  },
  {
    src: matatuDawnImg,
    alt: 'Kenyan commuter matatu operating on Nairobi morning corridor',
    caption: 'Commuter Shuttle',
  },
];

function hashPlate(plate: string): number {
  let hash = 0;
  for (let i = 0; i < plate.length; i++) {
    hash = (hash * 31 + plate.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getVehicleMedia(
  vehicle: {
    plateNumber?: string;
    nickname?: string;
    routeName?: string;
    capacity?: number;
    photoUrl?: string;
  },
  fallbackIndex = 0
): VehicleMedia | null {
  const customPhoto = (vehicle.photoUrl || '').trim();
  if (customPhoto === 'none') {
    return null;
  }
  if (customPhoto) {
    const preset = VEHICLE_PHOTO_PRESETS.find((p) => p.key === customPhoto);
    if (preset) {
      return {
        src: preset.src,
        alt: preset.alt,
        caption: vehicle.nickname || preset.label,
      };
    }
    if (customPhoto.startsWith('data:image/') || customPhoto.startsWith('https://')) {
      return {
        src: customPhoto,
        alt: `${vehicle.plateNumber || 'Matatu'} ${vehicle.nickname || ''}`.trim(),
        caption: vehicle.nickname || 'Matatu Photo',
      };
    }
  }

  const plate = (vehicle.plateNumber || '').toUpperCase().trim();
  const nick = (vehicle.nickname || '').toLowerCase();
  const route = (vehicle.routeName || '').toLowerCase();
  const cap = Number(vehicle.capacity) || 0;

  if (
    plate === 'KDN 604E' ||
    nick.includes('city electric') ||
    nick.includes('arch') ||
    route.includes('expressway')
  ) {
    return FLEET_ROTATION[0];
  }

  if (
    plate === 'KDP 218H' ||
    nick.includes('sunset') ||
    nick.includes('coach') ||
    route.includes('kikuyu') ||
    cap >= 40
  ) {
    return FLEET_ROTATION[1];
  }

  if (
    plate === 'KDN 889T' ||
    nick.includes('metro green') ||
    route.includes('komarock') ||
    nick.includes('cbd')
  ) {
    return FLEET_ROTATION[2];
  }

  if (plate === 'KDL 915M' || nick.includes('thika')) {
    return FLEET_ROTATION[0];
  }

  if (plate === 'KDJ 308X' || nick.includes('rongai')) {
    return FLEET_ROTATION[2];
  }

  if (plate === 'KDM 482Q' || plate === 'KDK 774P') {
    return FLEET_ROTATION[3];
  }

  const idx = plate ? hashPlate(plate) % FLEET_ROTATION.length : fallbackIndex % FLEET_ROTATION.length;
  return FLEET_ROTATION[idx];
}

export async function compressVehiclePhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const maxW = 360;
    const maxH = 240;
    const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const qualities = [0.76, 0.64, 0.52, 0.4];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= BLUEPRINT_LIMITS.photoUrlMax) {
        return dataUrl;
      }
    }

    throw new Error('Selected picture is too large even after compression. Try another image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const FEATURED_SHOWCASE_IMAGES = [
  {
    plateNumber: 'KDN 604E',
    title: 'Nairobi City Electric',
    route: 'Expressway · 33-Seater',
    src: busNairobiArchImg,
    alt: 'White and emerald electric city bus passing Welcome to Nairobi City archway',
  },
  {
    plateNumber: 'KDP 218H',
    title: 'Safari Sunset Coach',
    route: 'Highway Express · 45-Seater',
    src: busHighwaySunsetImg,
    alt: 'Express coach cruising along highway at sunrise',
  },
  {
    plateNumber: 'KDN 889T',
    title: 'Metro Green Electric',
    route: 'CBD Corridor · 33-Seater',
    src: busCbdElectricImg,
    alt: 'Nairobi Electric Fleet city bus in downtown CBD',
  },
] as const;
