import type { Opportunity } from "./types";

/**
 * Curated seed list. Each entry was checked against the programme's official page on
 * the date in `lastVerifiedAt`; a deadline is set only when that page states it, and
 * `deadlineNote` explains the usual window otherwise. Programmes Pakistani students
 * can't apply to were removed. Re-check before each cycle: the UI shows the date and
 * always tells the student to confirm on the official page.
 */
export const OPPORTUNITIES: Opportunity[] = [
  {
    id: "chevening",
    title: "Chevening Scholarships",
    org: "UK Government",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3,
    skills: [
      "leadership",
      "community",
      "research"
    ],
    deadline: null,
    amount: "Full tuition + living stipend (UK master's)",
    summary: "Fully funded one-year master's in the UK for future leaders. Needs a bachelor's degree and at least two years (2,800 hours) of work experience, and you return to Pakistan for two years after.",
    essayPrompt: "Describe your leadership goals and how a UK master's will help you achieve them in your home country.",
    documents: [
      "Academic transcripts",
      "Two references",
      "CV",
      "English test result"
    ],
    applyUrl: "https://www.chevening.org/scholarship/pakistan/",
    verified: "curated",
    deadlineNote: "2027/28 round closed in October 2026. The next round usually opens in August and closes in October.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "hec-need-based",
    title: "HEC Need-Based Scholarship",
    org: "Higher Education Commission, Pakistan",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    levels: [
      "bachelor"
    ],
    fields: [],
    minCgpa: 2.5,
    needBased: true,
    skills: [],
    deadline: null,
    amount: "Tuition fee plus Rs 6,000 a month for the whole degree",
    summary: "For undergraduates admitted on merit (not self-finance) at an HEC-selected public university, from low-income families. Apply through your university's financial aid office, not HEC.",
    essayPrompt: "Explain your family's financial situation and why this support would change your studies.",
    documents: [
      "Income certificate",
      "Enrollment letter",
      "CNIC",
      "Academic transcripts"
    ],
    applyUrl: "https://www.hec.gov.pk/english/scholarshipsgrants/NBS/Pages/How-To-Apply.aspx",
    verified: "curated",
    deadlineNote: "No central deadline: your university's financial aid office announces the call, usually each fall or spring.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "fulbright-pakistan",
    title: "Fulbright Scholarship (Pakistan)",
    forGraduates: true,
    org: "United States Educational Foundation in Pakistan (USEFP)",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3.2,
    skills: [
      "research",
      "leadership",
      "community"
    ],
    deadline: null,
    amount: "Tuition, books, airfare, living stipend and health insurance for a US master's or PhD",
    summary: "Fully funded study in the United States for Pakistani graduates with strong academics and public-service goals.",
    essayPrompt: "Describe your academic goals, the problem you want to solve, and how your US study connects to Pakistan.",
    documents: [
      "Academic transcripts",
      "GRE or equivalent",
      "Statement of purpose",
      "Three references"
    ],
    applyUrl: "https://www.usefp.org/scholarships/fulbright-degree.cfm",
    verified: "curated",
    deadlineNote: "Last round closed 1 April 2026. The next deadline is usually around 1 April.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "daad-germany",
    title: "DAAD EPOS (Development-Related Postgraduate Courses)",
    org: "DAAD (German Academic Exchange)",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [
      "Computer Science",
      "Engineering",
      "Environmental Science",
      "Economics",
      "Public Policy"
    ],
    minCgpa: 3,
    skills: [
      "research",
      "community"
    ],
    deadline: null,
    amount: "€992 a month, insurance and travel allowance",
    summary: "DAAD scholarships for development-related master's courses in Germany. Needs a bachelor's degree and at least two years of work experience. You apply to up to three courses directly.",
    essayPrompt: "Explain how your work and studies address a development challenge in Pakistan.",
    documents: [
      "Transcripts",
      "CV",
      "Motivation letter",
      "Language certificate"
    ],
    applyUrl: "https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/?detail=50076777",
    verified: "curated",
    deadlineNote: "Each course sets its own deadline, often about a year before the October start. Check the course page.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "gsoc-2027",
    title: "Google Summer of Code",
    org: "Google",
    type: "internship",
    countries: [],
    levels: [
      "bachelor",
      "master",
      "phd"
    ],
    fields: [
      "Computer Science",
      "Software Engineering",
      "Data Science"
    ],
    skills: [
      "python",
      "javascript",
      "git",
      "open source"
    ],
    deadline: null,
    amount: "Stipend by project size; for Pakistan in 2026: US$750 / 1,500 / 3,000",
    summary: "Paid open-source summer projects with mentors. Open to students and open-source beginners aged 18+.",
    essayPrompt: "Describe the open-source project you want to contribute to and why you are the right person to build it.",
    documents: [
      "Proposal",
      "GitHub profile",
      "Short CV"
    ],
    applyUrl: "https://summerofcode.withgoogle.com/",
    verified: "curated",
    deadlineNote: "Contributor applications usually open mid-March for about two weeks (2026: 16–31 March).",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "commonwealth-masters",
    title: "Commonwealth Master's Scholarships",
    org: "Commonwealth Scholarship Commission",
    type: "scholarship",
    countries: [
      "Pakistan",
      "India",
      "Bangladesh",
      "Nigeria",
      "Kenya"
    ],
    levels: [
      "bachelor"
    ],
    fields: [],
    minCgpa: 3,
    skills: [
      "leadership",
      "community"
    ],
    deadline: null,
    amount: "Tuition, return flights and £1,712 a month (£2,000 in London)",
    summary: "Fully funded one-year UK master's for Commonwealth citizens. Pakistanis are nominated through HEC: 16-year first-division degree and HAT score of 60+.",
    essayPrompt: "Explain how your studies will contribute to development in your home country after you graduate.",
    documents: [
      "Transcripts",
      "Two references",
      "CV",
      "Development statement"
    ],
    applyUrl: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-masters-scholarships/",
    verified: "curated",
    deadlineNote: "2027/28 round closed 20 October 2026. Pakistani applicants apply to both CSC and HEC, usually September to October.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "erasmus-mundus",
    title: "Erasmus Mundus Joint Master's",
    org: "European Commission",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [
      "Computer Science",
      "Engineering",
      "Data Science",
      "Economics",
      "Environmental Science",
      "Public Policy"
    ],
    minCgpa: 3,
    skills: [
      "research",
      "python"
    ],
    deadline: null,
    amount: "Full scholarship for top applicants: participation costs, travel and living allowance",
    summary: "Two-year international master's across several European universities.",
    essayPrompt: "Why this joint programme, and how will the mobility between universities shape your research?",
    documents: [
      "Transcripts",
      "CV",
      "Motivation letter",
      "Language certificate"
    ],
    applyUrl: "https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en",
    verified: "curated",
    deadlineNote: "Each programme sets its own deadline, usually October to January.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "gates-cambridge",
    title: "Gates Cambridge Scholarship",
    forGraduates: true,
    org: "Gates Cambridge Trust",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3.7,
    skills: [
      "research",
      "leadership",
      "community"
    ],
    deadline: "2026-12-08",
    amount: "Full cost of Cambridge postgraduate study: fees, £23,152 a year, flights and visa",
    summary: "Full-cost scholarship for outstanding applicants from outside the UK to study at Cambridge.",
    essayPrompt: "Describe your commitment to improving others' lives and how Cambridge helps you do it.",
    documents: [
      "Transcripts",
      "Three references",
      "Research proposal"
    ],
    applyUrl: "https://www.gatescambridge.org/apply/timeline/",
    verified: "curated",
    deadlineNote: "8 December 2026 or 6 January 2027 depending on the course: check your course's funding deadline.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "schwarzman-scholars",
    title: "Schwarzman Scholars",
    org: "Tsinghua University",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3.3,
    skills: [
      "leadership",
      "community",
      "research"
    ],
    deadline: null,
    amount: "Full one-year master's at Tsinghua in China",
    summary: "Fully funded leadership-focused master's at Tsinghua in Beijing for emerging leaders worldwide.",
    essayPrompt: "Describe how your leadership and goals connect to the challenges China is shaping in the world.",
    documents: [
      "Transcripts",
      "CV",
      "Personal statement",
      "Three references"
    ],
    applyUrl: "https://www.schwarzmanscholars.org/admissions/application-instructions/",
    verified: "curated",
    deadlineNote: "The next round opens April 2027 and closes in September 2027 (last round closed 9 September 2026). Age 18–28.",
    ageBelow: { bachelor: 29, master: 29 },
    ageOn: "2028-08-01",
    english: { ielts: 7, toefl: 100, duolingo: 130, moiAccepted: true }, // waived after 2+ years of English-medium study
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "knight-hennessy",
    title: "Knight-Hennessy Scholars",
    org: "Stanford University",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3.5,
    skills: [
      "leadership",
      "research",
      "community"
    ],
    deadline: null,
    amount: "Full funding for any Stanford graduate programme",
    summary: "Full cost of any Stanford graduate degree for high-impact leaders from around the world.",
    essayPrompt: "What drives you and how will a Stanford graduate programme help you drive change?",
    documents: [
      "Transcripts",
      "Two references",
      "Essays",
      "Resume"
    ],
    applyUrl: "https://knight-hennessy.stanford.edu/admission/before-you-apply/dates-and-deadlines",
    verified: "curated",
    deadlineNote: "Usually opens in summer and closes in early October (last round closed 6 October 2026). Bachelor's earned within about 7 years.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "clarendon-oxford",
    title: "Clarendon Scholarship",
    org: "University of Oxford",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3.5,
    skills: [
      "research"
    ],
    deadline: null,
    amount: "Full tuition + living stipend at Oxford",
    summary: "Fully funded graduate study at Oxford for outstanding applicants from any country.",
    essayPrompt: "Describe your academic motivation and the research you want to pursue.",
    documents: [
      "Transcripts",
      "Research proposal",
      "Three references"
    ],
    applyUrl: "https://www.ox.ac.uk/clarendon",
    verified: "curated",
    deadlineNote: "No separate form: apply to an Oxford graduate course by its December or January deadline and you are considered automatically.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "mext-japan",
    title: "MEXT Scholarship",
    org: "Government of Japan",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3,
    skills: [
      "research"
    ],
    deadline: null,
    amount: "Monthly stipend + tuition + travel for study in Japan",
    summary: "Japanese government scholarship for undergraduate, research, or graduate study in Japan.",
    essayPrompt: "Explain your research or study plan and why you want to study in Japan.",
    documents: [
      "Transcripts",
      "Research plan",
      "Recommendation letter"
    ],
    applyUrl: "https://www.studyinjapan.go.jp/en/smap-stopj-applications-research.html",
    verified: "curated",
    deadlineNote: "Through the Embassy of Japan in Pakistan, usually April–May the year before you go. The 2028 call is not out yet.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "csc-china",
    title: "Chinese Government Scholarship (CSC)",
    org: "China Scholarship Council",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 2.8,
    skills: [],
    deadline: "2027-01-05",
    amount: "Full tuition, accommodation and monthly stipend",
    summary: "Chinese government funding for international students to study at Chinese universities.",
    essayPrompt: "Explain your study plan and how it fits China-home-country cooperation.",
    documents: [
      "Transcripts",
      "Study plan",
      "Two references",
      "Physical examination form"
    ],
    applyUrl: "https://www.hec.gov.pk/english/scholarshipsgrants/lao/CGSP/Pages/How-to-Apply.aspx",
    verified: "curated",
    deadlineNote: "HEC portal closes 5 January 2027, 4 PM. You also need a USAT or HAT score of 50+ and the CSC portal form (agency 5861).",
    ageBelow: { bachelor: 35, master: 40 }, // HEC route: under 35 for a master's, under 40 for a PhD
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "turkiye-burslari",
    title: "Türkiye Scholarships",
    org: "Government of Türkiye",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor"
    ],
    fields: [],
    minCgpa: 2.8,
    skills: [],
    deadline: null,
    amount: "Tuition, monthly stipend, accommodation, health insurance, Turkish course and flights",
    summary: "Turkish government scholarship for undergraduate and graduate study in Türkiye.",
    essayPrompt: "Describe why you chose Türkiye and your academic plan.",
    documents: [
      "Transcripts",
      "Passport copy",
      "Diploma"
    ],
    applyUrl: "https://www.turkiyeburslari.gov.tr/fulltimeprograms",
    verified: "curated",
    deadlineNote: "Usually open 10 January to 20 February. 2027 dates not announced yet.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "kaist-korea",
    title: "KAIST International Student Scholarship",
    org: "Korea Advanced Institute of Science and Technology",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor"
    ],
    fields: [
      "Computer Science",
      "Engineering",
      "Mathematics",
      "Physics",
      "Chemistry",
      "Biology",
      "Data Science"
    ],
    minCgpa: 3,
    skills: [
      "research"
    ],
    deadline: "2027-01-14",
    amount: "Full tuition for 4 years + ₩350,000 a month + health insurance",
    summary: "Fully funded STEM graduate study at one of Asia's top research universities.",
    essayPrompt: "Explain your research interests and how KAIST advances them.",
    documents: [
      "Transcripts",
      "Research statement",
      "Two references"
    ],
    applyUrl: "https://admission.kaist.ac.kr/intl-undergraduate/application",
    verified: "curated",
    deadlineNote: "Regular round for Fall 2027 closes 14 January 2027, 6 PM KST. For high-school graduates starting a bachelor's.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "aga-khan-foundation",
    title: "Aga Khan Foundation International Scholarship Programme",
    org: "Aga Khan Foundation",
    type: "scholarship",
    countries: [
      "Pakistan",
      "India",
      "Bangladesh",
      "Kenya",
      "Uganda",
      "Tanzania",
      "Mozambique",
      "Tajikistan",
      "Kyrgyzstan"
    ],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 3,
    needBased: true,
    skills: [],
    deadline: null,
    amount: "50% grant, 50% loan for postgraduate study",
    summary: "Postgraduate support for outstanding students from select developing countries.",
    essayPrompt: "Explain your academic goals and how your studies serve your home country.",
    documents: [
      "Transcripts",
      "Two references",
      "Financial need documentation"
    ],
    applyUrl: "https://the.akdn/our-agencies/aga-khan-foundation/international-scholarship-programme",
    verified: "curated",
    deadlineNote: "2026–27 round closed. The next opens in early 2027 through your local AKF office.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "yenching-academy",
    title: "Yenching Academy of Peking University",
    org: "Peking University",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor"
    ],
    fields: [
      "Economics",
      "Public Policy",
      "Political Science",
      "Law",
      "History",
      "Philosophy",
      "Literature"
    ],
    minCgpa: 3.3,
    skills: [
      "leadership",
      "research"
    ],
    deadline: null,
    amount: "Full funding for a one-year master's in China Studies",
    summary: "Fully funded two-year master's in China Studies at Peking University for non-Chinese bachelor's graduates.",
    essayPrompt: "Describe your interest in China and how it shapes your work.",
    documents: [
      "Transcripts",
      "CV",
      "Personal statement",
      "Two references"
    ],
    applyUrl: "https://yenchingacademy.pku.edu.cn/ADMISSIONS.htm",
    verified: "curated",
    deadlineNote: "International applications usually run 1 September to the end of November (last round closed 30 November 2026).",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "mitacs-globalink",
    title: "Mitacs Globalink Research Internship",
    org: "Mitacs (Canada)",
    type: "internship",
    countries: [],
    levels: [
      "bachelor"
    ],
    fields: [],
    minCgpa: 3.3,
    skills: [
      "research"
    ],
    deadline: null,
    amount: "12-week research internship in Canada with stipend + travel",
    summary: "Research internship placing international undergraduates in Canadian labs.",
    essayPrompt: "Describe your research interest and why the Canadian project you selected fits.",
    documents: [
      "Transcripts",
      "CV",
      "Two references"
    ],
    applyUrl: "https://www.mitacs.ca/our-programs/globalink-research-internship-students/",
    verified: "curated",
    deadlineNote: "The Summer 2027 call has closed; the next call runs about six weeks, dates not posted yet. Full-time undergraduates, CGPA 80%+.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "world-bank-scholarship",
    title: "Joint Japan/World Bank Graduate Scholarship Programme",
    org: "World Bank Group",
    type: "scholarship",
    countries: [],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [
      "Economics",
      "Public Policy",
      "Environmental Science",
      "Public Health",
      "Education"
    ],
    minCgpa: 3.2,
    skills: [
      "research",
      "community"
    ],
    deadline: "2027-02-26",
    amount: "Full tuition + monthly stipend + round-trip travel",
    summary: "Fully funded master's for mid-career professionals from developing countries working on development.",
    essayPrompt: "Describe your development work and the policy challenge your master's addresses.",
    documents: [
      "Transcripts",
      "CV",
      "Three references",
      "Employment history"
    ],
    applyUrl: "https://www.worldbank.org/en/programs/scholarships/jj-wbgsp",
    verified: "curated",
    deadlineNote: "Window 1 closes 26 February 2027; Window 2 runs 29 March to 21 May 2027. Needs 3+ years of development work and admission to a partner programme.",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "rhodes-pakistan",
    title: "Rhodes Scholarship (Pakistan)",
    org: "Rhodes Trust",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    levels: [
      "bachelor"
    ],
    fields: [],
    skills: [
      "leadership",
      "research",
      "community"
    ],
    deadline: null,
    deadlineNote: "Usually opens 1 June and closes in early August (2026 round closed 5 August). Two scholarships a year.",
    amount: "Full funding for postgraduate study at Oxford",
    summary: "Two Pakistani students a year get full funding for postgraduate study at the University of Oxford.",
    essayPrompt: "Describe how you have used your talents to serve others and what you hope to achieve.",
    documents: [
      "Academic transcripts",
      "Personal statement",
      "Academic statement",
      "CV",
      "References"
    ],
    applyUrl: "https://www.rhodeshouse.ox.ac.uk/scholarships/applications/pakistan/",
    verified: "curated",
    hostCountry: "United Kingdom",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "hec-balochistan-fata",
    title: "HEC Undergraduate Scholarships for Balochistan and Erstwhile FATA",
    org: "Higher Education Commission, Pakistan",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    regions: [
      "Balochistan",
      "Khyber Pakhtunkhwa"
    ],
    levels: [
      "bachelor"
    ],
    fields: [],
    skills: [],
    deadline: "2026-12-14",
    deadlineNote: "Only for Balochistan or erstwhile FATA domicile (yours and your father's), aged 22 or under, with 60%+ in FA/FSc and the HEC/ETC aptitude test.",
    amount: "Tuition and hostel up to Rs 200,000 a year, Rs 12,000 a month, books and travel",
    summary: "HEC pays for an undergraduate degree at any recognised Pakistani university for students from Balochistan and the former FATA districts.",
    essayPrompt: "Explain your goals and how this degree will help you and your community.",
    documents: [
      "Domicile (yours and your father's)",
      "CNIC or B-form",
      "FA/FSc result",
      "Aptitude test result",
      "Admission letter"
    ],
    applyUrl: "https://scholarship.hec.gov.pk/",
    verified: "curated",
    hostCountry: "Pakistan",
    needBased: false,
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "seef-sindh",
    title: "Sindh Educational Endowment Fund (SEEF) Scholarship",
    org: "Sindh Educational Endowment Fund Trust",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    regions: [
      "Sindh"
    ],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 2.5,
    needBased: true,
    skills: [],
    deadline: null,
    deadlineNote: "Usually July to September (2026 round closed 31 August). The next round isn't announced yet.",
    amount: "Depends on level, marks and need; renewable each year",
    summary: "Need-and-merit scholarships for low-income students with Sindh domicile at institutions on SEEF's approved list.",
    essayPrompt: "Describe your family's financial situation and your study goals.",
    documents: [
      "Sindh domicile",
      "CNIC or B-form",
      "Income proof",
      "Academic transcripts",
      "Enrollment letter"
    ],
    applyUrl: "https://seef.sindh.gov.pk/",
    verified: "curated",
    hostCountry: "Pakistan",
    lastVerifiedAt: "2026-12-03"
  },
  {
    id: "peef-masters",
    title: "PEEF Master's Level Scholarship",
    org: "Punjab Educational Endowment Fund",
    type: "scholarship",
    countries: [
      "Pakistan"
    ],
    regions: [
      "Punjab"
    ],
    levels: [
      "bachelor",
      "master"
    ],
    fields: [],
    minCgpa: 2.5,
    needBased: true,
    skills: [],
    deadline: null,
    deadlineNote: "No central deadline: each partner university advertises its quota every academic year.",
    amount: "Monthly stipend until the degree is completed",
    summary: "For Punjab-domiciled master's students whose parents earn Rs 60,000 a month or less, with 60% or a 2.5 CGPA in a 16-year degree. Apply through your university's financial aid office.",
    essayPrompt: "Describe your family's financial situation and your study goals.",
    documents: [
      "Punjab domicile",
      "Parents' income certificate",
      "Academic transcripts",
      "Admission letter",
      "CNIC"
    ],
    applyUrl: "https://www.peef.org.pk/masterlevel-scholarships",
    verified: "curated",
    hostCountry: "Pakistan",
    lastVerifiedAt: "2026-12-03"
  }
];
