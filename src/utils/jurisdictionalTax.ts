export interface TaxJurisdictionResult {
  zipCode: string;
  city: string;
  county: string;
  stateCode: string;
  stateName: string;
  stateRate: number;
  countyRate: number;
  cityRate: number;
  specialDistrictRate: number;
  combinedRate: number;
  taxabilityRule: string;
  notes: string;
  source: 'exact-venue-zip' | 'zip-prefix-jurisdiction' | 'state-baseline';
  calculatedAt: string;
  taxExemptOverride?: boolean;
}

interface StateTaxRule {
  name: string;
  stateRate: number;
  avgLocalRate: number;
  taxabilityRule: string;
  notes: string;
}

export const STATE_TAX_RULES: Record<string, StateTaxRule> = {
  AL: { name: 'Alabama', stateRate: 4.0, avgLocalRate: 5.29, taxabilityRule: 'AV Rentals Taxable · Separate Labor Exempt', notes: 'Local county/municipal rental privilege taxes apply.' },
  AK: { name: 'Alaska', stateRate: 0.0, avgLocalRate: 1.82, taxabilityRule: 'No State Sales Tax · Municipal Local Tax Possible', notes: 'Anchorage & Fairbanks 0%; Juneau 5%.' },
  AZ: { name: 'Arizona', stateRate: 5.6, avgLocalRate: 2.78, taxabilityRule: 'Transaction Privilege Tax on Tangible Rentals', notes: 'State TPT 5.6% plus county and city privilege tax.' },
  AR: { name: 'Arkansas', stateRate: 6.5, avgLocalRate: 2.95, taxabilityRule: 'Short-Term Equipment Rentals Taxable', notes: 'Includes 1% short-term rental tax on certain gear.' },
  CA: { name: 'California', stateRate: 7.25, avgLocalRate: 1.6, taxabilityRule: 'Equipment & Damage Waiver Taxable · Tech Labor Exempt', notes: 'Mandatory state 6.0% + 1.25% local + district add-ons.' },
  CO: { name: 'Colorado', stateRate: 2.9, avgLocalRate: 4.91, taxabilityRule: 'AV Rentals Taxable · Delivery & Crew Labor Exempt', notes: 'Home-rule cities administer local sales tax.' },
  CT: { name: 'Connecticut', stateRate: 6.35, avgLocalRate: 0.0, taxabilityRule: 'Equipment Rentals Taxable at Statewide Rate', notes: 'Single statewide 6.35% rate with no local surtaxes.' },
  DE: { name: 'Delaware', stateRate: 0.0, avgLocalRate: 0.0, taxabilityRule: 'No State or Local Sales Tax', notes: 'Delaware imposes 0% sales tax (gross receipts paid by vendor).' },
  DC: { name: 'District of Columbia', stateRate: 6.0, avgLocalRate: 0.0, taxabilityRule: 'AV Rentals Taxable at 6.0% · Setup Labor Separate', notes: 'Standard DC sales & use tax applies to tangible rentals.' },
  FL: { name: 'Florida', stateRate: 6.0, avgLocalRate: 1.0, taxabilityRule: 'AV Rentals Taxable · Discretionary County Surtax Applies', notes: 'County discretionary surtax applies up to $5,000 per item/lease.' },
  GA: { name: 'Georgia', stateRate: 4.0, avgLocalRate: 3.38, taxabilityRule: 'Equipment Rentals Taxable · Separately Stated Crew Exempt', notes: 'Local LOST/SPLOST/TSPLOST county rates apply.' },
  HI: { name: 'Hawaii', stateRate: 4.0, avgLocalRate: 0.5, taxabilityRule: 'General Excise Tax (GET) Applies to Rentals & Services', notes: '4.0% state GET + 0.5% county surcharge (Oahu/Hawaii/Kauai/Maui).' },
  ID: { name: 'Idaho', stateRate: 6.0, avgLocalRate: 0.03, taxabilityRule: 'AV Equipment Rentals Taxable at 6.0%', notes: 'Resort cities may add 1–3% local option tax.' },
  IL: { name: 'Illinois', stateRate: 6.25, avgLocalRate: 2.6, taxabilityRule: 'ROT & Personal Property Lease Tax May Apply', notes: 'Chicago imposes Home Rule & MPEA venue food/lease rules.' },
  IN: { name: 'Indiana', stateRate: 7.0, avgLocalRate: 0.0, taxabilityRule: 'Tangible AV Rentals Taxable at 7.0%', notes: 'Single statewide rate; no local municipal sales tax.' },
  IA: { name: 'Iowa', stateRate: 6.0, avgLocalRate: 0.94, taxabilityRule: 'Equipment Rentals Taxable · 1% Local Option', notes: '6.0% state plus up to 1.0% LOST.' },
  KS: { name: 'Kansas', stateRate: 6.5, avgLocalRate: 2.25, taxabilityRule: 'Rentals & Installation Taxable', notes: 'Destination-based state + county + city sales tax.' },
  KY: { name: 'Kentucky', stateRate: 6.0, avgLocalRate: 0.0, taxabilityRule: 'Tangible Equipment Rentals Taxable at 6.0%', notes: 'Single statewide 6.0% rate.' },
  LA: { name: 'Louisiana', stateRate: 4.45, avgLocalRate: 5.1, taxabilityRule: 'Parish-Administered Combined State & Local Tax', notes: 'Orleans & Jefferson parishes carry ~5.0% local rate.' },
  ME: { name: 'Maine', stateRate: 5.5, avgLocalRate: 0.0, taxabilityRule: 'AV Equipment Rentals Taxable at 5.5%', notes: 'Statewide flat rate.' },
  MD: { name: 'Maryland', stateRate: 6.0, avgLocalRate: 0.0, taxabilityRule: 'AV Equipment Rentals Taxable at 6.0%', notes: 'No local county or city sales taxes.' },
  MA: { name: 'Massachusetts', stateRate: 6.25, avgLocalRate: 0.0, taxabilityRule: 'AV Rentals Taxable at 6.25% · Crew Labor Exempt', notes: 'Single statewide rate; separately stated operator labor exempt.' },
  MI: { name: 'Michigan', stateRate: 6.0, avgLocalRate: 0.0, taxabilityRule: 'Equipment Rentals Taxable at 6.0%', notes: 'Statewide 6.0% rate; no local sales taxes.' },
  MN: { name: 'Minnesota', stateRate: 6.875, avgLocalRate: 1.15, taxabilityRule: 'Rentals Taxable · Twin Cities & Duluth Add Transit/Local', notes: 'Includes 0.75%–1.0% Metro Area transit & housing tax where applicable.' },
  MS: { name: 'Mississippi', stateRate: 7.0, avgLocalRate: 0.07, taxabilityRule: 'AV Rentals Taxable at 7.0%', notes: 'Statewide 7.0% rate (Tupelo/Jackson special tourism add-ons exist).' },
  MO: { name: 'Missouri', stateRate: 4.225, avgLocalRate: 4.15, taxabilityRule: 'Destination/Origin Local County & City Tax Applies', notes: 'Combined municipal + CID/TDD rates apply.' },
  MT: { name: 'Montana', stateRate: 0.0, avgLocalRate: 0.0, taxabilityRule: 'No State or General Local Sales Tax', notes: '0% general sales tax statewide.' },
  NE: { name: 'Nebraska', stateRate: 5.5, avgLocalRate: 1.47, taxabilityRule: 'AV Rentals Taxable · Municipal Tax Applies', notes: 'Omaha & Lincoln add 1.5%–1.75% city tax.' },
  NV: { name: 'Nevada', stateRate: 6.85, avgLocalRate: 1.4, taxabilityRule: 'Short-Term Equipment Leases Taxable at Combined Rate', notes: 'Clark County (Las Vegas) combined 8.375%; Washoe (Reno) 8.265%.' },
  NH: { name: 'New Hampshire', stateRate: 0.0, avgLocalRate: 0.0, taxabilityRule: 'No State or Local Sales Tax', notes: '0% general sales tax on equipment rentals.' },
  NJ: { name: 'New Jersey', stateRate: 6.625, avgLocalRate: 0.0, taxabilityRule: 'Equipment Rentals Taxable at 6.625% (3.3125% UEZ)', notes: 'Atlantic City / UEZ zones may qualify for reduced rates.' },
  NM: { name: 'New Mexico', stateRate: 4.875, avgLocalRate: 2.74, taxabilityRule: 'Gross Receipts Tax (GRT) Applies by Venue Location', notes: 'Destination-based GRT covers rentals and onsite services.' },
  NY: { name: 'New York', stateRate: 4.0, avgLocalRate: 4.53, taxabilityRule: 'AV Rentals & Damage Waiver Taxable · Operators Exempt', notes: 'NYC adds 4.5% city + 0.375% MCTD = 8.875%.' },
  NC: { name: 'North Carolina', stateRate: 4.75, avgLocalRate: 2.25, taxabilityRule: 'Rentals Taxable · County & Transit Local Taxes Apply', notes: 'Mecklenburg (Charlotte) 7.25%; Wake (Raleigh) 7.25%.' },
  ND: { name: 'North Dakota', stateRate: 5.0, avgLocalRate: 2.04, taxabilityRule: 'Equipment Rentals Taxable · City Local Rate Applies', notes: 'Fargo/Bismarck combined 7.0%–7.5%.' },
  OH: { name: 'Ohio', stateRate: 5.75, avgLocalRate: 1.49, taxabilityRule: 'AV Equipment Rentals Taxable at County Combined Rate', notes: 'State 5.75% + County/Transit 1.25%–2.25%.' },
  OK: { name: 'Oklahoma', stateRate: 4.5, avgLocalRate: 4.49, taxabilityRule: 'Municipal & County Rates Combine on Rentals', notes: 'OKC & Tulsa ~8.517%–8.625% combined.' },
  OR: { name: 'Oregon', stateRate: 0.0, avgLocalRate: 0.0, taxabilityRule: 'No State or Local Sales Tax', notes: '0% sales tax statewide on AV rentals and integration.' },
  PA: { name: 'Pennsylvania', stateRate: 6.0, avgLocalRate: 0.34, taxabilityRule: 'Equipment Rentals Taxable · 2% Philadelphia / 1% Allegheny', notes: '6.0% statewide; 8.0% Philadelphia; 7.0% Pittsburgh.' },
  RI: { name: 'Rhode Island', stateRate: 7.0, avgLocalRate: 0.0, taxabilityRule: 'Equipment Rentals Taxable at 7.0%', notes: 'Single statewide rate.' },
  SC: { name: 'South Carolina', stateRate: 6.0, avgLocalRate: 1.5, taxabilityRule: 'AV Rentals Taxable · Local County Option Applies', notes: 'Charleston/Richland/Horry 8.0%–9.0% combined.' },
  SD: { name: 'South Dakota', stateRate: 4.2, avgLocalRate: 1.91, taxabilityRule: 'AV Rentals & Event Services Taxable', notes: 'State 4.2% + municipal 2.0% typical.' },
  TN: { name: 'Tennessee', stateRate: 7.0, avgLocalRate: 2.55, taxabilityRule: 'Equipment Rentals Taxable · Local Option Tax Caps Apply', notes: 'Nashville (Davidson) 9.25%; Memphis (Shelby) 9.75%.' },
  TX: { name: 'Texas', stateRate: 6.25, avgLocalRate: 1.95, taxabilityRule: 'AV Rentals & Damage Waiver Taxable · Tech Labor Exempt', notes: 'Combined municipal + transit cap at 8.25% statewide max.' },
  UT: { name: 'Utah', stateRate: 4.85, avgLocalRate: 2.4, taxabilityRule: 'Combined State, Local & Transit Tax on Rentals', notes: 'Salt Lake City 7.75%; Park City 9.05%.' },
  VT: { name: 'Vermont', stateRate: 6.0, avgLocalRate: 0.36, taxabilityRule: 'Tangible Rentals Taxable · 1% Local Option in Select Towns', notes: 'Burlington 7.0%.' },
  VA: { name: 'Virginia', stateRate: 4.3, avgLocalRate: 1.45, taxabilityRule: '1.0% Local + Regional NoVA/Hampton Roads Surcharges', notes: '5.3% standard; 6.0% Northern VA & Hampton Roads; 7.0% Historic Triangle.' },
  WA: { name: 'Washington', stateRate: 6.5, avgLocalRate: 2.9, taxabilityRule: 'Destination-Based Retail Tax on Rentals & Labor', notes: 'Seattle 10.35%; Bellevue 10.20%; Tacoma 10.30%.' },
  WV: { name: 'West Virginia', stateRate: 6.0, avgLocalRate: 0.57, taxabilityRule: 'AV Rentals Taxable · 1% Municipal Tax in Select Cities', notes: 'Charleston/Morgantown 7.0%.' },
  WI: { name: 'Wisconsin', stateRate: 5.0, avgLocalRate: 0.7, taxabilityRule: 'Equipment Rentals Taxable · Milwaukee 7.9% Combined', notes: '5.0% state + 0.5% county (2.0% City of Milwaukee).' },
  WY: { name: 'Wyoming', stateRate: 4.0, avgLocalRate: 1.44, taxabilityRule: 'AV Rentals Taxable · County Specific-Purpose Rates', notes: 'Teton County (Jackson) 6.0%; Cheyenne 6.0%.' },
};

interface ExactZipJurisdiction {
  city: string;
  county: string;
  stateCode: string;
  stateRate: number;
  countyRate: number;
  cityRate: number;
  specialDistrictRate: number;
  notes?: string;
}

// High-precision dataset for major US convention centers, production hubs, and metro ZIPs
const EXACT_VENUE_ZIPS: Record<string, ExactZipJurisdiction> = {
  // San Francisco Bay Area (Moscone Center, Chase Center, Silicon Valley)
  '94103': { city: 'San Francisco', county: 'San Francisco County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.25, specialDistrictRate: 1.125, notes: 'Moscone Center South/North/West jurisdictional district.' },
  '94102': { city: 'San Francisco', county: 'San Francisco County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.25, specialDistrictRate: 1.125, notes: 'Civic Center / Bill Graham Auditorium district.' },
  '94105': { city: 'San Francisco', county: 'San Francisco County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.25, specialDistrictRate: 1.125, notes: 'SoMa / Financial District corporate hubs.' },
  '94107': { city: 'San Francisco', county: 'San Francisco County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.25, specialDistrictRate: 1.125, notes: 'Chase Center / Mission Bay events.' },
  '94158': { city: 'San Francisco', county: 'San Francisco County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.25, specialDistrictRate: 1.125, notes: 'Mission Bay Convention & Arena District.' },
  '95113': { city: 'San Jose', county: 'Santa Clara County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.25, specialDistrictRate: 1.875, notes: 'San Jose McEnery Convention Center.' },
  '95054': { city: 'Santa Clara', county: 'Santa Clara County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 1.875, notes: 'Santa Clara Convention Center / Levi’s Stadium.' },
  '94612': { city: 'Oakland', county: 'Alameda County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 3.0, notes: 'Oakland Convention Center (10.25% combined).' },
  // Los Angeles, Anaheim, San Diego
  '90015': { city: 'Los Angeles', county: 'Los Angeles County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 2.5, notes: 'Los Angeles Convention Center / L.A. Live (9.75%).' },
  '90012': { city: 'Los Angeles', county: 'Los Angeles County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 2.5 },
  '90028': { city: 'Hollywood', county: 'Los Angeles County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 2.5, notes: 'Dolby Theatre / Hollywood Production Corridor.' },
  '90210': { city: 'Beverly Hills', county: 'Los Angeles County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 2.5 },
  '90401': { city: 'Santa Monica', county: 'Los Angeles County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.5, specialDistrictRate: 2.75, notes: 'Santa Monica local district (10.50%).' },
  '92802': { city: 'Anaheim', county: 'Orange County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 0.5, notes: 'Anaheim Convention Center / Resort District (7.75%).' },
  '92101': { city: 'San Diego', county: 'San Diego County', stateCode: 'CA', stateRate: 6.0, countyRate: 1.25, cityRate: 0.0, specialDistrictRate: 0.5, notes: 'San Diego Convention Center / Gaslamp (7.75%).' },
  // Las Vegas & Reno
  '89109': { city: 'Las Vegas', county: 'Clark County', stateCode: 'NV', stateRate: 6.85, countyRate: 1.525, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Las Vegas Convention Center (LVCC) / Venetian Expo / Strip.' },
  '89101': { city: 'Las Vegas', county: 'Clark County', stateCode: 'NV', stateRate: 6.85, countyRate: 1.525, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Downtown Las Vegas / World Market Center.' },
  '89119': { city: 'Las Vegas', county: 'Clark County', stateCode: 'NV', stateRate: 6.85, countyRate: 1.525, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Mandalay Bay Convention Center / South Strip.' },
  '89502': { city: 'Reno', county: 'Washoe County', stateCode: 'NV', stateRate: 6.85, countyRate: 1.415, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Reno-Sparks Convention Center (8.265%).' },
  // New York City
  '10001': { city: 'New York', county: 'New York County (Manhattan)', stateCode: 'NY', stateRate: 4.0, countyRate: 0.0, cityRate: 4.5, specialDistrictRate: 0.375, notes: 'Javits Center / Hudson Yards / MSG (8.875%).' },
  '10019': { city: 'New York', county: 'New York County (Manhattan)', stateCode: 'NY', stateRate: 4.0, countyRate: 0.0, cityRate: 4.5, specialDistrictRate: 0.375, notes: 'Midtown West / Ziegfeld Ballroom (8.875%).' },
  '10036': { city: 'New York', county: 'New York County (Manhattan)', stateCode: 'NY', stateRate: 4.0, countyRate: 0.0, cityRate: 4.5, specialDistrictRate: 0.375, notes: 'Times Square / Marriott Marquis (8.875%).' },
  '11201': { city: 'Brooklyn', county: 'Kings County', stateCode: 'NY', stateRate: 4.0, countyRate: 0.0, cityRate: 4.5, specialDistrictRate: 0.375, notes: 'Brooklyn Navy Yard / Barclays (8.875%).' },
  // Florida (Orlando, Miami, Tampa)
  '32819': { city: 'Orlando', county: 'Orange County', stateCode: 'FL', stateRate: 6.0, countyRate: 0.5, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Orange County Convention Center / I-Drive (6.50%).' },
  '32801': { city: 'Orlando', county: 'Orange County', stateCode: 'FL', stateRate: 6.0, countyRate: 0.5, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Downtown Orlando / Dr. Phillips Center (6.50%).' },
  '33139': { city: 'Miami Beach', county: 'Miami-Dade County', stateCode: 'FL', stateRate: 6.0, countyRate: 1.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Miami Beach Convention Center (7.00%).' },
  '33131': { city: 'Miami', county: 'Miami-Dade County', stateCode: 'FL', stateRate: 6.0, countyRate: 1.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Brickell / Downtown Miami (7.00%).' },
  '33602': { city: 'Tampa', county: 'Hillsborough County', stateCode: 'FL', stateRate: 6.0, countyRate: 1.5, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Tampa Convention Center (7.50%).' },
  // Texas (Austin, Dallas, Houston, San Antonio)
  '78701': { city: 'Austin', county: 'Travis County', stateCode: 'TX', stateRate: 6.25, countyRate: 0.0, cityRate: 1.0, specialDistrictRate: 1.0, notes: 'Austin Convention Center / CapMetro MTA (8.25%).' },
  '75202': { city: 'Dallas', county: 'Dallas County', stateCode: 'TX', stateRate: 6.25, countyRate: 0.0, cityRate: 1.0, specialDistrictRate: 1.0, notes: 'Kay Bailey Hutchison Convention Center / DART (8.25%).' },
  '77010': { city: 'Houston', county: 'Harris County', stateCode: 'TX', stateRate: 6.25, countyRate: 0.0, cityRate: 1.0, specialDistrictRate: 1.0, notes: 'George R. Brown Convention Center / METRO (8.25%).' },
  '78205': { city: 'San Antonio', county: 'Bexar County', stateCode: 'TX', stateRate: 6.25, countyRate: 0.0, cityRate: 1.0, specialDistrictRate: 1.0, notes: 'Henry B. Gonzalez Convention Center (8.25%).' },
  // Illinois (Chicago)
  '60616': { city: 'Chicago', county: 'Cook County', stateCode: 'IL', stateRate: 6.25, countyRate: 1.75, cityRate: 1.25, specialDistrictRate: 1.0, notes: 'McCormick Place / RTA Special District (10.25%).' },
  '60601': { city: 'Chicago', county: 'Cook County', stateCode: 'IL', stateRate: 6.25, countyRate: 1.75, cityRate: 1.25, specialDistrictRate: 1.0, notes: 'Chicago Loop / Navy Pier Corridor (10.25%).' },
  '60018': { city: 'Rosemont', county: 'Cook County', stateCode: 'IL', stateRate: 6.25, countyRate: 1.75, cityRate: 1.25, specialDistrictRate: 1.0, notes: 'Donald E. Stephens Convention Center (10.25%).' },
  // Georgia (Atlanta)
  '30313': { city: 'Atlanta', county: 'Fulton County', stateCode: 'GA', stateRate: 4.0, countyRate: 3.0, cityRate: 1.4, specialDistrictRate: 0.5, notes: 'Georgia World Congress Center / MARTA (8.90%).' },
  '30303': { city: 'Atlanta', county: 'Fulton County', stateCode: 'GA', stateRate: 4.0, countyRate: 3.0, cityRate: 1.4, specialDistrictRate: 0.5, notes: 'Downtown Atlanta / AmericasMart (8.90%).' },
  // Massachusetts (Boston)
  '02210': { city: 'Boston', county: 'Suffolk County', stateCode: 'MA', stateRate: 6.25, countyRate: 0.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Boston Convention & Exhibition Center (BCEC / Seaport).' },
  '02116': { city: 'Boston', county: 'Suffolk County', stateCode: 'MA', stateRate: 6.25, countyRate: 0.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Hynes Convention Center / Back Bay.' },
  // Washington (Seattle, Bellevue)
  '98101': { city: 'Seattle', county: 'King County', stateCode: 'WA', stateRate: 6.5, countyRate: 1.0, cityRate: 1.45, specialDistrictRate: 1.4, notes: 'Seattle Convention Center Arch & Summit (10.35%).' },
  '98004': { city: 'Bellevue', county: 'King County', stateCode: 'WA', stateRate: 6.5, countyRate: 1.0, cityRate: 1.3, specialDistrictRate: 1.4, notes: 'Meydenbauer Center / Bellevue (10.20%).' },
  // Colorado (Denver)
  '80202': { city: 'Denver', county: 'Denver County', stateCode: 'CO', stateRate: 2.9, countyRate: 0.0, cityRate: 5.15, specialDistrictRate: 1.1, notes: 'Colorado Convention Center / RTD & SCFD (9.15%).' },
  // Arizona (Phoenix, Scottsdale)
  '85004': { city: 'Phoenix', county: 'Maricopa County', stateCode: 'AZ', stateRate: 5.6, countyRate: 0.7, cityRate: 2.3, specialDistrictRate: 0.0, notes: 'Phoenix Convention Center (8.60%).' },
  '85251': { city: 'Scottsdale', county: 'Maricopa County', stateCode: 'AZ', stateRate: 5.6, countyRate: 0.7, cityRate: 1.75, specialDistrictRate: 0.0, notes: 'Scottsdale Resort & Old Town Event Hubs (8.05%).' },
  // Tennessee (Nashville)
  '37203': { city: 'Nashville', county: 'Davidson County', stateCode: 'TN', stateRate: 7.0, countyRate: 2.25, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Music City Center / Downtown Nashville (9.25%).' },
  // Louisiana (New Orleans)
  '70130': { city: 'New Orleans', county: 'Orleans Parish', stateCode: 'LA', stateRate: 4.45, countyRate: 0.0, cityRate: 5.0, specialDistrictRate: 0.0, notes: 'Ernest N. Morial Convention Center (9.45%).' },
  // Pennsylvania (Philadelphia)
  '19107': { city: 'Philadelphia', county: 'Philadelphia County', stateCode: 'PA', stateRate: 6.0, countyRate: 0.0, cityRate: 2.0, specialDistrictRate: 0.0, notes: 'Pennsylvania Convention Center (8.00%).' },
  // Washington, DC
  '20001': { city: 'Washington', county: 'District of Columbia', stateCode: 'DC', stateRate: 6.0, countyRate: 0.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Walter E. Washington Convention Center (6.00%).' },
  // Oregon (Portland - 0% Sales Tax)
  '97232': { city: 'Portland', county: 'Multnomah County', stateCode: 'OR', stateRate: 0.0, countyRate: 0.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Oregon Convention Center (0.00% Sales Tax Jurisdiction).' },
  // Minnesota (Minneapolis)
  '55403': { city: 'Minneapolis', county: 'Hennepin County', stateCode: 'MN', stateRate: 6.875, countyRate: 1.15, cityRate: 0.5, specialDistrictRate: 0.5, notes: 'Minneapolis Convention Center (9.025%).' },
  // Utah (Salt Lake City)
  '84101': { city: 'Salt Lake City', county: 'Salt Lake County', stateCode: 'UT', stateRate: 4.85, countyRate: 1.25, cityRate: 1.0, specialDistrictRate: 0.65, notes: 'Salt Palace Convention Center (7.75%).' },
  // North Carolina (Charlotte)
  '28202': { city: 'Charlotte', county: 'Mecklenburg County', stateCode: 'NC', stateRate: 4.75, countyRate: 2.0, cityRate: 0.0, specialDistrictRate: 0.5, notes: 'Charlotte Convention Center (7.25%).' },
  // Indiana (Indianapolis)
  '46225': { city: 'Indianapolis', county: 'Marion County', stateCode: 'IN', stateRate: 7.0, countyRate: 0.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Indiana Convention Center & Lucas Oil (7.00%).' },
  // Michigan (Detroit)
  '48226': { city: 'Detroit', county: 'Wayne County', stateCode: 'MI', stateRate: 6.0, countyRate: 0.0, cityRate: 0.0, specialDistrictRate: 0.0, notes: 'Huntington Place Convention Center (6.00%).' },
};

// USPS 3-digit ZIP prefix ranges -> State code + Metro Region
const ZIP3_RANGES: Array<{ min: number; max: number; stateCode: string; cityHint?: string; countyHint?: string }> = [
  { min: 5, max: 5, stateCode: 'NY', cityHint: 'Holtsville', countyHint: 'Suffolk County' },
  { min: 10, max: 27, stateCode: 'MA', cityHint: 'Greater Boston / MA', countyHint: 'Massachusetts Municipality' },
  { min: 28, max: 29, stateCode: 'RI', cityHint: 'Providence Metro', countyHint: 'Providence County' },
  { min: 30, max: 38, stateCode: 'NH', cityHint: 'New Hampshire', countyHint: 'Tax-Free NH Jurisdiction' },
  { min: 39, max: 49, stateCode: 'ME', cityHint: 'Maine', countyHint: 'Cumberland / State' },
  { min: 50, max: 59, stateCode: 'VT', cityHint: 'Vermont', countyHint: 'Chittenden / State' },
  { min: 60, max: 69, stateCode: 'CT', cityHint: 'Connecticut', countyHint: 'Hartford / Fairfield' },
  { min: 70, max: 89, stateCode: 'NJ', cityHint: 'New Jersey', countyHint: 'New Jersey Jurisdiction' },
  { min: 100, max: 149, stateCode: 'NY', cityHint: 'New York State', countyHint: 'NY Local County' },
  { min: 150, max: 196, stateCode: 'PA', cityHint: 'Pennsylvania', countyHint: 'PA County' },
  { min: 197, max: 199, stateCode: 'DE', cityHint: 'Delaware', countyHint: 'New Castle County (0% Tax)' },
  { min: 200, max: 200, stateCode: 'DC', cityHint: 'Washington', countyHint: 'District of Columbia' },
  { min: 201, max: 201, stateCode: 'VA', cityHint: 'Northern Virginia', countyHint: 'Loudoun / Fairfax County' },
  { min: 202, max: 205, stateCode: 'DC', cityHint: 'Washington', countyHint: 'District of Columbia' },
  { min: 206, max: 219, stateCode: 'MD', cityHint: 'Maryland', countyHint: 'MD Jurisdiction' },
  { min: 220, max: 246, stateCode: 'VA', cityHint: 'Virginia', countyHint: 'VA Locality' },
  { min: 247, max: 268, stateCode: 'WV', cityHint: 'West Virginia', countyHint: 'WV County' },
  { min: 270, max: 289, stateCode: 'NC', cityHint: 'North Carolina', countyHint: 'NC County' },
  { min: 290, max: 299, stateCode: 'SC', cityHint: 'South Carolina', countyHint: 'SC County' },
  { min: 300, max: 319, stateCode: 'GA', cityHint: 'Georgia', countyHint: 'GA County' },
  { min: 320, max: 349, stateCode: 'FL', cityHint: 'Florida', countyHint: 'FL County' },
  { min: 350, max: 369, stateCode: 'AL', cityHint: 'Alabama', countyHint: 'AL County' },
  { min: 370, max: 385, stateCode: 'TN', cityHint: 'Tennessee', countyHint: 'TN County' },
  { min: 386, max: 397, stateCode: 'MS', cityHint: 'Mississippi', countyHint: 'MS County' },
  { min: 398, max: 399, stateCode: 'GA', cityHint: 'Atlanta / Georgia', countyHint: 'GA County' },
  { min: 400, max: 427, stateCode: 'KY', cityHint: 'Kentucky', countyHint: 'KY Jurisdiction' },
  { min: 430, max: 459, stateCode: 'OH', cityHint: 'Ohio', countyHint: 'OH County' },
  { min: 460, max: 479, stateCode: 'IN', cityHint: 'Indiana', countyHint: 'IN Jurisdiction' },
  { min: 480, max: 499, stateCode: 'MI', cityHint: 'Michigan', countyHint: 'MI Jurisdiction' },
  { min: 500, max: 528, stateCode: 'IA', cityHint: 'Iowa', countyHint: 'IA County' },
  { min: 530, max: 549, stateCode: 'WI', cityHint: 'Wisconsin', countyHint: 'WI County' },
  { min: 550, max: 567, stateCode: 'MN', cityHint: 'Minnesota', countyHint: 'MN County' },
  { min: 570, max: 577, stateCode: 'SD', cityHint: 'South Dakota', countyHint: 'SD Municipality' },
  { min: 580, max: 588, stateCode: 'ND', cityHint: 'North Dakota', countyHint: 'ND Municipality' },
  { min: 590, max: 599, stateCode: 'MT', cityHint: 'Montana', countyHint: 'Tax-Free MT Jurisdiction' },
  { min: 600, max: 629, stateCode: 'IL', cityHint: 'Illinois', countyHint: 'IL County' },
  { min: 630, max: 658, stateCode: 'MO', cityHint: 'Missouri', countyHint: 'MO County' },
  { min: 660, max: 679, stateCode: 'KS', cityHint: 'Kansas', countyHint: 'KS County' },
  { min: 680, max: 693, stateCode: 'NE', cityHint: 'Nebraska', countyHint: 'NE County' },
  { min: 700, max: 714, stateCode: 'LA', cityHint: 'Louisiana', countyHint: 'LA Parish' },
  { min: 716, max: 729, stateCode: 'AR', cityHint: 'Arkansas', countyHint: 'AR County' },
  { min: 730, max: 749, stateCode: 'OK', cityHint: 'Oklahoma', countyHint: 'OK County' },
  { min: 750, max: 799, stateCode: 'TX', cityHint: 'Texas', countyHint: 'TX Municipality' },
  { min: 800, max: 816, stateCode: 'CO', cityHint: 'Colorado', countyHint: 'CO Municipality' },
  { min: 820, max: 831, stateCode: 'WY', cityHint: 'Wyoming', countyHint: 'WY County' },
  { min: 832, max: 838, stateCode: 'ID', cityHint: 'Idaho', countyHint: 'ID Jurisdiction' },
  { min: 840, max: 847, stateCode: 'UT', cityHint: 'Utah', countyHint: 'UT County' },
  { min: 850, max: 865, stateCode: 'AZ', cityHint: 'Arizona', countyHint: 'AZ Municipality' },
  { min: 870, max: 884, stateCode: 'NM', cityHint: 'New Mexico', countyHint: 'NM GRT District' },
  { min: 885, max: 885, stateCode: 'TX', cityHint: 'El Paso', countyHint: 'El Paso County' },
  { min: 889, max: 898, stateCode: 'NV', cityHint: 'Nevada', countyHint: 'NV County' },
  { min: 900, max: 961, stateCode: 'CA', cityHint: 'California', countyHint: 'CA County' },
  { min: 967, max: 968, stateCode: 'HI', cityHint: 'Hawaii', countyHint: 'HI County' },
  { min: 970, max: 979, stateCode: 'OR', cityHint: 'Oregon', countyHint: 'Tax-Free OR Jurisdiction' },
  { min: 980, max: 994, stateCode: 'WA', cityHint: 'Washington', countyHint: 'WA Destination District' },
  { min: 995, max: 999, stateCode: 'AK', cityHint: 'Alaska', countyHint: 'AK Borough' },
];

export const POPULAR_CONVENTION_ZIP_PRESETS: Array<{ zip: string; label: string }> = [
  { zip: '94103', label: 'San Francisco, CA (Moscone)' },
  { zip: '89109', label: 'Las Vegas, NV (LVCC / Strip)' },
  { zip: '10001', label: 'New York, NY (Javits)' },
  { zip: '32819', label: 'Orlando, FL (OCCC)' },
  { zip: '60616', label: 'Chicago, IL (McCormick)' },
  { zip: '78701', label: 'Austin, TX (Downtown)' },
  { zip: '90015', label: 'Los Angeles, CA (LACC)' },
  { zip: '30313', label: 'Atlanta, GA (GWCC)' },
  { zip: '98101', label: 'Seattle, WA (SCC)' },
  { zip: '97232', label: 'Portland, OR (0% Tax)' },
];

export function extractZipFromText(input: string): string | null {
  if (!input) return null;
  const match = input.match(/\b(\d{5})(?:-\d{4})?\b/);
  return match ? match[1] : null;
}

export function normalizeZipInput(input: string): string {
  return (input || '').replace(/\D/g, '').slice(0, 5);
}

export function lookupJurisdictionalTaxByZip(rawZip: string): TaxJurisdictionResult | null {
  const zip = normalizeZipInput(rawZip);
  if (zip.length !== 5) return null;

  const nowIso = new Date().toISOString();

  // 1. Exact venue/metro ZIP match
  const exact = EXACT_VENUE_ZIPS[zip];
  if (exact) {
    const stateRule = STATE_TAX_RULES[exact.stateCode];
    const combinedRate = Number(
      (
        exact.stateRate +
        exact.countyRate +
        exact.cityRate +
        exact.specialDistrictRate
      ).toFixed(3)
    );
    return {
      zipCode: zip,
      city: exact.city,
      county: exact.county,
      stateCode: exact.stateCode,
      stateName: stateRule?.name || exact.stateCode,
      stateRate: exact.stateRate,
      countyRate: exact.countyRate,
      cityRate: exact.cityRate,
      specialDistrictRate: exact.specialDistrictRate,
      combinedRate,
      taxabilityRule: stateRule?.taxabilityRule || 'Standard Commercial AV Taxability',
      notes: exact.notes || stateRule?.notes || '',
      source: 'exact-venue-zip',
      calculatedAt: nowIso,
    };
  }

  // 2. Prefix 3-digit USPS range match + refined regional overrides
  const zip3 = Number(zip.slice(0, 3));
  const prefixMatch = ZIP3_RANGES.find((r) => zip3 >= r.min && zip3 <= r.max);
  if (prefixMatch) {
    const stateRule = STATE_TAX_RULES[prefixMatch.stateCode];
    if (stateRule) {
      let countyRate = Number((stateRule.avgLocalRate * 0.6).toFixed(3));
      let cityRate = Number((stateRule.avgLocalRate * 0.4).toFixed(3));
      let specialDistrictRate = 0;
      let city = prefixMatch.cityHint || stateRule.name;
      let county = prefixMatch.countyHint || `${stateRule.name} Local District`;

      // Regional metro refinements by 3-digit ZIP prefix
      if (zip3 >= 940 && zip3 <= 944) {
        city = 'San Francisco Bay Peninsula';
        county = 'San Francisco / San Mateo County';
        countyRate = 1.25;
        cityRate = 0.25;
        specialDistrictRate = 1.625; // ~9.125% bay area avg
      } else if (zip3 >= 900 && zip3 <= 918) {
        city = 'Greater Los Angeles';
        county = 'Los Angeles County';
        countyRate = 1.25;
        cityRate = 0.0;
        specialDistrictRate = 2.5; // 9.75% LA County baseline
      } else if (zip3 >= 920 && zip3 <= 921) {
        city = 'San Diego Metro';
        county = 'San Diego County';
        countyRate = 1.25;
        cityRate = 0.0;
        specialDistrictRate = 0.5; // 7.75% SD County
      } else if (zip3 >= 100 && zip3 <= 104) {
        city = 'New York City';
        county = 'NYC Five Boroughs';
        countyRate = 0.0;
        cityRate = 4.5;
        specialDistrictRate = 0.375; // 8.875% NYC
      } else if (zip3 >= 606 && zip3 <= 608) {
        city = 'Chicago Metro';
        county = 'Cook County';
        countyRate = 1.75;
        cityRate = 1.25;
        specialDistrictRate = 1.0; // 10.25% Chicago
      } else if (zip3 === 891 || zip3 === 890) {
        city = 'Las Vegas Valley';
        county = 'Clark County';
        countyRate = 1.525;
        cityRate = 0.0;
        specialDistrictRate = 0.0; // 8.375% Clark County
      } else if (zip3 === 328 || zip3 === 347) {
        city = 'Orlando Metro';
        county = 'Orange / Osceola County';
        countyRate = 0.5;
        cityRate = 0.0;
        specialDistrictRate = 0.0;
      } else if (zip3 === 331) {
        city = 'Miami Metro';
        county = 'Miami-Dade County';
        countyRate = 1.0;
        cityRate = 0.0;
        specialDistrictRate = 0.0;
      } else if (zip3 === 752 || zip3 === 770 || zip3 === 787 || zip3 === 782) {
        city = 'Texas Major Metro';
        county = 'Municipal + Transit Authority';
        countyRate = 0.0;
        cityRate = 1.0;
        specialDistrictRate = 1.0; // 8.25%
      } else if (zip3 >= 980 && zip3 <= 981) {
        city = 'Puget Sound / Seattle';
        county = 'King County';
        countyRate = 1.0;
        cityRate = 1.3;
        specialDistrictRate = 1.4; // ~10.2%
      } else if (prefixMatch.stateCode === 'CA') {
        // CA statewide base is 7.25% (6.0% state + 1.25% uniform local) + district
        countyRate = 1.25;
        cityRate = 0.0;
        specialDistrictRate = 0.5;
      }

      const baseStateRate = prefixMatch.stateCode === 'CA' ? 6.0 : stateRule.stateRate;
      const combinedRate = Number(
        (baseStateRate + countyRate + cityRate + specialDistrictRate).toFixed(3)
      );

      return {
        zipCode: zip,
        city,
        county,
        stateCode: prefixMatch.stateCode,
        stateName: stateRule.name,
        stateRate: baseStateRate,
        countyRate,
        cityRate,
        specialDistrictRate,
        combinedRate,
        taxabilityRule: stateRule.taxabilityRule,
        notes: stateRule.notes,
        source: 'zip-prefix-jurisdiction',
        calculatedAt: nowIso,
      };
    }
  }

  // Fallback for valid 5-digit non-contiguous/territorial ZIPs
  return {
    zipCode: zip,
    city: 'US Territory / Special Postal',
    county: 'General Jurisdiction',
    stateCode: 'US',
    stateName: 'United States',
    stateRate: 0.0,
    countyRate: 0.0,
    cityRate: 0.0,
    specialDistrictRate: 0.0,
    combinedRate: 0.0,
    taxabilityRule: 'Verify Manual Rate for Special Postal Code',
    notes: 'APO/FPO or special US territory ZIP code detected.',
    source: 'state-baseline',
    calculatedAt: nowIso,
  };
}
