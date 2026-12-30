import Category from '../models/categories.js';
import Product from '../models/Product.js';
import Banner from '../models/Banner.js';
import { cacheDelete } from './cache.js';
import { CATEGORIES_CACHE_KEY } from '../routes/Category.js';

export const STARTER_CATEGORIES = [
  {
    name: 'Car Audio & Security',
    subcategories: [
      { name: 'Car Stereos & Receivers', brands: ['Pioneer', 'Sony', 'Kenwood', 'JVC', 'Nakamoto'] },
      { name: 'Car Speakers & Subwoofers', brands: ['Pioneer', 'JBL', 'Sony', 'Kenwood', 'Alpine'] },
      { name: 'Equalizers & Amplifiers', brands: ['Pioneer', 'Sony', 'JBL', 'Nakamoto', 'Kenwood'] },
      { name: 'Dash Cams & Reverse Cameras', brands: ['70mai', 'Hikvision', 'Pioneer', 'Nakamoto'] },
    ],
  },
  {
    name: 'Televisions & Home Theatre',
    subcategories: [
      { name: 'Smart 4K TVs', brands: ['Samsung', 'LG', 'Hisense', 'TCL', 'Vision Plus', 'Vitron'] },
      { name: 'Soundbars & Home Theatres', brands: ['Sony', 'JBL', 'Samsung', 'LG', 'Von'] },
      { name: 'TV Mounts & Accessories', brands: ['Generic', 'Vision Plus', 'Tronic'] },
    ],
  },
  {
    name: 'Smartphones & Tablets',
    subcategories: [
      { name: 'Smartphones', brands: ['Samsung', 'Apple', 'Xiaomi', 'Tecno', 'Infinix'] },
      { name: 'Tablets', brands: ['Samsung', 'Apple', 'Lenovo', 'Xiaomi'] },
      { name: 'Chargers & Power Banks', brands: ['Anker', 'Oraimo', 'Samsung', 'Apple'] },
    ],
  },
  {
    name: 'Networking & Smart Home',
    subcategories: [
      { name: 'Wi-Fi Routers & Mesh', brands: ['Tenda', 'TP-Link', 'D-Link', 'Mercusys'] },
      { name: '4G/5G MiFi & Modems', brands: ['Tenda', 'TP-Link', 'Huawei'] },
      { name: 'CCTV & Security Cameras', brands: ['Hikvision', 'Ezviz', 'TP-Link'] },
    ],
  },
  {
    name: 'Power & Solar Backup',
    subcategories: [
      { name: 'Inverters & UPS', brands: ['APC', 'Luminous', 'Mercury'] },
      { name: 'Surge Protectors & Stabilizers', brands: ['Sollatek', 'Tronic', 'APC'] },
    ],
  },
  {
    name: 'Computing & Accessories',
    subcategories: [
      { name: 'Laptops', brands: ['HP', 'Lenovo', 'Dell', 'Apple'] },
      { name: 'Monitors', brands: ['Dell', 'HP', 'Samsung', 'LG'] },
      { name: 'Keyboards, Mice & Hubs', brands: ['Logitech', 'Anker', 'HP'] },
    ],
  },
];

export const STARTER_BANNERS = [
  {
    title: 'Upgrade Your Drive with Genuine Car Audio',
    subtitle: 'Pioneer, Sony & JBL — Same-Day Nairobi Installation',
    description: 'Shop authentic CarPlay stereos, 4-way speakers, and graphic equalizers backed by official Electromart digital warranty.',
    imageUrl: '/uploads/DMH-Z6350BT.jpg',
    buttonText: 'Shop Car Audio',
    buttonLink: '/shop?category=Car%20Audio%20%26%20Security',
    type: 'hero',
  },
  {
    title: 'Fast, Reliable Home & Office Wi-Fi',
    subtitle: 'Tenda & TP-Link Dual-Band Routers in Stock',
    description: 'Eliminate dead zones with high-gain Wi-Fi routers and nationwide courier delivery across Kenya.',
    imageUrl: '/uploads/tenda.jpg',
    buttonText: 'Browse Networking',
    buttonLink: '/shop?category=Networking%20%26%20Smart%20Home',
    type: 'hero',
  },
];

export const STARTER_PRODUCTS = [
  {
    sku: 'PIO-DMH-Z6350BT',
    name: 'Pioneer DMH-Z6350BT 6.8" CarPlay & Android Auto Receiver',
    mainCategory: 'Car Audio & Security',
    subcategory: 'Car Stereos & Receivers',
    brand: 'Pioneer',
    price: 46500,
    stock: 12,
    inStock: true,
    condition: 'new',
    warrantyMonths: 24,
    installationFee: 2500,
    isPopular: true,
    bestChoice: true,
    seasonalOffer: false,
    photoUrls: ['/uploads/DMH-Z6350BT.jpg'],
    features: '6.8-inch capacitive touchscreen\nApple CarPlay & Android Auto\nBuilt-in Bluetooth & reverse camera input\n13-band graphic EQ & WebLink',
    description: 'Flagship Pioneer short-chassis double-DIN multimedia receiver designed for seamless smartphone mirroring, crystal-clear audio tuning, and reverse camera integration.',
    whatsInTheBox: ['Pioneer DMH-Z6350BT Head Unit', 'Wiring Harness', 'External Bluetooth Mic', 'USB Extension Cable', 'Warranty Card'],
    specs: {
      'Screen Size': '6.8" Capacitive WVGA',
      Connectivity: 'Apple CarPlay, Android Auto, Bluetooth, USB',
      'Audio Output': '50W x 4 MOSFET',
      'Pre-Outs': '3 x 4V RCA Pre-Outs',
    },
  },
  {
    sku: 'PIO-MVH-S215BT',
    name: 'Pioneer Single-DIN Bluetooth & USB Car Stereo',
    mainCategory: 'Car Audio & Security',
    subcategory: 'Car Stereos & Receivers',
    brand: 'Pioneer',
    price: 11500,
    stock: 20,
    inStock: true,
    condition: 'new',
    warrantyMonths: 12,
    installationFee: 1500,
    isPopular: true,
    seasonalOffer: true,
    bestChoice: false,
    photoUrls: ['/uploads/Pioneer%20Radio.jpg'],
    features: 'Hands-free Bluetooth calling & audio streaming\nFront USB & AUX input\nDetachable anti-theft faceplate\n50W x 4 MOSFET amplifier',
    description: 'Reliable single-DIN Pioneer car radio built for everyday Kenyan commutes with crisp bass boost, quick USB playback, and clear Bluetooth calls.',
    whatsInTheBox: ['Pioneer Single-DIN Unit', 'Mounting Cage', 'Power Harness', 'User Manual'],
    specs: {
      Format: 'Single-DIN',
      Connectivity: 'Bluetooth, Front USB, AUX',
      'Audio Output': '50W x 4 MOSFET',
    },
  },
  {
    sku: 'EM-EQ-6500',
    name: 'EQ-6500 7-Band Parametric Car Audio Equalizer',
    mainCategory: 'Car Audio & Security',
    subcategory: 'Equalizers & Amplifiers',
    brand: 'Nakamoto',
    price: 5800,
    stock: 18,
    inStock: true,
    condition: 'new',
    warrantyMonths: 12,
    installationFee: 1200,
    isPopular: true,
    bestChoice: false,
    seasonalOffer: true,
    photoUrls: ['/uploads/EQ-6500.jpg'],
    features: '7-band rotary tone control\nDedicated subwoofer level & crossover control\nFront, rear & sub RCA outputs\nBlue/Red night illumination',
    description: 'Precision 7-band car graphic equalizer with dedicated subwoofer gain and frequency controls to bring punchy lows and crisp vocals to any vehicle sound system.',
    whatsInTheBox: ['EQ-6500 Equalizer', 'Mounting Brackets', 'Power Connector'],
    specs: {
      Bands: '7-Band Graphic EQ',
      'Subwoofer Control': 'Independent Level & Frequency',
      'Max Output Voltage': '7V RMS',
    },
  },
  {
    sku: 'PIO-TS-6900PRO',
    name: 'Pioneer TS-6900 6x9" 4-Way Coaxial Car Speakers (Pair)',
    mainCategory: 'Car Audio & Security',
    subcategory: 'Car Speakers & Subwoofers',
    brand: 'Pioneer',
    price: 9200,
    stock: 25,
    inStock: true,
    condition: 'new',
    warrantyMonths: 12,
    installationFee: 1500,
    isPopular: true,
    bestChoice: true,
    seasonalOffer: false,
    photoUrls: ['/uploads/TS-6900.webp'],
    features: '600W Max / 100W RMS power handling\n4-way coaxial sound reproduction\nIMPP composite cone woofer\nIncludes protective grilles & wiring',
    description: 'High-power 6x9-inch Pioneer 4-way car speakers delivering deep midrange punch and clear highs with or without an external amplifier.',
    whatsInTheBox: ['2 x 6x9" Speakers', '2 x Speaker Grilles', 'Mounting Screws & Cables'],
    specs: {
      Size: '6 x 9 inches',
      'Peak Power': '600W Max',
      'RMS Power': '100W RMS',
      Impedance: '4 Ohms',
    },
  },
  {
    sku: 'EM-SP69-COAX',
    name: 'SP69 6x9" Heavy-Duty Coaxial Door & Parcel Shelf Speakers',
    mainCategory: 'Car Audio & Security',
    subcategory: 'Car Speakers & Subwoofers',
    brand: 'JBL',
    price: 7500,
    stock: 15,
    inStock: true,
    condition: 'new',
    warrantyMonths: 12,
    installationFee: 1500,
    isPopular: false,
    bestChoice: false,
    seasonalOffer: true,
    photoUrls: ['/uploads/SP69.png'],
    features: 'High-sensitivity 6x9" coaxial design\nBalanced dome tweeter for clear vocals\nDrop-in fit for most saloon & SUV mounts',
    description: 'Affordable upgrade speakers engineered to outperform factory door and rear-deck speakers with clean vocal detail and durable surround suspension.',
    whatsInTheBox: ['2 x SP69 Speakers', 'Mounting Hardware'],
    specs: {
      Size: '6 x 9 inches',
      Impedance: '4 Ohms',
    },
  },
  {
    sku: 'TEN-AC1200-WIFI',
    name: 'Tenda AC1200 Dual-Band High-Gain Wi-Fi Router',
    mainCategory: 'Networking & Smart Home',
    subcategory: 'Wi-Fi Routers & Mesh',
    brand: 'Tenda',
    price: 4200,
    stock: 30,
    inStock: true,
    condition: 'new',
    warrantyMonths: 12,
    installationFee: 0,
    isPopular: true,
    bestChoice: true,
    seasonalOffer: false,
    photoUrls: ['/uploads/tenda.jpg'],
    features: 'Dual-band 2.4GHz & 5GHz up to 1167 Mbps\n4 x 6dBi high-gain antennas for wall penetration\nCompatible with Safaricom Home Fibre, Zuku & Faiba\nMobile app setup & parental controls',
    description: 'High-coverage Tenda AC1200 dual-band wireless router ideal for Kenyan apartments, home offices, and streaming 4K smart TVs without buffering.',
    whatsInTheBox: ['Tenda AC1200 Router', 'Power Adapter', 'Ethernet Patch Cable', 'Quick Install Guide'],
    specs: {
      'Wi-Fi Speed': 'AC1200 (300Mbps 2.4GHz + 867Mbps 5GHz)',
      Antennas: '4 x 6dBi External Antennas',
      Ports: '1 WAN + 3 LAN Ports',
    },
  },
];

export const seedStarterCatalog = async ({
  includeProducts = true,
  includeBanners = true,
} = {}) => {
  let categoriesCreated = 0;
  let categoriesUpdated = 0;
  let productsCreated = 0;
  let bannersCreated = 0;

  for (const catDef of STARTER_CATEGORIES) {
    const existing = await Category.findOne({ name: catDef.name });
    if (!existing) {
      const cat = new Category({
        name: catDef.name,
        subcategories: catDef.subcategories,
      });
      await cat.save();
      categoriesCreated += 1;
    } else {
      let modified = false;
      for (const subDef of catDef.subcategories) {
        const sub = existing.subcategories.find((s) => s.name === subDef.name);
        if (!sub) {
          existing.subcategories.push({ name: subDef.name, brands: [...subDef.brands] });
          modified = true;
        } else {
          for (const b of subDef.brands) {
            if (!sub.brands.includes(b)) {
              sub.brands.push(b);
              modified = true;
            }
          }
        }
      }
      if (modified) {
        await existing.save();
        categoriesUpdated += 1;
      }
    }
  }

  await cacheDelete(CATEGORIES_CACHE_KEY);

  if (includeBanners) {
    for (const bannerDef of STARTER_BANNERS) {
      const existingBanner = await Banner.findOne({ title: bannerDef.title });
      if (!existingBanner) {
        const banner = new Banner(bannerDef);
        await banner.save();
        bannersCreated += 1;
      }
    }
  }

  if (includeProducts) {
    for (const prodDef of STARTER_PRODUCTS) {
      const existingProd = await Product.findOne({
        $or: [{ sku: prodDef.sku }, { name: prodDef.name }],
      });
      if (!existingProd) {
        const product = new Product({
          ...prodDef,
          isSeasonal: Boolean(prodDef.seasonalOffer),
        });
        await product.save();
        productsCreated += 1;
      }
    }
  }

  return {
    categoriesCreated,
    categoriesUpdated,
    productsCreated,
    bannersCreated,
  };
};
