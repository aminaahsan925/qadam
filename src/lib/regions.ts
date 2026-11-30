/**
 * Pakistani provinces and regions. Many local scholarships are tied to a
 * domicile (PEEF → Punjab, Sindh Endowment Fund → Sindh, …), so the matcher
 * needs to know which region a student's city belongs to.
 */
export const REGIONS = ["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad", "Gilgit-Baltistan", "Azad Kashmir"] as const;
export type Region = (typeof REGIONS)[number];

const CITY_REGION: Record<string, Region> = {};
const add = (r: Region, cities: string) => cities.split(",").forEach((c) => (CITY_REGION[c.trim().toLowerCase()] = r));
add("Punjab", "lahore,faisalabad,rawalpindi,multan,gujranwala,sialkot,bahawalpur,sargodha,sheikhupura,jhang,gujrat,sahiwal,okara,kasur,rahim yar khan,dera ghazi khan,dg khan,chiniot,kamoke,mandi bahauddin,jhelum,sadiqabad,khanewal,hafizabad,muzaffargarh,khushab,attock,chakwal,mianwali,bahawalnagar,vehari,pakpattan,lodhran,layyah,toba tek singh,narowal,wah,taxila,murree");
add("Sindh", "karachi,hyderabad,sukkur,larkana,nawabshah,shaheed benazirabad,mirpur khas,mirpurkhas,jacobabad,shikarpur,khairpur,dadu,thatta,badin,sanghar,tando adam,tando allahyar,umerkot,ghotki,kashmore");
add("Khyber Pakhtunkhwa", "peshawar,mardan,abbottabad,swat,mingora,kohat,bannu,dera ismail khan,di khan,charsadda,nowshera,mansehra,swabi,haripur,chitral,dir,karak,lakki marwat,hangu,buner,malakand,battagram,tank");
add("Balochistan", "quetta,gwadar,turbat,khuzdar,sibi,zhob,chaman,loralai,hub,nushki,kharan,panjgur,mastung,kalat,dera murad jamali,ziarat");
add("Islamabad", "islamabad");
add("Gilgit-Baltistan", "gilgit,skardu,hunza,ghizer,ghanche,astore,diamer,chilas");
add("Azad Kashmir", "muzaffarabad,mirpur,kotli,bagh,rawalakot,bhimber,neelum,poonch");

const ALIASES: Record<string, Region> = {
  punjab: "Punjab", sindh: "Sindh", kp: "Khyber Pakhtunkhwa", kpk: "Khyber Pakhtunkhwa", "khyber pakhtunkhwa": "Khyber Pakhtunkhwa",
  balochistan: "Balochistan", baluchistan: "Balochistan", islamabad: "Islamabad", ict: "Islamabad", "islamabad capital territory": "Islamabad",
  "gilgit-baltistan": "Gilgit-Baltistan", "gilgit baltistan": "Gilgit-Baltistan", gb: "Gilgit-Baltistan", "azad kashmir": "Azad Kashmir",
  ajk: "Azad Kashmir", "azad jammu and kashmir": "Azad Kashmir", "azad jammu & kashmir": "Azad Kashmir",
};

export function regionOfCity(city: string | undefined): Region | undefined {
  return city ? CITY_REGION[city.trim().toLowerCase()] : undefined;
}

export function normalizeRegion(name: string): Region | undefined {
  const k = name.trim().toLowerCase().replace(/\s+province$/, "");
  return ALIASES[k] ?? REGIONS.find((r) => r.toLowerCase() === k);
}
