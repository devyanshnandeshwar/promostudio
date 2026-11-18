// Prompts before promo-v8 scored each criterion 0–4 on the same five anchors now numbered 1–5,
// so an old score converts exactly by adding one (and five to the total).
const LEGACY_PROMPT=/^promo-v[1-7]$/;
type Loose=Record<string,unknown>;
const isObject=(value:unknown):value is Loose=>!!value&&typeof value==="object"&&!Array.isArray(value);
const plusOne=(value:unknown)=>typeof value==="number"?value+1:value;

function upgradeCandidate(candidate:unknown):unknown{
  if(!isObject(candidate)||!isObject(candidate.scores))return candidate;
  const scores=Object.fromEntries(Object.entries(candidate.scores).map(([key,value])=>[key,plusOne(value)]));
  const review=isObject(candidate.standaloneReview)?{...candidate.standaloneReview,standaloneClarity:plusOne(candidate.standaloneReview.standaloneClarity)}:candidate.standaloneReview;
  return {...candidate,scores,scoreTotal:typeof candidate.scoreTotal==="number"?candidate.scoreTotal+Object.keys(scores).length:candidate.scoreTotal,...(review===undefined?{}:{standaloneReview:review})};
}

// Marks converted results with scoreScale so parsing them again never adds a second point.
export function upgradeLegacyScores(value:unknown):unknown{
  if(!isObject(value)||value.scoreScale!==undefined||typeof value.promptVersion!=="string"||!LEGACY_PROMPT.test(value.promptVersion)||!Array.isArray(value.candidates))return value;
  return {...value,scoreScale:"1-5",candidates:value.candidates.map(upgradeCandidate)};
}
