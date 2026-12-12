// ClaimCheck AI — multi-retailer invoice intelligence layer.
// Knows the real invoice layouts of major Indian shopping, food-delivery,
// pharmacy, furniture, travel, automotive and jewellery platforms: header
// keywords, order-id formats, invoice-number formats and GSTIN structure.
// Includes the published GSTIN mod-36 checksum algorithm.
//
// All validations are structural (format-level) — honest and explainable.
// We never claim to verify against government / retailer databases.

// ---------------------------------------------------------------------------
// Retailer registry
// ---------------------------------------------------------------------------

export type RetailerKind =
  | "marketplace"
  | "quick-commerce"
  | "electronics"
  | "fashion"
  | "grocery"
  | "food-delivery"
  | "pharmacy"
  | "beauty"
  | "furniture"
  | "kids"
  | "sports"
  | "eyewear"
  | "travel"
  | "services"
  | "automotive"
  | "jewellery";

export interface RetailerProfile {
  id: string;
  name: string;
  kind: RetailerKind;
  /** Signals scanned in OCR/PDF text; each has a human-readable label. */
  signals: { pattern: RegExp; label: string; weight: number }[];
  /** Order-id format for this retailer (when known with confidence). */
  orderId?: {
    pattern: RegExp;
    formatNote: string;
    example: string;
  };
  /** Invoice-number format (when known with confidence). */
  invoiceNumber?: {
    pattern: RegExp;
    formatNote: string;
    example: string;
  };
  notes: string;
}

export const RETAILER_REGISTRY: RetailerProfile[] = [
  {
    id: "amazon",
    name: "Amazon India",
    kind: "marketplace",
    signals: [
      { pattern: /amazon\.in|amazon\.com|www\.amazon/i, label: "amazon.in reference", weight: 2 },
      { pattern: /\bfulfilled by amazon\b/i, label: '"Fulfilled by Amazon" mark', weight: 2 },
      { pattern: /amazon\s+(?:seller\s+services|pay|retail)/i, label: "Amazon entity name", weight: 2 },
      // NOTE: "Sold By" alone must NOT identify Amazon — every Indian GST invoice
      // prints a sold-by block. Only Amazon-specific text counts.
      { pattern: /\binvoice\s+number\s*:?\s*#\s*[a-z]{2}-/i, label: "Amazon-style invoice number", weight: 1 },
    ],
    orderId: {
      pattern: /^\d{3}-\d{7}-\d{7}$/,
      formatNote: "3 digits, 7 digits, 7 digits separated by dashes",
      example: "402-1234567-7654321",
    },
    invoiceNumber: {
      pattern: /^[A-Z]{2}-\d{4}-\d{5,8}$/i,
      formatNote: "state code, year, sequence (e.g. KA-2024-1234567)",
      example: "KA-2024-1234567",
    },
    notes:
      "Marketplace invoices issued by third-party sellers. Order id appears as XXX-XXXXXXX-XXXXXXX; seller GSTIN is printed under the sold-by block.",
  },
  {
    id: "flipkart",
    name: "Flipkart",
    kind: "marketplace",
    signals: [
      { pattern: /flipkart/i, label: "Flipkart branding", weight: 2 },
      { pattern: /flipkart\s+internet\s+private\s+limited/i, label: "Flipkart Internet Pvt Ltd entity", weight: 2 },
      { pattern: /\bekart\b/i, label: "Ekart logistics reference", weight: 1 },
      { pattern: /flipkart\s+advantage|\bf-assured\b/i, label: "Flipkart Advantage / F-Assured mark", weight: 1 },
    ],
    orderId: {
      pattern: /^OD[0-9]{10,18}$/,
      formatNote: '"OD" followed by 10-18 digits',
      example: "OD3295817041605",
    },
    invoiceNumber: {
      pattern: /^IN[0-9]{10,18}$/i,
      formatNote: '"IN" followed by digits',
      example: "IN06242400123456",
    },
    notes:
      "Tax invoices are issued by Flipkart Internet Pvt Ltd on behalf of the seller; Order ID starts with OD.",
  },
  {
    id: "myntra",
    name: "Myntra",
    kind: "fashion",
    signals: [
      { pattern: /myntra/i, label: "Myntra branding", weight: 2 },
      { pattern: /myntra\s+designs\s+private\s+limited/i, label: "Myntra Designs entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{10,16}$/,
      formatNote: "10-16 digit numeric order id",
      example: "112233445566",
    },
    notes: "Myntra invoices show GST-compliant tax invoice with seller GSTIN.",
  },
  {
    id: "ajio",
    name: "AJIO (Reliance)",
    kind: "fashion",
    signals: [
      { pattern: /\bajio\b/i, label: "AJIO branding", weight: 3 },
      { pattern: /reliance\s+ajio/i, label: "Reliance AJIO entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "556677889900",
    },
    notes: "AJIO order ids are numeric; invoices carry the Reliance retail GSTIN.",
  },
  {
    id: "zepto",
    name: "Zepto",
    kind: "quick-commerce",
    signals: [
      { pattern: /\bzepto\b/i, label: "Zepto branding", weight: 3 },
      { pattern: /zepto\s+(?:retail|labs|logistics)/i, label: "Zepto entity name", weight: 2 },
      { pattern: /delivered in (?:10|minutes)/i, label: "quick-commerce delivery line", weight: 1 },
    ],
    orderId: {
      pattern: /^[A-Z0-9]{6,20}$/i,
      formatNote: "6-20 character alphanumeric order number",
      example: "ZP4829103",
    },
    notes: "Quick-commerce invoices list multiple grocery items with HSN codes and per-item tax.",
  },
  {
    id: "blinkit",
    name: "Blinkit",
    kind: "quick-commerce",
    signals: [
      { pattern: /blinkit/i, label: "Blinkit branding", weight: 3 },
      { pattern: /\bgrofers\b/i, label: "Grofers legacy branding", weight: 2 },
      { pattern: /blink\s+(?:commerce|retail)/i, label: "Blink Commerce entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "17483291047",
    },
    notes: "Blinkit (formerly Grofers) prints the order id and total paid on a compact thermal-style invoice.",
  },
  {
    id: "bigbasket",
    name: "BigBasket",
    kind: "grocery",
    signals: [
      { pattern: /bigbasket|\bbbnow\b/i, label: "BigBasket branding", weight: 3 },
      { pattern: /supermarket\s+grocery\s+supplies/i, label: "BigBasket supplier entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{6,16}$/,
      formatNote: "6-16 digit numeric order id",
      example: "BB6655443",
    },
    notes: "BigBasket delivery invoices include item-level pricing and delivery charges.",
  },
  {
    id: "swiggy-instamart",
    name: "Swiggy Instamart",
    kind: "quick-commerce",
    signals: [
      { pattern: /instamart/i, label: "Instamart branding", weight: 3 },
      { pattern: /swiggy/i, label: "Swiggy branding", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{6,16}$/,
      formatNote: "6-16 digit numeric order id",
      example: "91548227",
    },
    notes: "Instamart order ids are numeric; invoices are issued by Swiggy Limited.",
  },
  {
    id: "jiomart",
    name: "JioMart",
    kind: "marketplace",
    signals: [
      { pattern: /jiomart/i, label: "JioMart branding", weight: 3 },
      { pattern: /reliance\s+retail\s+limited/i, label: "Reliance Retail entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{6,16}$/,
      formatNote: "6-16 digit numeric order id",
      example: "2024011586",
    },
    notes: "JioMart invoices are issued by Reliance Retail Limited.",
  },
  {
    id: "croma",
    name: "Croma",
    kind: "electronics",
    signals: [
      { pattern: /\bcroma\b/i, label: "Croma branding", weight: 3 },
      { pattern: /infiniti\s+retail\s+limited/i, label: "Infiniti Retail (Croma) entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{6,16}$/,
      formatNote: "6-16 digit numeric order id",
      example: "180012345",
    },
    notes: "Croma electronics invoices carry the Infiniti Retail GSTIN and item serial numbers.",
  },
  {
    id: "reliance-digital",
    name: "Reliance Digital",
    kind: "electronics",
    signals: [
      { pattern: /reliance\s+digital/i, label: "Reliance Digital branding", weight: 3 },
      { pattern: /reliance\s+retail\s+limited/i, label: "Reliance Retail entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[A-Z0-9]{6,16}$/i,
      formatNote: "6-16 character alphanumeric order id",
      example: "R3344556",
    },
    notes: "Reliance Digital tax invoices include extended warranty add-ons when purchased.",
  },
  {
    id: "meesho",
    name: "Meesho",
    kind: "marketplace",
    signals: [
      { pattern: /meesho/i, label: "Meesho branding", weight: 3 },
      { pattern: /meesho\s+(?:supply|commerce)/i, label: "Meesho entity name", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "6219439877",
    },
    notes: "Meesho invoices are issued by Meesho Supply Pvt Ltd; order ids are numeric.",
  },
  {
    id: "tatacliq",
    name: "Tata CLiQ",
    kind: "marketplace",
    signals: [
      { pattern: /tata\s*cliq/i, label: "Tata CLiQ branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{6,16}$/,
      formatNote: "6-16 digit numeric order id",
      example: "10987654",
    },
    notes: "Tata CLiQ invoices are GST-compliant with seller GSTIN blocks.",
  },
  {
    id: "snapdeal",
    name: "Snapdeal",
    kind: "marketplace",
    signals: [
      { pattern: /snapdeal/i, label: "Snapdeal branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "3255908162",
    },
    notes: "Snapdeal order ids are numeric; invoices are issued by marketplace sellers.",
  },

  /* ------------------- Online marketplaces (more) ------------------- */
  {
    id: "shopclues",
    name: "ShopClues",
    kind: "marketplace",
    signals: [
      { pattern: /shop\s?clues/i, label: "ShopClues branding", weight: 3 },
      { pattern: /clues\s+network/i, label: "Clues Network entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "169287354",
    },
    notes: "ShopClues (Clues Network Pvt Ltd) marketplace seller invoices.",
  },

  /* ------------------- Food delivery ------------------- */
  {
    id: "swiggy-food",
    name: "Swiggy",
    kind: "food-delivery",
    signals: [
      { pattern: /\bswiggy\b/i, label: "Swiggy branding", weight: 3 },
      { pattern: /(?:bundl\s+technologies|swiggy\s+(?:limited|pvt))/i, label: "Swiggy / Bundl Technologies entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,12}$/,
      formatNote: "8-12 digit numeric order id",
      example: "728451022",
    },
    notes: "Food orders are GST-invoiced by the restaurant via Swiggy (Bundl Technologies); Swiggy bills platform fees separately.",
  },
  {
    id: "zomato",
    name: "Zomato",
    kind: "food-delivery",
    signals: [
      { pattern: /\bzomato\b/i, label: "Zomato branding", weight: 3 },
      { pattern: /zomato\s+(?:limited|pvt)/i, label: "Zomato Limited entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,12}$/,
      formatNote: "8-12 digit numeric order id",
      example: "4471906590",
    },
    notes: "Restaurant GST invoices flow through Zomato Limited; the platform also issues its own fee invoices.",
  },
  {
    id: "dominos",
    name: "Domino's Pizza",
    kind: "food-delivery",
    signals: [
      { pattern: /domino'?s/i, label: "Domino's branding", weight: 3 },
      { pattern: /jubilant\s+food\s?works/i, label: "Jubilant FoodWorks entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{6,12}$/,
      formatNote: "6-12 digit numeric order id",
      example: "928451022",
    },
    notes: "Domino's India orders are GST-invoiced by Jubilant FoodWorks Limited (franchisee).",
  },

  /* ------------------- Beauty & wellness ------------------- */
  {
    id: "nykaa",
    name: "Nykaa",
    kind: "beauty",
    signals: [
      { pattern: /\bnykaa\b/i, label: "Nykaa branding", weight: 3 },
      { pattern: /fsn\s+e-?commerce/i, label: "FSN E-Commerce entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "6214798320",
    },
    notes: "Nykaa (FSN E-Commerce Ventures) — beauty, fashion and wellness marketplace invoices.",
  },
  {
    id: "purplle",
    name: "Purplle",
    kind: "beauty",
    signals: [
      { pattern: /\bpurplle\b/i, label: "Purplle branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "118320944",
    },
    notes: "Purplle beauty marketplace orders; invoices issued by Manash Lifestyle / sellers.",
  },

  /* ------------------- Pharmacy & health ------------------- */
  {
    id: "1mg",
    name: "Tata 1mg",
    kind: "pharmacy",
    signals: [
      { pattern: /\b(?:tata\s+)?1mg\b/i, label: "Tata 1mg branding", weight: 3 },
      { pattern: /1mg\s+technologies/i, label: "1mg Technologies entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "431598720",
    },
    notes: "Tata 1mg (1mg Technologies) — medicine and device orders with GST invoices.",
  },
  {
    id: "pharmeasy",
    name: "PharmEasy",
    kind: "pharmacy",
    signals: [
      { pattern: /pharm\s?easy/i, label: "PharmEasy branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "318542906",
    },
    notes: "PharmEasy medicine orders; e-pharmacy invoices list HSN codes per item.",
  },
  {
    id: "netmeds",
    name: "Netmeds",
    kind: "pharmacy",
    signals: [
      { pattern: /\bnetmeds\b/i, label: "Netmeds branding", weight: 3 },
      { pattern: /netmeds\s+marketplace/i, label: "Netmeds Marketplace entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "212300159",
    },
    notes: "Netmeds (Netmeds Marketplace Limited) pharmacy invoices.",
  },
  {
    id: "apollo-pharmacy",
    name: "Apollo Pharmacy",
    kind: "pharmacy",
    signals: [
      { pattern: /apollo\s+pharmacy/i, label: "Apollo Pharmacy branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "784320915",
    },
    notes: "Apollo Pharmacy (Apollo Hospitals group) store and online medicine invoices.",
  },

  /* ------------------- Grocery & supermarket ------------------- */
  {
    id: "dmart",
    name: "DMart",
    kind: "grocery",
    signals: [
      { pattern: /\bdmart\b|dmart\s+ready/i, label: "DMart branding", weight: 3 },
      { pattern: /avenue\s+supermarts/i, label: "Avenue Supermarts entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "62187904",
    },
    notes: "DMart / DMart Ready (Avenue Supermarts Limited) retail and online invoices.",
  },

  /* ------------------- Electronics stores ------------------- */
  {
    id: "vijay-sales",
    name: "Vijay Sales",
    kind: "electronics",
    signals: [
      { pattern: /vijay\s+sales/i, label: "Vijay Sales branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{8,16}$/,
      formatNote: "8-16 digit numeric order id",
      example: "552701399",
    },
    notes: "Vijay Sales store invoices carry item serial numbers and GSTIN blocks.",
  },

  /* ------------------- Furniture & home ------------------- */
  {
    id: "pepperfry",
    name: "Pepperfry",
    kind: "furniture",
    signals: [
      { pattern: /pepperfry/i, label: "Pepperfry branding", weight: 3 },
      { pattern: /pepperfry\s+(?:pvt|bespoke)/i, label: "Pepperfry entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{9,11}$/,
      formatNote: "9-11 digit numeric order id",
      example: "306215487",
    },
    notes: "Pepperfry furniture invoices — order id and item-level GST appear on the tax invoice.",
  },
  {
    id: "ikea",
    name: "IKEA India",
    kind: "furniture",
    signals: [
      { pattern: /\bikea\b/i, label: "IKEA branding", weight: 3 },
      { pattern: /ikea\s+india/i, label: "IKEA India entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{9,10}$/,
      formatNote: "9-10 digit numeric order id",
      example: "721154089",
    },
    notes: "IKEA India (part of Ingka Group) store and online furniture invoices.",
  },
  {
    id: "urban-ladder",
    name: "Urban Ladder",
    kind: "furniture",
    signals: [
      { pattern: /urban\s+ladder/i, label: "Urban Ladder branding", weight: 3 },
      { pattern: /urban\s+ladder\s+retail/i, label: "Urban Ladder Retail entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "558971320",
    },
    notes: "Urban Ladder furniture invoices with assembly and warranty terms.",
  },
  {
    id: "wakefit",
    name: "Wakefit",
    kind: "furniture",
    signals: [
      { pattern: /\bwakefit\b/i, label: "Wakefit branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "320118546",
    },
    notes: "Wakefit mattresses and furniture — invoices carry multi-year warranty statements.",
  },

  /* ------------------- Kids ------------------- */
  {
    id: "firstcry",
    name: "FirstCry",
    kind: "kids",
    signals: [
      { pattern: /first\s?cry/i, label: "FirstCry branding", weight: 3 },
      { pattern: /brainbees\s+solutions/i, label: "Brainbees Solutions entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "418273065",
    },
    notes: "FirstCry (Brainbees Solutions) kids' products invoices.",
  },

  /* ------------------- Sports ------------------- */
  {
    id: "decathlon",
    name: "Decathlon",
    kind: "sports",
    signals: [
      { pattern: /\bdecathlon\b/i, label: "Decathlon branding", weight: 3 },
      { pattern: /decathlon\s+sports\s+india/i, label: "Decathlon Sports India entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,12}$/,
      formatNote: "8-12 digit numeric order id",
      example: "128459020",
    },
    notes: "Decathlon Sports India retail invoices with item-level warranties.",
  },

  /* ------------------- Eyewear ------------------- */
  {
    id: "lenskart",
    name: "Lenskart",
    kind: "eyewear",
    signals: [
      { pattern: /lenskart/i, label: "Lenskart branding", weight: 3 },
      { pattern: /lenskart\s+solutions/i, label: "Lenskart Solutions entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,14}$/,
      formatNote: "8-14 digit numeric order id",
      example: "220115438",
    },
    notes: "Lenskart (Lenskart Solutions) eyewear invoices with prescription details.",
  },

  /* ------------------- Travel & rides ------------------- */
  {
    id: "irctc",
    name: "IRCTC",
    kind: "travel",
    signals: [
      { pattern: /\birctc\b/i, label: "IRCTC branding", weight: 3 },
      { pattern: /indian\s+railway\s+catering/i, label: "IRCTC entity name", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{10}$/,
      formatNote: "PNR-style 10-digit numeric id",
      example: "4523819065",
    },
    notes: "IRCTC e-tickets carry a 10-digit PNR; the electronic reservation slip doubles as the invoice.",
  },
  {
    id: "makemytrip",
    name: "MakeMyTrip",
    kind: "travel",
    signals: [
      { pattern: /make\s?my\s?trip/i, label: "MakeMyTrip branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[0-9]{9,11}$/,
      formatNote: "9-11 digit numeric booking id",
      example: "4285190735",
    },
    notes: "MakeMyTrip flight/hotel booking invoices issued via MakeMyTrip (India) Pvt Ltd.",
  },
  {
    id: "ola",
    name: "Ola Cabs",
    kind: "travel",
    signals: [
      { pattern: /\bola\s+(?:cabs|app|money|financial|electric|autos|foods|insure)\b/i, label: "Ola branding", weight: 3 },
      { pattern: /ani\s+technologies/i, label: "ANI Technologies (Ola) entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[0-9]{8,12}$/,
      formatNote: "CRN-style 8-12 digit numeric id",
      example: "528190446",
    },
    notes: "Ola (ANI Technologies) ride receipts and GST invoices quote a CRN.",
  },
  {
    id: "uber",
    name: "Uber India",
    kind: "travel",
    signals: [
      { pattern: /\buber\b/i, label: "Uber branding", weight: 3 },
      { pattern: /uber\s+india/i, label: "Uber India entity", weight: 2 },
    ],
    orderId: {
      pattern: /^[A-Za-z0-9]{10,20}$/,
      formatNote: "10-20 character alphanumeric trip id",
      example: "91f3a8b2c4d5",
    },
    notes: "Uber India Systems ride receipts are accepted as GST invoices for claims.",
  },

  /* ------------------- Home services ------------------- */
  {
    id: "urban-company",
    name: "Urban Company",
    kind: "services",
    signals: [
      { pattern: /urban\s+company|urbanclap/i, label: "Urban Company branding", weight: 3 },
    ],
    orderId: {
      pattern: /^[A-Za-z0-9]{6,20}$/,
      formatNote: "6-20 character alphanumeric booking id",
      example: "UC5291847",
    },
    notes: "Urban Company services invoices are issued by partner professionals via the platform.",
  },

  /* ------------------- Automotive (dealers) ------------------- */
  {
    id: "maruti-suzuki",
    name: "Maruti Suzuki",
    kind: "automotive",
    signals: [
      { pattern: /maruti\s+suzuki/i, label: "Maruti Suzuki branding", weight: 3 },
      { pattern: /maruti\s+suzuki\s+india/i, label: "Maruti Suzuki India entity", weight: 2 },
    ],
    notes: "Dealer sale invoices carry the 17-char chassis VIN, engine number and temporary registration.",
  },
  {
    id: "hyundai",
    name: "Hyundai",
    kind: "automotive",
    signals: [
      { pattern: /\bhyundai\b/i, label: "Hyundai branding", weight: 3 },
      { pattern: /hyundai\s+motor\s+india/i, label: "Hyundai Motor India entity", weight: 2 },
    ],
    notes: "Hyundai Motor India dealer invoices carry VIN and engine number.",
  },
  {
    id: "tata-motors",
    name: "Tata Motors",
    kind: "automotive",
    signals: [
      { pattern: /tata\s+motors/i, label: "Tata Motors branding", weight: 3 },
    ],
    notes: "Tata Motors dealer invoices for cars and commercial vehicles carry the full VIN.",
  },
  {
    id: "mahindra",
    name: "Mahindra",
    kind: "automotive",
    signals: [
      { pattern: /mahindra\s+&?\s*mahindra|mahindra\s+(?:auto|vehicles|thar|scorpio|xuv)/i, label: "Mahindra branding", weight: 3 },
    ],
    notes: "Mahindra & Mahindra dealer invoices for SUVs, pickups and farm vehicles.",
  },
  {
    id: "hero-motocorp",
    name: "Hero MotoCorp",
    kind: "automotive",
    signals: [
      { pattern: /hero\s+moto\s?corp/i, label: "Hero MotoCorp branding", weight: 3 },
    ],
    notes: "Two-wheeler dealer invoices carry the chassis and engine numbers checked by the engine.",
  },
  {
    id: "bajaj-auto",
    name: "Bajaj Auto",
    kind: "automotive",
    signals: [
      { pattern: /\bbajaj\s+auto\b/i, label: "Bajaj Auto branding", weight: 3 },
    ],
    notes: "Bajaj Auto (Pulsar, Chetak...) dealer invoices carry VIN and engine numbers.",
  },
  {
    id: "tvs-motor",
    name: "TVS Motor",
    kind: "automotive",
    signals: [
      { pattern: /\btvs\s+motor\b/i, label: "TVS Motor branding", weight: 3 },
    ],
    notes: "TVS Motor Company dealer invoices for bikes and scooters.",
  },
  {
    id: "royal-enfield",
    name: "Royal Enfield",
    kind: "automotive",
    signals: [
      { pattern: /royal\s+enfield/i, label: "Royal Enfield branding", weight: 3 },
      { pattern: /eicher\s+motors/i, label: "Eicher Motors entity", weight: 2 },
    ],
    notes: "Royal Enfield (Eicher Motors) dealer invoices carry the full VIN.",
  },
  {
    id: "honda",
    name: "Honda",
    kind: "automotive",
    signals: [
      { pattern: /honda\s+(?:cars|motorcycle|motor\s+and\s+scooter|scooters)/i, label: "Honda automotive branding", weight: 3 },
    ],
    notes: "Honda Cars India / Honda Motorcycle & Scooter India dealer invoices.",
  },
  {
    id: "yamaha",
    name: "Yamaha India",
    kind: "automotive",
    signals: [
      { pattern: /india\s+yamaha\s+motor|yamaha\s+motor/i, label: "Yamaha Motor branding", weight: 3 },
    ],
    notes: "India Yamaha Motor dealer invoices for bikes and scooters.",
  },

  /* ------------------- Jewellery ------------------- */
  {
    id: "tanishq",
    name: "Tanishq",
    kind: "jewellery",
    signals: [
      { pattern: /\btanishq\b/i, label: "Tanishq branding", weight: 3 },
      { pattern: /titan\s+(?:company|industries)/i, label: "Titan Company entity", weight: 2 },
    ],
    notes: "Tanishq (Titan Company) invoices carry BIS hallmark details, purity and gross weight.",
  },
  {
    id: "kalyan-jewellers",
    name: "Kalyan Jewellers",
    kind: "jewellery",
    signals: [
      { pattern: /kalyan\s+jewellers/i, label: "Kalyan Jewellers branding", weight: 3 },
    ],
    notes: "Kalyan Jewellers invoices list hallmark ID, purity and stone-weight breakdowns.",
  },
  {
    id: "joyalukkas",
    name: "Joyalukkas",
    kind: "jewellery",
    signals: [
      { pattern: /joyalukkas/i, label: "Joyalukkas branding", weight: 3 },
    ],
    notes: "Joyalukkas India invoices carry hallmark and weight particulars.",
  },
  {
    id: "malabar-gold",
    name: "Malabar Gold & Diamonds",
    kind: "jewellery",
    signals: [
      { pattern: /malabar\s+(?:gold|diamonds)/i, label: "Malabar Gold branding", weight: 3 },
    ],
    notes: "Malabar Gold & Diamonds invoices with hallmark ID and making-charge breakup.",
  },
];

// ---------------------------------------------------------------------------
// Retailer detection
// ---------------------------------------------------------------------------

export interface RetailerDetection {
  profile: RetailerProfile | null;
  confidence: number; // 0..1
  signals: string[]; // matched signal labels
}

/**
 * Detect which platform an invoice belongs to from its raw text.
 * Confidence: 1 signal >= 0.6, 2 signals >= 0.8, 3+ signals ~0.92;
 * a matching order-id format adds 0.08. Capped at 0.98.
 */
export function detectRetailer(text: string): RetailerDetection {
  if (!text || !text.trim()) return { profile: null, confidence: 0, signals: [] };

  let best: { profile: RetailerProfile; weight: number; signals: string[] } | null = null;
  for (const profile of RETAILER_REGISTRY) {
    const matched = profile.signals.filter((s) => s.pattern.test(text));
    if (matched.length === 0) continue;
    const weight = matched.reduce((acc, s) => acc + s.weight, 0);
    if (!best || weight > best.weight) {
      best = { profile, weight, signals: matched.map((s) => s.label) };
    }
  }

  if (!best) return { profile: null, confidence: 0, signals: [] };

  const distinct = best.signals.length;
  let confidence: number;
  if (distinct >= 3) confidence = 0.92;
  else if (distinct === 2) confidence = 0.8;
  else confidence = 0.6;
  // Reward an order id that actually matches the retailer's known format.
  if (best.profile.orderId && best.profile.orderId.pattern.test(extractAnyOrderId(text))) {
    confidence += 0.08;
    if (!best.signals.includes(`order-id matches the ${best.profile.name} format`)) {
      best.signals = [...best.signals, `order-id matches the ${best.profile.name} format`];
    }
  }
  confidence = Math.min(confidence, 0.98);

  return {
    profile: best.profile,
    confidence: Math.round(confidence * 1000) / 1000,
    signals: best.signals,
  };
}

/** Pull the most likely order-id-like token from free text (best effort). */
export function extractAnyOrderId(text: string): string {
  // Amazon 3-7-7 first (very distinctive), then OD-prefixed, then a labelled order no.
  const amazon = /\b\d{3}-\d{7}-\d{7}\b/.exec(text);
  if (amazon) return amazon[0];
  const od = /\bOD[0-9]{10,18}\b/.exec(text);
  if (od) return od[0];
  const labelled = /order\s*(?:id|no\.?|number|#)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\-]{4,19})/i.exec(text);
  if (labelled) return labelled[1].replace(/[.,;:]$/, "");
  return "";
}

/** Public registry entry for API/frontend consumption. */
export interface RetailerDTO {
  id: string;
  name: string;
  kind: RetailerKind;
  orderIdFormat: string | null;
  orderIdExample: string | null;
  invoiceNumberFormat: string | null;
  notes: string;
}

export function retailerDTOs(): RetailerDTO[] {
  return RETAILER_REGISTRY.map((r) => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    orderIdFormat: r.orderId?.formatNote ?? null,
    orderIdExample: r.orderId?.example ?? null,
    invoiceNumberFormat: r.invoiceNumber?.formatNote ?? null,
    notes: r.notes,
  }));
}

export function findRetailer(id: string): RetailerProfile | null {
  return RETAILER_REGISTRY.find((r) => r.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// GSTIN validation — real 15-character structure + published checksum
// ---------------------------------------------------------------------------

/** Valid GST state codes (01..38, per the GST state code list). */
export const GST_STATE_CODES: ReadonlySet<string> = new Set(
  Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, "0"))
);

const GST_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export interface GstinValidation {
  valid: boolean;
  /** Present when structurally invalid. */
  structureError?: string;
  /** Present when the 15th character fails the checksum. */
  checksumError?: string;
  stateCode?: string;
}

/**
 * Validate a GSTIN: 15 chars, [state 2][PAN 10][entity 1]['Z'][checksum 1],
 * plus the published mod-36 checksum used on real GSTINs.
 */
export function validateGstin(raw: string): GstinValidation {
  const gstin = raw.trim().toUpperCase();
  if (!/^[0-9A-Z]{15}$/.test(gstin)) {
    return { valid: false, structureError: "GSTIN must be exactly 15 letters/digits" };
  }
  if (!/^[0-9]{2}/.test(gstin)) {
    return { valid: false, structureError: "GSTIN must start with a 2-digit state code" };
  }
  if (!GST_STATE_CODES.has(gstin.slice(0, 2))) {
    return { valid: false, structureError: `"${gstin.slice(0, 2)}" is not a valid GST state code` };
  }
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
    return {
      valid: false,
      structureError:
        "GSTIN structure must be: 2-digit state code + 10-character PAN + entity code + 'Z' + checksum",
    };
  }
  const expected = gstinChecksumChar(gstin.slice(0, 14));
  const actual = gstin[14];
  if (expected !== actual) {
    return {
      valid: false,
      checksumError: `checksum character should be "${expected}" but the document shows "${actual}"`,
      stateCode: gstin.slice(0, 2),
    };
  }
  return { valid: true, stateCode: gstin.slice(0, 2) };
}

/** Published GSTIN checksum: mod-36 with alternating 1/2 factors and digit folding. */
export function gstinChecksumChar(first14: string): string {
  let factor = 1;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GST_ALPHABET.indexOf(first14[i]);
    if (value < 0) return "?";
    const product = value * factor;
    sum += Math.floor(product / 36) + (product % 36); // digit folding in base 36
    factor = factor === 1 ? 2 : 1;
  }
  const checkDigit = (36 - (sum % 36)) % 36;
  return GST_ALPHABET[checkDigit];
}

/** Build a demo GSTIN with a correct checksum (never a real registered GSTIN). */
export function makeDemoGstin(stateCode: string, pan: string, entity = "1"): string {
  const first14 = `${stateCode}${pan}${entity}Z`;
  return `${first14}${gstinChecksumChar(first14)}`;
}

/** Scan free text for any standalone 15-char GSTIN-shaped token. */
export function findGstinInText(text: string): string | null {
  const match = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z])\b/.exec(
    text.toUpperCase()
  );
  return match ? match[1] : null;
}

// ---------------------------------------------------------------------------
// Order-id / invoice-number format validation
// ---------------------------------------------------------------------------

export interface FormatValidation {
  matches: boolean;
  formatNote: string;
}

export function validateOrderIdFormat(
  orderId: string,
  retailerId: string | null
): FormatValidation | null {
  const profile = retailerId ? findRetailer(retailerId) : null;
  if (!profile?.orderId) return null; // no confident format knowledge
  const matches = profile.orderId.pattern.test(orderId.trim());
  return { matches, formatNote: profile.orderId.formatNote };
}

export function validateInvoiceNumberFormat(
  invoiceNumber: string,
  retailerId: string | null
): FormatValidation | null {
  const profile = retailerId ? findRetailer(retailerId) : null;
  if (!profile?.invoiceNumber) return null;
  const matches = profile.invoiceNumber.pattern.test(invoiceNumber.trim());
  return { matches, formatNote: profile.invoiceNumber.formatNote };
}

// ---------------------------------------------------------------------------
// GST rate sanity
// ---------------------------------------------------------------------------

/** Standard Indian GST slabs (percentage). */
export const GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28];

/**
 * Check whether the implied tax rate (tax / taxable value) is a standard slab.
 * Returns the nearest slab when within tolerance, else null.
 */
export function nearestGstSlab(
  taxable: number,
  tax: number
): { slab: number; impliedRate: number } | null {
  if (taxable <= 0) return null;
  const impliedRate = (tax / taxable) * 100;
  const nearest = GST_SLABS.reduce((best, slab) =>
    Math.abs(slab - impliedRate) < Math.abs(best - impliedRate) ? slab : best
  );
  return Math.abs(nearest - impliedRate) <= 0.75 ? { slab: nearest, impliedRate } : null;
}
