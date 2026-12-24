// The job families every posting title is sorted into. One title, one family.
export const FAMILIES = [
  'Engineering',
  'Security',
  'Data and AI',
  'Product',
  'Design',
  'Marketing',
  'Sales and partnerships',
  'Compliance and legal',
  'Operations and support',
  'Finance',
  'Trading and risk',
  'People',
] as const;
export type Family = (typeof FAMILIES)[number];

// Catch-all listings ("Don't see your role?") are an invitation, not an opening.
const OPEN_CALL = /don.?t see|general (application|interest)|open (position|application|call)|talent (pool|community|network)|anything else|spontaneous|future (role|opportunit)|expression of interest|^engineering @|refer a candidate|get in touch|talent application|keep me in mind|^cohort \d/i;
export const isOpenCall = (title: string) => OPEN_CALL.test(title);

// First match wins, so the specific families sit above the broad ones: a
// "Security Engineer" is security, a "Compliance Engineer" is compliance work.
const RULES: Array<[Family, RegExp]> = [
  ['People', /recruit|talent|\bpeople\b|\bhr\b|human resources|workplace|chief of staff.*people/i],
  ['Security', /secur|\bsoc\b|\bciso\b|infosec|threat|incident respon|penetration|cryptograph|detection and response/i],
  ['Compliance and legal', /compliance|legal|counsel|regulat|\baml\b|\bkyc\b|\bmlro\b|policy|paralegal|licens|financial crime|fincrime|sanction|company secret|investigator|transaction monitoring|コンプライアンス/i],
  ['Trading and risk', /trader|portfolio manager|trading systems analyst|surveillance|trading (operation|strateg|desk)|\bquant|market mak|\brisk\b|liquidity|treasury|fraud|structur(er|ing)|sell side|pricing|capital market/i],
  ['Finance', /financ(e|ial)\b(?!.*(engineer|developer|data scientist|planner))|\bcfo\b|account(ant|ing)\b|controller|tax|fp&a|bookkeep|payroll|revops|revenue operation/i],
  ['Data and AI', /machine learning|\bml\b|\bai (engineer|research|resident|evaluation)|data (scien|engineer|platform|analy|wizard|product)|analytics|research (engineer|scientist)|researcher|business intelligence|scientist|\bllm|deep learning/i],
  ['Sales and partnerships', /sales|account (exec|manag|director)|business develop|\bbdr?\b|\bsdr\b|partner|\bgtm\b|go-to-market|solutions|customer success|client success|revenue|expansion|commercial|relationship manager|pre.?sales|implementation|channel/i],
  ['Marketing', /marketing|marketer|growth|content|brand|social|communit|\bpr\b|communications|\bseo\b|events?\b|editorial|copywrit|performance|ambassador|influencer|user acquisition|creator|press|public relations|evangel|streaming|\bcomms\b|campaign|demand gen|広報/i],
  ['Design', /design|\bux\b|\bui\b(?!.*engineer)|motion|creative|illustrat|\b3d\b/i],
  ['Engineering', /engineer|developer|\bdev\b|devops|\bsre\b|technical staff|architect|full.?stack|front.?end|back.?end|\bcto\b|infrastructure|software|programmer|\bqa\b|\bsdet\b|administrator|tech lead|protocol|solidity|\brust\b|エンジニア|開発/i],
  ['Product', /product|program manager|project manager|\bpm\b|\btpm\b/i],
  ['Operations and support', /operation|\bops\b|support|assistant|office|strategy|chief of staff|generalist|coordinator|concierge|customer|dispute|reconciliation|experience|associate|logistics|supply|general manager|country manager|\bcoo\b/i],
];

// Titles whose head noun decides, before any keyword in the rest of the title.
const HEAD: Array<[Family, RegExp]> = [
  ['Operations and support', /^(executive |administrative |personal )?assistant\b(?!.*counsel)|executive assistant/i],
  ['Sales and partnerships', /^(senior |sr\.? |head of |enterprise )?(business development|account executive|sales)\b/i],
  ['Marketing', /product marketing|head of (content|growth|comms|communications|brand)\b/i],
  ['Compliance and legal', /\b(legal|counsel)$|product counsel/i],
  ['Data and AI', /\b(ai|ml|analytics) engineer/i],
  ['Design', /\bdesigner\b/i],
  ['Engineering', /(software|backend|back-end|frontend|front-end|full.?stack|platform|product|site reliability|smart contract|blockchain|mobile|ios|android|forward deployed|infrastructure|devops|integration|support|martech|gtm|robotics|design) engineer|engineering manager|head of engineering|vp,? (of )?engineering/i],
  ['Product', /product (manager|owner|lead)|head of product\b|product management|director of product\b/i],
];

export function familyOf(title: string): Family {
  if (/\bsecurity\b/i.test(title) && !/product market|sales|solutions|account (exec|dir)/i.test(title)) return 'Security';
  for (const [family, pattern] of HEAD) if (pattern.test(title)) return family;
  for (const [family, pattern] of RULES) if (pattern.test(title)) return family;
  return 'Operations and support';
}
