
export interface IndustryDefinition {
  id: string;
  name: string;
  category: string;
  aliases: string[];
  discovery: {
    osm: string[];
    web: string[];
  };
}

export const INDUSTRIES: IndustryDefinition[] = [
  // E-commerce and retail
  { id: "online-stores", name: "Online Stores", category: "E-commerce and Retail", aliases: ["ecommerce", "e-commerce", "online shop", "online business", "online retailer"], discovery: { osm: [], web: ["online stores", "online retailers", "ecommerce brands"] } },
  { id: "fashion", name: "Fashion and Clothing", category: "E-commerce and Retail", aliases: ["fashion", "clothing", "apparel", "fashion stores"], discovery: { osm: ['["shop"="clothes"]'], web: ["fashion brands", "clothing stores"] } },
  { id: "beauty-retail", name: "Beauty and Cosmetics", category: "E-commerce and Retail", aliases: ["beauty", "cosmetics", "skincare", "makeup"], discovery: { osm: ['["shop"="beauty"]', '["shop"="cosmetics"]'], web: ["beauty brands", "cosmetics stores"] } },
  { id: "electronics", name: "Electronics", category: "E-commerce and Retail", aliases: ["electronics", "gadgets", "electronic stores"], discovery: { osm: ['["shop"="electronics"]'], web: ["electronics retailers"] } },
  { id: "wholesale", name: "Wholesale and Distribution", category: "E-commerce and Retail", aliases: ["wholesale", "distributors", "distribution"], discovery: { osm: ['["shop"="wholesale"]'], web: ["wholesale companies", "product distributors"] } },

  // Healthcare
  { id: "hospitals", name: "Hospitals and Clinics", category: "Healthcare and Medical", aliases: ["hospital", "hospitals", "clinic", "clinics", "medical centres"], discovery: { osm: ['["amenity"="hospital"]', '["amenity"="clinic"]'], web: ["hospitals", "medical clinics"] } },
  { id: "dentists", name: "Dental Practices", category: "Healthcare and Medical", aliases: ["dentist", "dentists", "dental clinics"], discovery: { osm: ['["healthcare"="dentist"]'], web: ["dental practices", "dentists"] } },
  { id: "pharmacies", name: "Pharmacies", category: "Healthcare and Medical", aliases: ["pharmacy", "pharmacies", "chemist"], discovery: { osm: ['["amenity"="pharmacy"]'], web: ["pharmacies"] } },
  { id: "laboratories", name: "Medical Laboratories", category: "Healthcare and Medical", aliases: ["laboratory", "laboratories", "medical lab", "diagnostic centre"], discovery: { osm: ['["healthcare"="laboratory"]'], web: ["medical laboratories", "diagnostic centres"] } },
  { id: "physiotherapy", name: "Physiotherapy", category: "Healthcare and Medical", aliases: ["physiotherapy", "physical therapy"], discovery: { osm: ['["healthcare"="physiotherapist"]'], web: ["physiotherapy practices"] } },
  { id: "veterinary", name: "Veterinary Practices", category: "Healthcare and Medical", aliases: ["veterinary", "veterinarian", "vet", "animal hospital"], discovery: { osm: ['["amenity"="veterinary"]'], web: ["veterinary practices"] } },
  { id: "opticians", name: "Opticians and Eye Clinics", category: "Healthcare and Medical", aliases: ["optician", "opticians", "eye clinic", "optometrist"], discovery: { osm: ['["shop"="optician"]'], web: ["opticians", "eye clinics"] } },

  // Business services
  { id: "cleaning", name: "Cleaning Services", category: "Business Services", aliases: ["cleaning", "cleaning service", "cleaning services", "cleaning company", "janitorial"], discovery: { osm: ['["office"="cleaning"]', '["craft"="cleaning"]'], web: ["commercial cleaning companies", "residential cleaning services"] } },
  { id: "accounting", name: "Accounting and Bookkeeping", category: "Business Services", aliases: ["accountant", "accounting", "bookkeeping", "bookkeeper"], discovery: { osm: ['["office"="accountant"]'], web: ["accounting firms", "bookkeeping services"] } },
  { id: "law-firms", name: "Law Firms", category: "Business Services", aliases: ["lawyer", "lawyers", "law firm", "legal services"], discovery: { osm: ['["office"="lawyer"]'], web: ["law firms", "legal services"] } },
  { id: "marketing-agencies", name: "Marketing Agencies", category: "Business Services", aliases: ["marketing", "marketing agency", "advertising agency", "digital marketing"], discovery: { osm: ['["office"="advertising_agency"]'], web: ["marketing agencies", "advertising agencies"] } },
  { id: "recruitment", name: "Recruitment Agencies", category: "Business Services", aliases: ["recruitment", "recruitment agency", "staffing", "employment agency"], discovery: { osm: ['["office"="employment_agency"]'], web: ["recruitment agencies", "staffing companies"] } },
  { id: "security", name: "Security Services", category: "Business Services", aliases: ["security", "security company", "security services"], discovery: { osm: ['["office"="security"]'], web: ["security companies", "security services"] } },
  { id: "it-support", name: "IT Support", category: "Business Services", aliases: ["it support", "computer support", "managed IT"], discovery: { osm: ['["office"="it"]'], web: ["IT support companies", "managed IT providers"] } },

  // Construction and property
  { id: "construction", name: "Building Contractors", category: "Construction and Property", aliases: ["construction", "contractors", "building contractors"], discovery: { osm: ['["craft"="builder"]'], web: ["building contractors", "construction companies"] } },
  { id: "plumbing", name: "Plumbing", category: "Construction and Property", aliases: ["plumber", "plumbers", "plumbing services"], discovery: { osm: ['["craft"="plumber"]'], web: ["plumbing companies"] } },
  { id: "electrical", name: "Electrical Contractors", category: "Construction and Property", aliases: ["electrician", "electricians", "electrical contractors"], discovery: { osm: ['["craft"="electrician"]'], web: ["electrical contractors"] } },
  { id: "roofing", name: "Roofing", category: "Construction and Property", aliases: ["roofer", "roofing", "roofing contractors"], discovery: { osm: ['["craft"="roofer"]'], web: ["roofing companies"] } },
  { id: "real-estate", name: "Real Estate Agencies", category: "Construction and Property", aliases: ["real estate", "estate agents", "realtors"], discovery: { osm: ['["office"="estate_agent"]'], web: ["real estate agencies"] } },
  { id: "property-management", name: "Property Management", category: "Construction and Property", aliases: ["property management", "property managers"], discovery: { osm: ['["office"="property_management"]'], web: ["property management companies"] } },

  // Manufacturing and industrial
  { id: "food-processing", name: "Food Processing", category: "Manufacturing and Industrial", aliases: ["food processing", "food manufacturers"], discovery: { osm: ['["industrial"="food"]'], web: ["food processing companies"] } },
  { id: "packaging", name: "Packaging Manufacturers", category: "Manufacturing and Industrial", aliases: ["packaging", "packaging manufacturers"], discovery: { osm: [], web: ["packaging manufacturers"] } },
  { id: "textile", name: "Textile Manufacturers", category: "Manufacturing and Industrial", aliases: ["textile", "textile manufacturing", "fabric manufacturers"], discovery: { osm: [], web: ["textile manufacturers"] } },
  { id: "furniture-manufacturing", name: "Furniture Manufacturers", category: "Manufacturing and Industrial", aliases: ["furniture manufacturing", "furniture manufacturers"], discovery: { osm: [], web: ["furniture manufacturers"] } },

  // Hospitality
  { id: "restaurants", name: "Restaurants", category: "Hospitality and Food", aliases: ["restaurant", "restaurants"], discovery: { osm: ['["amenity"="restaurant"]'], web: ["restaurants"] } },
  { id: "hotels", name: "Hotels", category: "Hospitality and Food", aliases: ["hotel", "hotels"], discovery: { osm: ['["tourism"="hotel"]'], web: ["hotels"] } },
  { id: "cafes", name: "Cafes", category: "Hospitality and Food", aliases: ["cafe", "cafes", "coffee shops"], discovery: { osm: ['["amenity"="cafe"]'], web: ["cafes", "coffee shops"] } },
  { id: "catering", name: "Catering Services", category: "Hospitality and Food", aliases: ["catering", "catering services"], discovery: { osm: ['["craft"="caterer"]'], web: ["catering companies"] } },
  { id: "bakeries", name: "Bakeries", category: "Hospitality and Food", aliases: ["bakery", "bakeries"], discovery: { osm: ['["shop"="bakery"]'], web: ["bakeries"] } },

  // Logistics
  { id: "courier", name: "Courier Services", category: "Logistics and Transportation", aliases: ["courier", "courier services", "delivery companies"], discovery: { osm: ['["office"="courier"]'], web: ["courier companies"] } },
  { id: "freight", name: "Freight Companies", category: "Logistics and Transportation", aliases: ["freight", "freight forwarding", "logistics"], discovery: { osm: ['["office"="logistics"]'], web: ["freight companies", "logistics companies"] } },
  { id: "warehousing", name: "Warehousing", category: "Logistics and Transportation", aliases: ["warehouse", "warehousing"], discovery: { osm: ['["building"="warehouse"]'], web: ["warehousing companies"] } },
  { id: "moving", name: "Moving Companies", category: "Logistics and Transportation", aliases: ["moving", "movers", "removal companies"], discovery: { osm: [], web: ["moving companies"] } },

  // Lifestyle and beauty
  { id: "gyms", name: "Gyms and Fitness Studios", category: "Lifestyle, Fitness and Beauty", aliases: ["gym", "gyms", "fitness studios"], discovery: { osm: ['["leisure"="fitness_centre"]'], web: ["gyms", "fitness studios"] } },
  { id: "salons", name: "Hair and Beauty Salons", category: "Lifestyle, Fitness and Beauty", aliases: ["salon", "hair salon", "beauty salon", "barbershop"], discovery: { osm: ['["shop"="hairdresser"]', '["shop"="beauty"]'], web: ["hair salons", "beauty salons", "barbershops"] } },
  { id: "spas", name: "Spas and Wellness", category: "Lifestyle, Fitness and Beauty", aliases: ["spa", "spas", "wellness centres"], discovery: { osm: ['["leisure"="spa"]'], web: ["spas", "wellness centres"] } },

  // Entertainment and events
  { id: "event-planners", name: "Event Planners", category: "Entertainment and Events", aliases: ["event planner", "event planners", "event management"], discovery: { osm: [], web: ["event planning companies"] } },
  { id: "photography", name: "Photography and Videography", category: "Entertainment and Events", aliases: ["photography", "photographers", "videographers"], discovery: { osm: ['["craft"="photographer"]'], web: ["photography studios", "videography companies"] } },
  { id: "music-studios", name: "Music Studios", category: "Entertainment and Events", aliases: ["music studio", "recording studio"], discovery: { osm: ['["craft"="musical_instrument_builder"]'], web: ["music studios", "recording studios"] } },
  { id: "nightclubs", name: "Nightclubs", category: "Entertainment and Events", aliases: ["nightclub", "nightclubs", "clubs"], discovery: { osm: ['["amenity"="nightclub"]'], web: ["nightclubs"] } },

  // Education
  { id: "schools", name: "Schools", category: "Education and Training", aliases: ["school", "schools", "private schools"], discovery: { osm: ['["amenity"="school"]'], web: ["private schools"] } },
  { id: "training", name: "Training Centres", category: "Education and Training", aliases: ["training", "training centres", "training centers"], discovery: { osm: ['["amenity"="training"]'], web: ["training centres"] } },
  { id: "tutoring", name: "Tutoring Services", category: "Education and Training", aliases: ["tutor", "tutoring", "tutors"], discovery: { osm: [], web: ["tutoring services"] } },

  // Energy and utilities
  { id: "solar", name: "Solar Installation", category: "Energy and Utilities", aliases: ["solar", "solar installation", "solar companies"], discovery: { osm: ['["shop"="solar"]'], web: ["solar installation companies"] } },
  { id: "waste-management", name: "Waste Management", category: "Energy and Utilities", aliases: ["waste management", "waste disposal", "recycling"], discovery: { osm: ['["amenity"="waste_disposal"]'], web: ["waste management companies"] } },
  { id: "water-treatment", name: "Water Treatment", category: "Energy and Utilities", aliases: ["water treatment", "water purification"], discovery: { osm: [], web: ["water treatment companies"] } },

  // Technology
  { id: "software", name: "Software Companies", category: "Technology and Digital", aliases: ["software", "software companies", "software development"], discovery: { osm: [], web: ["software companies"] } },
  { id: "saas", name: "SaaS Businesses", category: "Technology and Digital", aliases: ["saas", "software as a service"], discovery: { osm: [], web: ["SaaS companies"] } },
  { id: "ai", name: "AI Companies", category: "Technology and Digital", aliases: ["ai", "artificial intelligence", "AI companies"], discovery: { osm: [], web: ["artificial intelligence companies"] } },
  { id: "web-development", name: "Web Development", category: "Technology and Digital", aliases: ["web development", "web developers", "website design"], discovery: { osm: [], web: ["web development agencies"] } },
  { id: "cybersecurity", name: "Cybersecurity", category: "Technology and Digital", aliases: ["cybersecurity", "cyber security"], discovery: { osm: [], web: ["cybersecurity companies"] } },
];

export const INDUSTRY_CATEGORIES = [
  ...new Set(INDUSTRIES.map((industry) => industry.category)),
];

export function normalizeIndustry(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

export function findIndustry(value: string): IndustryDefinition | undefined {
  const normalized = normalizeIndustry(value);

  return INDUSTRIES.find(
    (industry) =>
      normalizeIndustry(industry.id) === normalized ||
      normalizeIndustry(industry.name) === normalized ||
      industry.aliases.some(
        (alias) => normalizeIndustry(alias) === normalized
      )
  );
}
