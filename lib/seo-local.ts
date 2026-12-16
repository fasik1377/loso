/**
 * Local search content for Hawassa: what people type into Google for each service (in English and
 * Amharic), a short intro and common questions. Shown on the service pages, so it is real page
 * content (also used for FAQ structured data), not hidden keywords.
 */

export const HAWASSA_AREAS = ["Tabor", "Menaharia", "Hayk Dar", "Mehal Ketema", "Misrak", "Addis Ketema", "Bahil Adarash", "Tula"] as const;

export interface LocalServiceSeo {
  /** What people call the worker, plural ("Electricians"). */
  people: string;
  /** One worker ("an electrician"). */
  one: string;
  /** Amharic search term. */
  am: string;
  /** Typical jobs, used in text and keywords. */
  tasks: string[];
  intro: string;
}

const SERVICES: Record<string, LocalServiceSeo> = {
  electrical: {
    people: "Electricians",
    one: "an electrician",
    am: "ኤሌክትሪሻን በሀዋሳ",
    tasks: ["house wiring", "socket and switch installation", "lighting", "electrical fault repair", "meter and breaker work"],
    intro: "Find a qualified electrician in Hawassa for new house wiring, sockets and switches, lighting, breakers and urgent electrical faults.",
  },
  plumbing: {
    people: "Plumbers",
    one: "a plumber",
    am: "ቧንቧ ሰራተኛ በሀዋሳ",
    tasks: ["leak repair", "pipe installation", "water tank installation", "bathroom and toilet fittings", "blocked drains"],
    intro: "Hire a plumber in Hawassa for leaking pipes, water tanks, bathroom and kitchen fittings, blocked drains and new installations.",
  },
  "shoe-shining": {
    people: "Shoe repairers and shoe shiners",
    one: "a shoe repairer",
    am: "ጫማ ጠጋኝ በሀዋሳ",
    tasks: ["shoe shining", "shoe stitching", "sole replacement", "bag and leather repair"],
    intro: "Find shoe shiners and shoe repairers in Hawassa for polishing, stitching, new soles and leather repairs.",
  },
  construction: {
    people: "Builders and masons",
    one: "a builder or mason",
    am: "ግንበኛ በሀዋሳ",
    tasks: ["house construction", "block work", "plastering", "tiling", "renovation"],
    intro: "Hire builders, masons and tile fixers in Hawassa for block work, plastering, tiling, renovation and new construction.",
  },
  carpentry: {
    people: "Carpenters",
    one: "a carpenter",
    am: "አናፂ በሀዋሳ",
    tasks: ["door and window making", "kitchen cabinets", "furniture repair", "roofing timber work"],
    intro: "Find a carpenter in Hawassa for doors and windows, kitchen cabinets, beds and wardrobes, and furniture repair.",
  },
  painting: {
    people: "Painters",
    one: "a painter",
    am: "ቀለም ቀቢ በሀዋሳ",
    tasks: ["interior painting", "exterior painting", "wall finishing", "decorative painting"],
    intro: "Hire a house painter in Hawassa for interior and exterior painting, wall preparation and finishing, for homes, shops and offices.",
  },
  cleaning: {
    people: "Cleaners and house helpers",
    one: "a cleaner",
    am: "የቤት ሰራተኛ እና ጽዳት በሀዋሳ",
    tasks: ["home cleaning", "office cleaning", "laundry", "deep cleaning", "domestic help"],
    intro: "Find trusted cleaners and domestic workers in Hawassa for home and office cleaning, laundry and regular household help.",
  },
  "vehicle-mechanics": {
    people: "Mechanics",
    one: "a mechanic",
    am: "መካኒክ በሀዋሳ",
    tasks: ["car repair", "Bajaj repair", "motorbike repair", "engine service", "electrical diagnostics"],
    intro: "Find a mechanic in Hawassa for cars, Bajaj three-wheelers and motorbikes: servicing, engine repair, brakes and electrical faults.",
  },
  "appliance-repair": {
    people: "Appliance and electronics technicians",
    one: "an appliance technician",
    am: "የኤሌክትሮኒክስ ጥገና በሀዋሳ",
    tasks: ["TV repair", "fridge repair", "phone repair", "washing machine repair", "satellite dish installation"],
    intro: "Hire a technician in Hawassa to repair TVs, fridges, phones, washing machines and other home appliances.",
  },
  "it-support": {
    people: "Computer and IT technicians",
    one: "an IT technician",
    am: "የኮምፒውተር ጥገና በሀዋሳ",
    tasks: ["computer repair", "laptop repair", "network and Wi-Fi setup", "software installation", "CCTV installation"],
    intro: "Find computer and IT support in Hawassa for laptop and desktop repair, Wi-Fi and network setup, software and CCTV installation.",
  },
  beauty: {
    people: "Hairdressers, braiders and makeup artists",
    one: "a hairdresser or makeup artist",
    am: "ፀጉር ሰሪ እና ሜካፕ በሀዋሳ",
    tasks: ["hair braiding", "hairdressing", "makeup", "bridal makeup", "barber services"],
    intro: "Book hairdressers, braiders, barbers and makeup artists in Hawassa, including bridal and event makeup.",
  },
  "moving-delivery": {
    people: "Movers and delivery workers",
    one: "a mover or delivery worker",
    am: "እቃ ማጓጓዝ በሀዋሳ",
    tasks: ["house moving", "office moving", "local delivery", "loading and unloading"],
    intro: "Hire movers and delivery workers in Hawassa for house and office moves, loading and unloading, and local deliveries.",
  },
  gardening: {
    people: "Gardeners and handymen",
    one: "a gardener or handyman",
    am: "አትክልተኛ በሀዋሳ",
    tasks: ["gardening", "compound cleaning", "tree trimming", "odd jobs"],
    intro: "Find gardeners and handymen in Hawassa for gardens and compounds, trimming, clearing and everyday odd jobs.",
  },
  professional: {
    people: "Accountants, designers, tutors and consultants",
    one: "a professional",
    am: "ባለሙያዎች በሀዋሳ",
    tasks: ["accounting and bookkeeping", "graphic design", "tutoring", "translation", "business consulting"],
    intro: "Hire accountants, graphic designers, tutors, translators and consultants in Hawassa for your business or family.",
  },
};

/** Local content for a service category; a sensible default for categories added later. */
export function localServiceSeo(slug: string, name: string): LocalServiceSeo {
  return (
    SERVICES[slug] ?? {
      people: `${name} workers`,
      one: `a ${name.toLowerCase()} worker`,
      am: "ባለሙያ በሀዋሳ",
      tasks: [name.toLowerCase()],
      intro: `Find trusted ${name.toLowerCase()} workers in Hawassa on Looso.`,
    }
  );
}

/** Questions and answers shown on a service page (and as FAQ structured data). */
export function serviceFaqs(name: string, s: LocalServiceSeo): { q: string; a: string }[] {
  return [
    {
      q: `How do I find ${s.one} in Hawassa?`,
      a: `Open ${name} on Looso, choose your area of Hawassa (for example ${HAWASSA_AREAS.slice(0, 4).join(", ")}), compare workers by rating, reviews and price, then call or message the one you like. Customers sign up for free.`,
    },
    {
      q: `Are the ${s.people.toLowerCase()} on Looso verified?`,
      a: "Yes. Every worker shown on Looso has paid the membership and had their identity (National ID, Kebele ID, passport or driving licence) checked and approved by a Looso administrator.",
    },
    {
      q: `How much does ${s.one} cost in Hawassa?`,
      a: "Workers show their own starting price on their profile, and you agree the final price directly with them before the work starts. Looso does not charge customers.",
    },
    {
      q: `Which jobs can ${s.people.toLowerCase()} on Looso do?`,
      a: `Common requests include ${s.tasks.join(", ")}. Check each worker's services, work photos and reviews on their profile.`,
    },
  ];
}

/** General questions for the Hawassa landing page. */
export const HAWASSA_FAQS: { q: string; a: string }[] = [
  {
    q: "Where can I find jobs in Hawassa?",
    a: "Looso lists vacancies from verified companies in Hawassa and Sidama. Browse them at looso.et/jobs, filter by area, category and job type, and apply online after a one-time 200 ETB lifetime membership.",
  },
  {
    q: "How do I hire a skilled worker in Hawassa?",
    a: "Go to Find services, pick what you need (electrician, plumber, cleaner, mechanic and more) and your area, then compare verified workers by rating and price and contact them directly. It is free for customers.",
  },
  {
    q: "Which areas of Hawassa does Looso cover?",
    a: `All sub-cities of Hawassa: ${HAWASSA_AREAS.join(", ")}, and the surrounding Sidama region.`,
  },
  {
    q: "How can a company post a vacancy in Hawassa?",
    a: "Register your company for free, verify it once (300 ETB for 1–99 employees, 500 ETB for 100+), then post jobs with a monthly or yearly subscription or pay 100 ETB for a single 30-day post.",
  },
  {
    q: "Is Looso available in Amharic and Sidaamu Afoo?",
    a: "Yes. Looso works in English, Amharic (አማርኛ) and Sidaamu Afoo; switch the language at the top of any page.",
  },
];
