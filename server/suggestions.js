// Database of popular areas and apartments in Malaysia (Klang Valley, Johor, Penang)
const locations = [
  // Major Areas
  { name: 'Mont Kiara', slug: 'mont-kiara' },
  { name: 'Cyberjaya', slug: 'cyberjaya' },
  { name: 'Sentul', slug: 'sentul' },
  { name: 'Bangsar', slug: 'bangsar' },
  { name: 'Bangsar South', slug: 'bangsar-south' },
  { name: 'Kuala Lumpur', slug: 'kuala-lumpur' },
  { name: 'Petaling Jaya', slug: 'petaling-jaya' },
  { name: 'Cheras', slug: 'cheras' },
  { name: 'Setapak', slug: 'setapak' },
  { name: 'Puchong', slug: 'puchong' },
  { name: 'Subang Jaya', slug: 'subang-jaya' },
  { name: 'Damansara', slug: 'damansara' },
  { name: 'Damansara Heights', slug: 'damansara-heights' },
  { name: 'Segambut', slug: 'segambut' },
  { name: 'Kepong', slug: 'kepong' },
  { name: 'Ampang', slug: 'ampang' },
  { name: 'Kajang', slug: 'kajang' },
  { name: 'Klang', slug: 'klang' },
  { name: 'Shah Alam', slug: 'shah-alam' },
  { name: 'Johor Bahru', slug: 'johor-bahru' },
  { name: 'Penang', slug: 'penang' },
  { name: 'Bukit Jalil', slug: 'bukit-jalil' },
  { name: 'Sri Petaling', slug: 'sri-petaling' },
  { name: 'Wangsa Maju', slug: 'wangsa-maju' },
  { name: 'Brickfields', slug: 'brickfields' },
  { name: 'Old Klang Road', slug: 'old-klang-road' },
  { name: 'Bandar Sunway', slug: 'bandar-sunway' },
  { name: 'Ara Damansara', slug: 'ara-damansara' },
  { name: 'Kota Damansara', slug: 'kota-damansara' },
  { name: 'Mutiara Damansara', slug: 'mutiara-damansara' },
  { name: 'Bandar Utama', slug: 'bandar-utama' },
  { name: 'Taman Tun Dr Ismail (TTDI)', slug: 'taman-tun-dr-ismail' },

  // Mont Kiara Specific & Condos
  { name: 'Mont Kiara Aman', slug: 'mont-kiara-aman' },
  { name: 'Mont Kiara Bayu', slug: 'mont-kiara-bayu' },
  { name: 'Mont Kiara Banyan', slug: 'mont-kiara-banyan' },
  { name: 'Mont Kiara Pines', slug: 'mont-kiara-pines' },
  { name: 'Mont Kiara Sophia', slug: 'mont-kiara-sophia' },
  { name: 'Mont Kiara Palma', slug: 'mont-kiara-palma' },
  { name: 'Laman Suria, Mont Kiara', slug: 'laman-suria-mont-kiara' },
  { name: 'Kiara Designer Suites', slug: 'kiara-designer-suites' },
  { name: 'Kiara Ville', slug: 'kiara-ville' },

  // Sentul & Segambut & Setapak Condos
  { name: 'Maxim Citylights, Sentul', slug: 'maxim-citylights-sentul' },
  { name: 'Sentul Point Suite Apartments', slug: 'sentul-point-suite-apartments' },
  { name: 'Riana Dutamas Savio', slug: 'riana-dutamas-savio' },
  { name: 'The ERA, Segambut', slug: 'the-era-segambut' },
  { name: 'Savvy Riana Dutamas 2', slug: 'savvy-riana-dutamas-2' },
  { name: 'Duta Park Residences', slug: 'duta-park-residences' },
  { name: 'Ascenda Residence, Setapak', slug: 'ascenda-residence-setapak' }
];

function getSuggestions(query) {
  if (!query) return [];
  const normalized = query.toLowerCase().trim();
  return locations.filter(loc => loc.name.toLowerCase().includes(normalized)).slice(0, 10);
}

// Convert a free-text name to a Speedhome slug
function nameToSlug(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '') // remove special characters
    .replace(/\s+/g, '-')          // replace spaces with hyphens
    .replace(/-+/g, '-')          // replace duplicate hyphens
    .replace(/(^-|-$)/g, '');     // trim leading/trailing hyphens
}

module.exports = {
  getSuggestions,
  nameToSlug,
  locations
};
