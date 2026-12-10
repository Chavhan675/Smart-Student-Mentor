import type { EssayEvaluationDetail, ImprovementAreaDetail } from '../src/types/mte.ts';

export interface NlpTextAnalysis {
  rawText: string;
  normalizedText: string;
  tokens: string[];
  stems: string[];
  uniqueStems: Set<string>;
  sentences: string[];
  paragraphs: string[];
  wordCount: number;
  sentenceCount: number;
  paragraphCount: number;
  avgSentenceLength: number;
  sentenceLengthStdDev: number;
  guiraudRichness: number;
  causalMatches: string[];
  contrastMatches: string[];
  exampleMatches: string[];
  reflectionMatches: string[];
  commitmentMatches: string[];
  gritToneCount: number;
  struggleToneCount: number;
  breakthroughToneCount: number;
  matchedThemes: string[];
  salientKeyphrases: string[];
  longSentences: string[];
  repeatedOpenersCount: number;
  standoutSentence: string;
  vagueFillersFound: string[];
  passiveCueCount: number;
  readabilityGrade: number;
  hasDevelopedMiddleBody: boolean;
}

export interface EssayNlpDiagnostics extends NlpTextAnalysis {
  topicRelevance: number;
  clarity: number;
  logicalStructure: number;
  depthOfThought: number;
  criticalReasoning: number;
  realLifeConnections: number;
  conclusionQuality: number;
  overallEssayScore: number;
  matchedTopicStems: string[];
  matchedBookStems: string[];
  hasBookReferenceInEssay: boolean;
  hasExplicitConclusion: boolean;
  openingSentence: string;
  closingSentence: string;
  midPointSentence: string;
  longestSentenceSample: string;
  detectedToneLabel:
    | 'Reflective & Determined'
    | 'Honest & Navigating Challenges'
    | 'Balanced & Thoughtful'
    | 'Brief / Developing';
  scores: EssayEvaluationDetail;
}

export interface HumanContextNlpSummary {
  themes: string[];
  salientConcepts: string[];
  hasStressSignals: boolean;
  hasBreakthroughSignals: boolean;
  hasStrongGrowthMindset: boolean;
  struggleKeywordsFound: string[];
  humanCareAreas: string[];
  essayToProjectOverlap: number;
  essayToReadingOverlap: number;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'into', 'about', 'what', 'when',
  'where', 'which', 'their', 'there', 'they', 'have', 'has', 'had', 'were', 'was', 'are',
  'but', 'not', 'you', 'your', 'our', 'can', 'will', 'would', 'could', 'should', 'how',
  'why', 'also', 'more', 'very', 'some', 'such', 'than', 'then', 'only', 'just', 'over',
  'been', 'being', 'does', 'did', 'done', 'because', 'while', 'during', 'through', 'each',
  'much', 'many', 'make', 'made', 'them', 'these', 'those', 'here', 'even', 'still',
  'really', 'actually', 'thing', 'things', 'month', 'months', 'time', 'times', 'day', 'days',
  'want', 'need', 'feel', 'felt', 'like', 'good', 'well', 'very', 'always', 'every',
]);

const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'cannot', 'hardly', 'without', 'neither', 'barely', 'scarcely', 'stopped',
]);

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bcan't\b/gi, 'cannot'],
  [/\bwon't\b/gi, 'will not'],
  [/\bdon't\b/gi, 'do not'],
  [/\bdoesn't\b/gi, 'does not'],
  [/\bdidn't\b/gi, 'did not'],
  [/\bisn't\b/gi, 'is not'],
  [/\baren't\b/gi, 'are not'],
  [/\bwasn't\b/gi, 'was not'],
  [/\bweren't\b/gi, 'were not'],
  [/\bhaven't\b/gi, 'have not'],
  [/\bhasn't\b/gi, 'has not'],
  [/\bcouldn't\b/gi, 'could not'],
  [/\bwouldn't\b/gi, 'would not'],
  [/\bshouldn't\b/gi, 'should not'],
  [/\bi'm\b/gi, 'i am'],
  [/\bi've\b/gi, 'i have'],
  [/\bi'll\b/gi, 'i will'],
  [/\bi'd\b/gi, 'i would'],
  [/\bit's\b/gi, 'it is'],
  [/\bthat's\b/gi, 'that is'],
  [/\bthere's\b/gi, 'there is'],
  [/\blearnt\b/gi, 'learned'],
  [/\bpractised\b/gi, 'practiced'],
  [/\brealised\b/gi, 'realized'],
  [/\bfocussed\b/gi, 'focused'],
  [/\banalysing\b/gi, 'analyzing'],
  [/\borganised\b/gi, 'organized'],
  [/\bbehaviour\b/gi, 'behavior'],
];

const COMMON_TYPO_MAP: Record<string, string> = {
  im: 'i am',
  ive: 'i have',
  dont: 'do not',
  cant: 'cannot',
  wont: 'will not',
  didnt: 'did not',
  doesnt: 'does not',
  isnt: 'is not',
  arent: 'are not',
  wasnt: 'was not',
  werent: 'were not',
  havent: 'have not',
  hasnt: 'has not',
  couldnt: 'could not',
  wouldnt: 'would not',
  shouldnt: 'should not',
  becoz: 'because',
  becuase: 'because',
  becuse: 'because',
  bcoz: 'because',
  coz: 'because',
  teh: 'the',
  hte: 'the',
  adn: 'and',
  nad: 'and',
  wiht: 'with',
  wtih: 'with',
  studing: 'studying',
  stduy: 'study',
  exm: 'exam',
  exma: 'exam',
  exmas: 'exams',
  problm: 'problem',
  probelm: 'problem',
  langauge: 'language',
  languge: 'language',
  communcation: 'communication',
  comunication: 'communication',
  improvment: 'improvement',
  improov: 'improve',
  confidance: 'confidence',
  experince: 'experience',
  exprience: 'experience',
  knowlege: 'knowledge',
  knowladge: 'knowledge',
  writting: 'writing',
  realy: 'really',
  finaly: 'finally',
  actualy: 'actually',
  importent: 'important',
  diffcult: 'difficult',
  dificult: 'difficult',
  consistant: 'consistent',
  consistancy: 'consistency',
  practic: 'practice',
  disipline: 'discipline',
  sucess: 'success',
  acheive: 'achieve',
  beleive: 'believe',
  recieve: 'receive',
  freind: 'friend',
  collage: 'college',
  subjet: 'subject',
  subejct: 'subject',
  assignement: 'assignment',
  howver: 'however',
  howevr: 'however',
  therefor: 'therefore',
  throught: 'thought',
  littel: 'little',
  enviroment: 'environment',
  oppertunity: 'opportunity',
  developement: 'development',
  devlopment: 'development',
  strugle: 'struggle',
  strggle: 'struggle',
  anxity: 'anxiety',
  shedule: 'schedule',
  schedul: 'schedule',
  excersise: 'exercise',
  exercize: 'exercise',
  healty: 'healthy',
  u: 'you',
  ur: 'your',
  r: 'are',
};

const CAUSAL_PHRASES = [
  'because', 'since', 'due to', 'as a result', 'therefore', 'thus', 'hence', 'consequently',
  'that is why', 'so that', 'which led to', 'reason behind', 'caused by', 'leads to', 'led to',
  'helps me', 'helped me',
];

const CONTRAST_PHRASES = [
  'however', 'although', 'even though', 'though', 'despite', 'in spite of', 'instead',
  'on the other hand', 'whereas', 'nevertheless', 'but', 'yet', 'at first', 'in contrast',
  'rather than', 'on the contrary',
];

const EXAMPLE_PHRASES = [
  'for example', 'for instance', 'such as', 'like when', 'one day', 'recently',
  'this month', 'last week', 'in my class', 'in our lab', 'in my project', 'specifically',
  'when i', 'once i', 'in college', 'at home',
];

const REFLECTION_PHRASES = [
  'i realized', 'i understood', 'i noticed', 'it taught me', 'i learned', 'this showed me',
  'i felt', 'i feel', 'in my opinion', 'honestly', 'frankly', 'i used to think',
  'made me think', 'changed my perspective', 'opened my eyes', 'i believe', 'looking back',
];

const COMMITMENT_PHRASES = [
  'i will', 'i plan to', 'going forward', 'moving forward', 'from now on', 'next month',
  'i aim to', 'i decided to', 'i resolve', 'my goal is', 'step by step', 'i want to improve',
  'from tomorrow', 'i promise myself',
];

const BREAKTHROUGH_PHRASES = [
  'finally understood', 'solved on my own', 'felt proud', 'felt confident', 'clicked for me',
  'improved a lot', 'much clearer now', 'completed on time', 'overcame my fear', 'did well',
];

const VAGUE_FILLER_PHRASES = [
  'a lot of', 'lots of', 'very good', 'very nice', 'things like that', 'and all',
  'kind of', 'sort of', 'basically', 'i think maybe', 'many things', 'good things',
];

const PASSIVE_CUES_REGEX = /\b(?:is|are|was|were|be|been)\s+(?:done|made|seen|used|given|taken|caused|written|found)\s+by\b/gi;

const GRIT_LEXICON = new Set([
  'consistent', 'consistency', 'discipline', 'disciplined', 'perseverance', 'persevere',
  'patience', 'patient', 'focus', 'focused', 'effort', 'curious', 'curiosity', 'determined',
  'confident', 'confidence', 'improve', 'improvement', 'progress', 'grateful', 'gratitude',
  'practice', 'practiced', 'resilience', 'resilient', 'courage', 'hardwork', 'dedicated',
  'dedication', 'clarity', 'growth', 'honest', 'mindset', 'overcome', 'solution', 'teamwork',
  'proud', 'calm', 'steady',
]);

const STRUGGLE_LEXICON = new Set([
  'stress', 'stressed', 'anxious', 'anxiety', 'worry', 'worried', 'confused', 'confusion',
  'overwhelmed', 'distracted', 'distraction', 'procrastinate', 'procrastination', 'fear',
  'nervous', 'hesitant', 'backlog', 'tired', 'exhausted', 'lonely', 'pressure', 'struggle',
  'struggled', 'difficult', 'difficulty', 'fail', 'failed', 'failure', 'weak', 'mistake',
  'mistakes', 'missed', 'phone', 'mobile', 'headache', 'sick', 'illness', 'worries',
]);

const THEME_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'time management and daily focus',
    regex: /\b(time|schedule|timetable|routine|procrastinat|distract|phone|mobile|focus|deadline)\b/i,
  },
  {
    label: 'exam preparation and core subject mastery',
    regex: /\b(exam|test|marks|grade|syllabus|revision|viva|practical|subject|concept|backlog|problem)\b/i,
  },
  {
    label: 'English fluency and confident expression',
    regex: /\b(english|speak|speaking|vocabulary|fluent|fluency|stage|presentation|communication|writing|essay)\b/i,
  },
  {
    label: 'reading and self-directed curiosity',
    regex: /\b(book|author|chapter|read|reading|video|lecture|biography|story|notes)\b/i,
  },
  {
    label: 'physical health, sleep, and daily stamina',
    regex: /\b(sleep|wake|exercise|walk|run|yoga|sport|food|eat|meal|health|energy|tired)\b/i,
  },
  {
    label: 'emotional resilience under pressure',
    regex: /\b(stress|pressure|fear|family|friend|support|calm|patience|resilien|setback|mistake|courage)\b/i,
  },
  {
    label: 'hands-on projects and peer teamwork',
    regex: /\b(project|prototype|team|community|workshop|volunteer|lead|leader|sensor|build|built|design)\b/i,
  },
];

const HUMAN_CARE_PATTERNS: Array<{ area: string; regex: RegExp }> = [
  { area: 'exam or academic pressure', regex: /\b(exam fear|backlog|low marks|failed|syllabus|viva|placement)\b/i },
  { area: 'phone or focus distractions', regex: /\b(phone|mobile|social media|reels|youtube|distract|procrastinat)\b/i },
  { area: 'confidence or speaking hesitation', regex: /\b(hesitant|stage fear|shy|nervous|fluent|speak english|self doubt)\b/i },
  { area: 'sleep, fatigue, or health strain', regex: /\b(tired|exhausted|late night|insomnia|sick|headache|health|skipping meals)\b/i },
  { area: 'family or financial responsibilities', regex: /\b(family|parents|hostel|fees|expense|hospital|financial|money)\b/i },
];

function clampScore(val: number): number {
  return Math.round(Math.max(1, Math.min(10, val)) * 10) / 10;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  if (count === 1) return `${count} ${singular}`;
  return `${count} ${plural || `${singular}s`}`;
}

export function firstNameOf(fullName: string): string {
  const clean = fullName.trim().split(/\s+/)[0];
  if (!clean) return 'Scholar';
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

export function humanJoin(items: string[]): string {
  const clean = items.map((i) => i.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

export function normalizeHumanText(text: string): string {
  let out = String(text || '').trim();
  // Ensure missing spaces after sentence-ending punctuation are separated (preserving decimals & e.g./i.e.)
  out = out
    .replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e|etc)\./gi, '$1<DOT>')
    .replace(/(\d)\.(\d)/g, '$1<DOT>$2')
    .replace(/([.!?])([A-Za-z])/g, '$1 $2')
    .replace(/<DOT>/g, '.');

  for (const [pattern, replacement] of CONTRACTIONS) {
    out = out.replace(pattern, replacement);
  }

  // Normalize common spelling mistakes and informal texting shorthand while preserving readability
  out = out.replace(/\b[a-zA-Z]{1,24}\b/g, (word) => {
    const lower = word.toLowerCase().replace(/(.)\1{2,}/g, '$1$1');
    const mapped = COMMON_TYPO_MAP[lower];
    return mapped || word;
  });

  return out;
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

function matchesStemFuzzy(stem: string, stemSet: Set<string>): boolean {
  if (stemSet.has(stem)) return true;
  if (stem.length < 5) return false;
  for (const candidate of stemSet) {
    if (candidate.length >= 5 && editDistanceAtMostOne(stem, candidate)) {
      return true;
    }
  }
  return false;
}

export function stemWord(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(.)\1{2,}/g, '$1');
  if (w.length <= 3) return w;

  const irregular: Record<string, string> = {
    better: 'good',
    best: 'good',
    worse: 'bad',
    worst: 'bad',
    studies: 'studi',
    studying: 'studi',
    studied: 'studi',
    libraries: 'librari',
    difficulties: 'difficult',
    habits: 'habit',
    essays: 'essay',
    books: 'book',
    videos: 'video',
    friends: 'friend',
    learnt: 'learn',
    learned: 'learn',
    learning: 'learn',
    taught: 'teach',
    wrote: 'write',
    written: 'write',
    writing: 'write',
    spoke: 'speak',
    spoken: 'speak',
    speaking: 'speak',
  };
  if (irregular[w]) return irregular[w];

  if (w.endsWith('ly') && w.length >= 6) {
    w = w.slice(0, -2);
  } else if (w.endsWith('s') && !w.endsWith('ss') && w.length >= 5) {
    w = w.slice(0, -1);
  }

  const suffixes = [
    'ations', 'ation', 'ments', 'ment', 'ness', 'ities', 'ity',
    'ency', 'ancy', 'ence', 'ance', 'ent', 'ant', 'ive', 'ful', 'ous',
    'ing', 'ied', 'ies', 'ers', 'ed', 'es', 'al',
  ];
  for (const sfx of suffixes) {
    if (w.endsWith(sfx) && w.length - sfx.length >= 3) {
      w = w.slice(0, -sfx.length);
      if (sfx === 'ied' || sfx === 'ies') {
        w += 'i';
      }
      break;
    }
  }
  return w;
}

export function tokenizeText(text: string): string[] {
  return normalizeHumanText(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

export function splitHumanSentences(text: string): string[] {
  const protectedText = String(text || '')
    .replace(/\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e|etc)\./gi, '$1<DOT>')
    .replace(/(\d)\.(\d)/g, '$1<DOT>$2')
    .replace(/([.!?])([A-Za-z])/g, '$1 $2');

  return protectedText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/<DOT>/g, '.').trim())
    .filter((s) => s.length >= 4);
}

export function snippetText(text: string, maxLen = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

function matchPhrases(normalizedLower: string, phrases: string[]): string[] {
  const hits: string[] = [];
  for (const phrase of phrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(normalizedLower)) {
      hits.push(phrase);
    }
  }
  return hits;
}

export function extractSalientKeyphrases(text: string, limit = 5): string[] {
  const tokens = tokenizeText(text);
  const bigramScores = new Map<string, number>();
  const unigramScores = new Map<string, number>();

  for (let i = 0; i < tokens.length; i++) {
    const t1 = tokens[i];
    if (t1.length >= 4 && !STOP_WORDS.has(t1) && !/^\d+$/.test(t1)) {
      unigramScores.set(t1, (unigramScores.get(t1) || 0) + 1 + Math.min(0.6, t1.length * 0.05));
    }
    if (i + 1 < tokens.length) {
      const t2 = tokens[i + 1];
      if (
        t1.length >= 3 &&
        t2.length >= 3 &&
        !STOP_WORDS.has(t1) &&
        !STOP_WORDS.has(t2) &&
        !/^\d+$/.test(t1) &&
        !/^\d+$/.test(t2)
      ) {
        const bg = `${t1} ${t2}`;
        bigramScores.set(bg, (bigramScores.get(bg) || 0) + 2.2);
      }
    }
  }

  const rankedBigrams = Array.from(bigramScores.entries())
    .filter(([, score]) => score >= 2.2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([phrase]) => phrase);

  const rankedUnigrams = Array.from(unigramScores.entries())
    .filter(([word]) => !rankedBigrams.some((bg) => bg.includes(word)))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);

  return [...rankedBigrams, ...rankedUnigrams].slice(0, limit);
}

export function computeSemanticOverlap(textA: string, textB: string): number {
  const stemsA = new Set(
    tokenizeText(textA)
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
      .map(stemWord)
  );
  const stemsB = new Set(
    tokenizeText(textB)
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
      .map(stemWord)
  );
  if (stemsA.size === 0 || stemsB.size === 0) return 0;
  let shared = 0;
  for (const s of stemsA) {
    if (stemsB.has(s)) shared++;
  }
  return shared / Math.min(stemsA.size, stemsB.size);
}

function estimateSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

function selectStandoutHumanSentence(sentences: string[], topicStems: string[]): string {
  if (sentences.length === 0) return '';
  let best = sentences[0];
  let bestScore = -1;

  for (const sent of sentences) {
    const words = tokenizeText(sent);
    if (words.length < 8 || words.length > 34) continue;
    const lower = normalizeHumanText(sent).toLowerCase();
    const sentStems = new Set(words.map(stemWord));

    let score = 0;
    if (REFLECTION_PHRASES.some((p) => lower.includes(p))) score += 3;
    if (CAUSAL_PHRASES.some((p) => lower.includes(p))) score += 2;
    if (CONTRAST_PHRASES.some((p) => lower.includes(p))) score += 2;
    if (EXAMPLE_PHRASES.some((p) => lower.includes(p))) score += 1.5;
    if (topicStems.some((st) => sentStems.has(st))) score += 1.5;
    if (/\b(i|my|me)\b/i.test(lower)) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = sent;
    }
  }
  return snippetText(best, 145);
}

export function analyzeHumanText(rawText: string, topicHint = ''): NlpTextAnalysis {
  const normalizedText = normalizeHumanText(rawText);
  const lower = normalizedText.toLowerCase();
  const tokens = tokenizeText(rawText);
  const contentTokens = tokens.filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  const stems = contentTokens.map(stemWord);
  const uniqueStems = new Set(stems);
  const sentences = splitHumanSentences(rawText);
  const paragraphs = rawText
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const wordCount = tokens.length;
  const sentenceCount = sentences.length;
  const paragraphCount = Math.max(1, paragraphs.length);

  const sentenceLengths = sentences.map((s) => tokenizeText(s).length).filter((n) => n > 0);
  const avgSentenceLength =
    sentenceLengths.length > 0
      ? sentenceLengths.reduce((acc, n) => acc + n, 0) / sentenceLengths.length
      : wordCount;

  const variance =
    sentenceLengths.length > 1
      ? sentenceLengths.reduce((acc, n) => acc + (n - avgSentenceLength) ** 2, 0) /
        sentenceLengths.length
      : 0;
  const sentenceLengthStdDev = Math.sqrt(variance);

  const guiraudRichness =
    contentTokens.length > 0 ? uniqueStems.size / Math.sqrt(contentTokens.length) : 0;

  const causalMatches = matchPhrases(lower, CAUSAL_PHRASES);
  const contrastMatches = matchPhrases(lower, CONTRAST_PHRASES);
  const exampleMatches = matchPhrases(lower, EXAMPLE_PHRASES);
  const reflectionMatches = matchPhrases(lower, REFLECTION_PHRASES);
  const commitmentMatches = matchPhrases(lower, COMMITMENT_PHRASES);
  const breakthroughMatches = matchPhrases(lower, BREAKTHROUGH_PHRASES);

  // Negation-aware affect counting (3-word negation window)
  let gritToneCount = 0;
  let struggleToneCount = 0;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const negated =
      (i >= 1 && NEGATION_WORDS.has(tokens[i - 1])) ||
      (i >= 2 && NEGATION_WORDS.has(tokens[i - 2])) ||
      (i >= 3 && NEGATION_WORDS.has(tokens[i - 3]));

    if (GRIT_LEXICON.has(tok)) {
      if (negated) struggleToneCount++;
      else gritToneCount++;
    } else if (STRUGGLE_LEXICON.has(tok)) {
      if (negated) gritToneCount++;
      else struggleToneCount++;
    }
  }

  const matchedThemes = THEME_PATTERNS.filter((t) => t.regex.test(normalizedText)).map(
    (t) => t.label
  );
  const salientKeyphrases = extractSalientKeyphrases(rawText, 5);
  const longSentences = sentences.filter((s) => tokenizeText(s).length > 32);

  let repeatedOpenersCount = 0;
  for (let i = 1; i < sentences.length; i++) {
    const prevFirst = tokenizeText(sentences[i - 1])[0];
    const currFirst = tokenizeText(sentences[i])[0];
    if (prevFirst && currFirst && prevFirst === currFirst) {
      repeatedOpenersCount++;
    }
  }

  const topicStems = tokenizeText(topicHint)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
    .map(stemWord);
  const standoutSentence = selectStandoutHumanSentence(sentences, topicStems);

  const vagueFillersFound = matchPhrases(lower, VAGUE_FILLER_PHRASES);
  const passiveCueCount = (normalizedText.match(PASSIVE_CUES_REGEX) || []).length;

  const totalSyllables = tokens.reduce((acc, t) => acc + estimateSyllables(t), 0);
  const safeSents = Math.max(1, sentenceCount);
  const safeWords = Math.max(1, wordCount);
  const rawGrade = 0.39 * (safeWords / safeSents) + 11.8 * (totalSyllables / safeWords) - 15.59;
  const readabilityGrade = Math.round(Math.max(4, Math.min(16, rawGrade)) * 10) / 10;

  const middleParagraphText =
    paragraphs.length >= 3
      ? paragraphs.slice(1, -1).join(' ').toLowerCase()
      : paragraphs.length === 2
      ? paragraphs[1].toLowerCase()
      : lower;
  const hasDevelopedMiddleBody =
    tokenizeText(middleParagraphText).length >= 35 &&
    (CAUSAL_PHRASES.some((p) => middleParagraphText.includes(p)) ||
      EXAMPLE_PHRASES.some((p) => middleParagraphText.includes(p)) ||
      CONTRAST_PHRASES.some((p) => middleParagraphText.includes(p)));

  return {
    rawText,
    normalizedText,
    tokens,
    stems,
    uniqueStems,
    sentences,
    paragraphs,
    wordCount,
    sentenceCount,
    paragraphCount,
    avgSentenceLength,
    sentenceLengthStdDev,
    guiraudRichness,
    causalMatches,
    contrastMatches,
    exampleMatches,
    reflectionMatches,
    commitmentMatches,
    gritToneCount,
    struggleToneCount,
    breakthroughToneCount: breakthroughMatches.length,
    matchedThemes,
    salientKeyphrases,
    longSentences,
    repeatedOpenersCount,
    standoutSentence,
    vagueFillersFound,
    passiveCueCount,
    readabilityGrade,
    hasDevelopedMiddleBody,
  };
}

export function analyzeEssayWithNlp(params: {
  topic: string;
  booksReferenced: string;
  content: string;
  readingTitles: string[];
  deepMode: boolean;
  studentFirstName?: string;
}): EssayNlpDiagnostics {
  const topic = params.topic || 'Monthly Reflection Essay';
  const booksRef = params.booksReferenced || '';
  const nlp = analyzeHumanText(params.content || '', topic);

  const topicTokens = tokenizeText(topic).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  const topicStems = Array.from(new Set(topicTokens.map(stemWord)));
  const matchedTopicStems = topicStems.filter((st) => matchesStemFuzzy(st, nlp.uniqueStems));
  const topicCoverage =
    topicStems.length > 0 ? matchedTopicStems.length / topicStems.length : 0.72;

  const bookSourceText = [booksRef, ...params.readingTitles].join(' ');
  const bookTokens = tokenizeText(bookSourceText).filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  const bookStems = Array.from(new Set(bookTokens.map(stemWord)));
  const matchedBookStems = bookStems.filter((st) => matchesStemFuzzy(st, nlp.uniqueStems));
  const hasBookReferenceInEssay =
    matchedBookStems.length > 0 ||
    /\b(book|author|chapter|video|lecture|story|biography|read|reading)\b/i.test(nlp.normalizedText);

  const discourseTotal =
    nlp.causalMatches.length +
    nlp.contrastMatches.length +
    nlp.exampleMatches.length +
    nlp.reflectionMatches.length;

  const lengthFactor =
    nlp.wordCount >= 320
      ? 1.0
      : nlp.wordCount >= 220
      ? 0.92
      : nlp.wordCount >= 140
      ? 0.8
      : nlp.wordCount >= 70
      ? 0.66
      : 0.48;

  const lastParagraph = (
    nlp.paragraphs[nlp.paragraphs.length - 1] ||
    nlp.sentences[nlp.sentences.length - 1] ||
    ''
  ).toLowerCase();
  const hasExplicitConclusion =
    nlp.commitmentMatches.length > 0 ||
    /\b(in conclusion|to conclude|ultimately|overall|in summary|finally|takeaway|lesson)\b/i.test(
      `${nlp.normalizedText}\n${lastParagraph}`
    ) ||
    (nlp.paragraphCount >= 3 && tokenizeText(lastParagraph).length >= 18);

  const sentencePenalty =
    (nlp.longSentences.length > 0 ? Math.min(0.8, nlp.longSentences.length * 0.3) : 0) +
    (nlp.repeatedOpenersCount >= 3 ? 0.35 : 0) +
    (nlp.avgSentenceLength < 6 ? 0.5 : 0);

  const rhythmBonus = nlp.sentenceLengthStdDev >= 3.5 && nlp.sentenceCount >= 4 ? 0.45 : 0;

  const topicRelevance = clampScore(5.3 + topicCoverage * 3.3 + lengthFactor * 1.1);
  const clarity = clampScore(
    5.1 + Math.min(2.4, nlp.guiraudRichness * 0.42) + lengthFactor * 1.2 + rhythmBonus - sentencePenalty
  );
  const logicalStructure = clampScore(
    4.7 +
      Math.min(2.1, nlp.paragraphCount * 0.62) +
      Math.min(1.9, (nlp.causalMatches.length + nlp.contrastMatches.length) * 0.38) +
      lengthFactor * 1.0
  );
  const depthOfThought = clampScore(
    4.7 +
      lengthFactor * 1.9 +
      Math.min(1.8, (nlp.reflectionMatches.length + nlp.contrastMatches.length) * 0.42) +
      (hasBookReferenceInEssay ? 1.0 : 0.2)
  );
  const criticalReasoning = clampScore(
    4.6 +
      Math.min(2.8, (nlp.causalMatches.length + nlp.contrastMatches.length + nlp.exampleMatches.length) * 0.42) +
      lengthFactor * 1.3
  );
  const realLifeConnections = clampScore(
    4.8 +
      Math.min(2.6, (nlp.exampleMatches.length + nlp.reflectionMatches.length) * 0.48) +
      Math.min(1.0, nlp.matchedThemes.length * 0.25) +
      lengthFactor * 1.0
  );
  const conclusionQuality = clampScore(
    4.7 + (hasExplicitConclusion ? 2.6 : 0.9) + Math.min(0.6, nlp.commitmentMatches.length * 0.3) + lengthFactor * 1.1
  );

  const overallEssayScore = clampScore(
    (topicRelevance +
      clarity +
      logicalStructure +
      depthOfThought +
      criticalReasoning +
      realLifeConnections +
      conclusionQuality) /
      7
  );

  const openingSentence = nlp.sentences[0] ? snippetText(nlp.sentences[0], 130) : '';
  const closingSentence =
    nlp.sentences.length > 1 ? snippetText(nlp.sentences[nlp.sentences.length - 1], 130) : openingSentence;
  const midPointSentence =
    nlp.sentences.length >= 3
      ? snippetText(nlp.sentences[Math.floor(nlp.sentences.length / 2)], 125)
      : openingSentence;
  const longestSentenceSample =
    nlp.longSentences.length > 0 ? snippetText(nlp.longSentences[0], 110) : '';

  const detectedToneLabel: EssayNlpDiagnostics['detectedToneLabel'] =
    nlp.wordCount < 60
      ? 'Brief / Developing'
      : nlp.struggleToneCount > nlp.gritToneCount + 1
      ? 'Honest & Navigating Challenges'
      : nlp.gritToneCount >= 2 || nlp.commitmentMatches.length >= 1
      ? 'Reflective & Determined'
      : 'Balanced & Thoughtful';

  const voiceHighlight = nlp.standoutSentence || openingSentence;

  const detailedEvaluation = [
    `Your essay "${topic}" (${pluralize(nlp.wordCount, 'word')}) expresses your own perspective clearly${
      voiceHighlight ? `, especially when you wrote: "${voiceHighlight}".` : '.'
    }`,
    discourseTotal >= 2
      ? `You explained your ideas well with reasons and real examples.`
      : `Add one "because..." reason and one short real-life example to make your main point stronger.`,
    nlp.longSentences.length > 0
      ? `Splitting long sentences like "${snippetText(longestSentenceSample, 75)}" into two short lines will make it easier to read.`
      : !hasExplicitConclusion
      ? `End with 1–2 clear lines stating what you learned and one small step for next month.`
      : `Your ending ("${closingSentence}") leaves a clear final thought.`,
  ]
    .filter(Boolean)
    .join(' ');

  const bookLearningIntegration = hasBookReferenceInEssay
    ? `You connected "${booksRef || humanJoin(params.readingTitles) || 'your reading'}" directly inside your essay.`
    : `Next time, mention one idea from "${booksRef || humanJoin(params.readingTitles) || 'your book/video'}" inside an essay paragraph.`;

  return {
    ...nlp,
    topicRelevance,
    clarity,
    logicalStructure,
    depthOfThought,
    criticalReasoning,
    realLifeConnections,
    conclusionQuality,
    overallEssayScore,
    matchedTopicStems,
    matchedBookStems,
    hasBookReferenceInEssay,
    hasExplicitConclusion,
    openingSentence,
    closingSentence,
    midPointSentence,
    longestSentenceSample,
    detectedToneLabel,
    scores: {
      topicRelevance,
      clarity,
      logicalStructure,
      depthOfThought,
      criticalReasoning,
      realLifeConnections,
      conclusionQuality,
      overallEssayScore,
      detailedEvaluation,
      bookLearningIntegration,
    },
  };
}

export function analyzeHumanContextNlp(params: {
  textSamples: string[];
  essayText: string;
  projectText: string;
  readingText: string;
}): HumanContextNlpSummary {
  const combined = params.textSamples.filter(Boolean).join(' \n ');
  const nlp = analyzeHumanText(combined);
  const struggleKeywordsFound = Array.from(
    new Set(nlp.tokens.filter((t) => STRUGGLE_LEXICON.has(t)))
  ).slice(0, 5);

  const humanCareAreas = HUMAN_CARE_PATTERNS.filter((p) => p.regex.test(nlp.normalizedText)).map(
    (p) => p.area
  );

  return {
    themes: nlp.matchedThemes,
    salientConcepts: nlp.salientKeyphrases,
    hasStressSignals: nlp.struggleToneCount >= 2,
    hasBreakthroughSignals: nlp.breakthroughToneCount >= 1 || nlp.gritToneCount >= 4,
    hasStrongGrowthMindset: nlp.gritToneCount >= 3 || nlp.commitmentMatches.length >= 2,
    struggleKeywordsFound,
    humanCareAreas,
    essayToProjectOverlap: computeSemanticOverlap(params.essayText, params.projectText),
    essayToReadingOverlap: computeSemanticOverlap(params.essayText, params.readingText),
  };
}

export type StudentIntentKind =
  | 'practice_gap'
  | 'concept_confusion'
  | 'focus_distraction'
  | 'time_pressure'
  | 'confidence_expression'
  | 'exam_anxiety'
  | 'sleep_stamina'
  | 'project_building'
  | 'emotional_strain'
  | 'steady_momentum';

export interface UnderstoodStudentIntent {
  intent: StudentIntentKind;
  coreIdea: string;
  quotedThought: string;
  plainMeaning: string;
}

const INTENT_RULES: Array<{ intent: StudentIntentKind; regex: RegExp }> = [
  {
    intent: 'focus_distraction',
    regex: /\b(phone|mobile|reels|social media|youtube|distract|procrastinat|scroll|lazy|skip|wasting time)\b/gi,
  },
  {
    intent: 'exam_anxiety',
    regex: /\b(exam|marks|grade|silly mistake|blank|viva|backlog|fail|failed|test anxiety|paper)\b/gi,
  },
  {
    intent: 'concept_confusion',
    regex: /\b(confus|forget|forgot|remember|understand|weak|hard|tough|derivation|proof|concept|grammar|theory|unclear)\b/gi,
  },
  {
    intent: 'practice_gap',
    regex: /\b(practice|problem|numerical|exercise|solve|coding|debug|bug|error|more questions|speed|accuracy)\b/gi,
  },
  {
    intent: 'time_pressure',
    regex: /\b(time|schedule|timetable|rush|pending|late|deadline|busy|manage|incomplete|backlog)\b/gi,
  },
  {
    intent: 'confidence_expression',
    regex: /\b(english|speak|speaking|fluent|fluency|stage|shy|hesitant|nervous|presentation|communicate|vocabulary)\b/gi,
  },
  {
    intent: 'sleep_stamina',
    regex: /\b(sleep|late night|wake|tired|exhaust|meal|breakfast|food|junk|health|headache|stamina)\b/gi,
  },
  {
    intent: 'emotional_strain',
    regex: /\b(stress|anxious|worry|worried|overwhelm|lonely|pressure|burnout|sad|scared|homesick|fees|financial|hospital|illness|family issue|family problem|hostel issue|hostel problem|need support|emotional)\b/gi,
  },
  {
    intent: 'project_building',
    regex: /\b(project|prototype|sensor|circuit|app|code|model|system|build|built|test|tested|workshop|team|lead)\b/gi,
  },
];

export function understandStudentEntry(text: string, fallbackTopic = 'your work'): UnderstoodStudentIntent {
  const clean = text.trim();
  const normalized = normalizeHumanText(clean);
  const phrases = extractSalientKeyphrases(clean, 3);
  const coreIdea = phrases[0] || fallbackTopic;
  const quotedThought = snippetText(clean, 105);

  let detected: StudentIntentKind = 'steady_momentum';
  let bestScore = 0;
  for (const rule of INTENT_RULES) {
    const matches = normalized.match(rule.regex);
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      bestScore = score;
      detected = rule.intent;
    }
  }

  const meaningMap: Record<StudentIntentKind, string> = {
    focus_distraction: `You shared that staying away from distractions around ${coreIdea} has been taking away study focus.`,
    exam_anxiety: `You are working to turn exam pressure and marks around ${coreIdea} into calmer performance.`,
    concept_confusion: `You noticed that understanding the core ideas of ${coreIdea} clearly still feels tricky.`,
    practice_gap: `You feel that ${coreIdea} needs more hands-on practice rather than just reading notes.`,
    time_pressure: `You are trying to balance tight schedules and finish ${coreIdea} without last-minute rush.`,
    confidence_expression: `You want to feel more relaxed and confident expressing your thoughts around ${coreIdea}.`,
    sleep_stamina: `Your daily energy, sleep, or meal timing around ${coreIdea} is affecting how fresh you feel.`,
    emotional_strain: `You are carrying real personal or workload pressure around ${coreIdea} and deserve steady support.`,
    project_building: `You are actively building and testing ${coreIdea} step by step in the real world.`,
    steady_momentum: `You are making honest, steady progress with ${coreIdea} and are ready for the next small stretch.`,
  };

  return {
    intent: detected,
    coreIdea,
    quotedThought,
    plainMeaning: meaningMap[detected],
  };
}

export function understandFullMteMessage(params: {
  studentFirstName: string;
  monthLabel: string;
  essayTopic: string;
  essayContent: string;
  booksReferenced: string;
  subjects: Array<{ subjectName: string; selfAssessment: number; justification: string }>;
  projectTitle: string;
  projectProgress: string;
  difficultiesText: string;
  habitReflection: string;
  comingGoalTitle?: string;
}): string {
  const firstName = params.studentFirstName || 'You';
  const essayIntention = understandStudentEntry(
    `${params.essayTopic}. ${params.essayContent}`,
    params.essayTopic || 'your reflection'
  );
  const essaySents = splitHumanSentences(params.essayContent);
  const essayAnchor = selectStandoutHumanSentence(essaySents, []) || snippetText(params.essayContent, 125);

  const weakestSub =
    params.subjects.length > 0
      ? [...params.subjects].sort((a, b) => a.selfAssessment - b.selfAssessment)[0]
      : null;
  const strongestSub =
    params.subjects.length > 0
      ? [...params.subjects].sort((a, b) => b.selfAssessment - a.selfAssessment)[0]
      : null;

  const mteCombined = [
    ...params.subjects.map((s) => s.justification),
    params.projectProgress,
    params.difficultiesText,
    params.habitReflection,
  ]
    .filter(Boolean)
    .join(' ');
  const mteUnderstood = understandStudentEntry(mteCombined, params.projectTitle || 'your studies');

  const lines: string[] = [];
  if (essayAnchor) {
    lines.push(
      `${firstName}, in your ${params.monthLabel} MTE and essay ("${params.essayTopic}"), you wanted to share that: ${essayIntention.plainMeaning.replace(/^You\s+/i, 'you ')} (shown when you wrote: "${essayAnchor}").`
    );
  } else {
    lines.push(
      `${firstName}, in your ${params.monthLabel} MTE, ${essayIntention.plainMeaning.replace(/^You\s+/i, 'you ')}`
    );
  }

  const extraDetails: string[] = [];
  if (strongestSub && weakestSub && strongestSub.subjectName !== weakestSub.subjectName) {
    extraDetails.push(
      `you feel confident in ${strongestSub.subjectName} (${strongestSub.selfAssessment}/10) while finding ${weakestSub.subjectName} (${weakestSub.selfAssessment}/10) harder`
    );
  } else if (strongestSub) {
    extraDetails.push(`you are focusing on ${strongestSub.subjectName} (${strongestSub.selfAssessment}/10)`);
  }
  if (params.projectTitle && params.projectProgress) {
    extraDetails.push(`you are working on "${params.projectTitle}"`);
  }
  if (params.difficultiesText.trim().length >= 6) {
    extraDetails.push(mteUnderstood.plainMeaning.replace(/^You\s+/i, 'and '));
  }
  if (params.comingGoalTitle) {
    extraDetails.push(`your main goal ahead is "${params.comingGoalTitle}"`);
  }

  if (extraDetails.length > 0) {
    lines.push(`Across your MTE, ${humanJoin(extraDetails)}.`);
  }

  return lines.join(' ');
}

export function buildEssayNlpSuggestions(params: {
  essayTopic: string;
  booksReferenced: string;
  readingTitles: string[];
  diag: EssayNlpDiagnostics;
  studentFirstName?: string;
}): {
  primaryEssayImprovementArea: ImprovementAreaDetail;
  topEssayRecommendations: string[];
} {
  const { essayTopic, booksReferenced, readingTitles, diag } = params;
  const firstName = params.studentFirstName || 'You';
  const readingAnchor = readingTitles[0] || booksReferenced || 'your Section 6 book or video';
  const discourseCount =
    diag.causalMatches.length + diag.contrastMatches.length + diag.exampleMatches.length;
  const mainIdea = diag.salientKeyphrases[0] || essayTopic;
  const anchorSentence = diag.standoutSentence || diag.openingSentence;

  let focusTitle = `Essay Growth: Sharpening "${essayTopic}"`;
  let whatNeedsImprovement = '';
  let howToImprove = '';
  let practicalAction = '';
  let howSuccessMeasured = '';

  if (diag.wordCount < 160 || diag.paragraphCount < 2) {
    focusTitle = `Essay Flow: Expanding Your Thoughts on "${essayTopic}"`;
    whatNeedsImprovement = `You wrote ${pluralize(diag.wordCount, 'word')} in ${pluralize(
      diag.paragraphCount,
      'paragraph'
    )}, so your main idea around "${mainIdea}" ends before you can share a full real-life example.`;
    howToImprove = `Strategy: (1) Keep your opening line ("${snippetText(
      diag.openingSentence || essayTopic,
      65
    )}") as Paragraph 1. (2) Add Paragraph 2 starting with "For example, this month I..." to tell one real story. (3) In Paragraph 3, write 2–3 lines about "${readingAnchor}". (4) End with one habit for next month.`;
    practicalAction = `Write 4 short paragraphs (around 220 words total) on "${essayTopic}" so every idea has breathing room.`;
    howSuccessMeasured =
      'Your next essay has 3–4 separated paragraphs, 200+ words, one real story, and a clear ending.';
  } else if (!diag.hasBookReferenceInEssay) {
    focusTitle = `Essay Connection: Linking "${readingAnchor}" to "${essayTopic}"`;
    whatNeedsImprovement = `Your thoughts on "${mainIdea}" sound sincere, but the essay does not yet show how "${readingAnchor}" connects to your own life.`;
    howToImprove = `Strategy: (1) Pick just one line or lesson you liked in "${readingAnchor}". (2) Write it in your own simple words inside Paragraph 3. (3) Add one sentence starting with "I saw this in my own life when..." to connect it to "${essayTopic}".`;
    practicalAction = `In Paragraph 3 of your next essay, link one lesson from "${readingAnchor}" directly to a moment from your week.`;
    howSuccessMeasured =
      'A reader can clearly see both your personal story and one specific idea from your reading.';
  } else if (discourseCount < 3 || diag.contrastMatches.length === 0) {
    focusTitle = `Essay Depth: Explaining "Why" and Real-Life Challenges in "${essayTopic}"`;
    whatNeedsImprovement = `You share good points around "${mainIdea}", and adding simple connecting words ("because", "for example", "however") will help the reader feel why this mattered to you.`;
    howToImprove = `Strategy: (1) Read your middle line ("${snippetText(
      diag.midPointSentence || anchorSentence,
      70
    )}"). (2) Right after it, add "This happened because..." (3) Add one honest "However, at first it was hard because..." sentence to show real-life balance.`;
    practicalAction = `After each main point in your essay, add one "because..." reason and one "for example..." moment from your week.`;
    howSuccessMeasured =
      'Your essay naturally explains why things happened and includes at least one real challenge you handled.';
  } else if (diag.longSentences.length > 0 || diag.vagueFillersFound.length >= 2 || !diag.hasExplicitConclusion) {
    focusTitle = `Essay Clarity: Making "${essayTopic}" Crisp & Memorable`;
    whatNeedsImprovement =
      diag.longSentences.length > 0
        ? `Your long line ("${snippetText(
            diag.longestSentenceSample,
            75
          )}") packs too many thoughts together, making strong ideas harder to catch.`
        : diag.vagueFillersFound.length >= 2
        ? `Phrases like "${diag.vagueFillersFound
            .slice(0, 2)
            .join('" and "')}" are a little general compared to your specific ideas on "${mainIdea}".`
        : `Your middle ideas around "${mainIdea}" are strong, and a warmer 2-sentence ending will leave a clearer takeaway.`;
    howToImprove =
      diag.longSentences.length > 0
        ? `Strategy: (1) Read your draft out loud once. (2) Every time you pause for breath—especially in "${snippetText(
            diag.longestSentenceSample,
            60
          )}"—put a full stop and start a fresh sentence. (3) End with "Next month, I will practice...".`
        : `Strategy: (1) Spot any general phrase (${
            diag.vagueFillersFound[0] || 'like "many things"'
          }) and replace it with one exact number, subject, or moment. (2) End your final paragraph with 2 clear lines: what you learned and what you will do next.`;
    practicalAction =
      diag.longSentences.length > 0
        ? `Read your essay aloud once and split any 30+ word sentence into two short, clear lines.`
        : `Replace general phrases with one real detail and end with a 2-sentence personal takeaway on "${essayTopic}".`;
    howSuccessMeasured =
      'Every sentence reads smoothly in one breath and your ending states one clear next step.';
  } else {
    focusTitle = `Essay Craft: Deepening Perspective on "${essayTopic}"`;
    whatNeedsImprovement = `Your essay already blends clear personal voice ("${snippetText(
      anchorSentence,
      65
    )}") with "${readingAnchor}"—your next step is testing a gentle second viewpoint.`;
    howToImprove = `Strategy: (1) Keep your natural storytelling tone around "${mainIdea}". (2) Before your conclusion, add 2 lines starting with "Some people feel..., yet in my experience...". (3) Close with how you will apply this next month.`;
    practicalAction = `Keep your personal voice and add one "Some might say..., yet I noticed..." reflection before your conclusion.`;
    howSuccessMeasured =
      'Essay maintains >= 8.5/10 clarity while showing thoughtful balance between two viewpoints.';
  }

  const primaryEssayImprovementArea: ImprovementAreaDetail = {
    areaTitle: focusTitle,
    whatStudentIsDoing: `${firstName} wrote ${pluralize(diag.wordCount, 'word')} on "${essayTopic}"${
      anchorSentence ? `, highlighting "${snippetText(anchorSentence, 80)}"` : ''
    }.`,
    whatNeedsImprovement,
    whyItMatters:
      'Writing in simple, clear words helps you organize your own thoughts, express yourself confidently, and learn deeper from every experience.',
    howToImprove,
    practicalAction,
    howSuccessMeasured,
  };

  // ALWAYS put Essay-based suggestion FIRST at index 0 starting with "For your essay"
  const topEssayRecommendations: string[] = [
    `For your essay ("${essayTopic}"): ${practicalAction} ${howToImprove}`,
  ];

  return {
    primaryEssayImprovementArea,
    topEssayRecommendations,
  };
}

export interface FilledSectionsInput {
  studentFirstName: string;
  subjects: Array<{ subjectName: string; selfAssessment: number; justification: string }>;
  projectTitle: string;
  projectProgress: string;
  extraEnglish: string;
  extraEnglishReflection: string;
  activities: Array<{ activityName: string; category: string; participationAndProgress: string }>;
  coOverallPlan: string;
  hasDifficulties: boolean;
  difficultiesText: string;
  exams: Array<{ examName: string; marksOrGrade: string; maxMarksOrScale: string; reflection: string }>;
  allReading: Array<{ title: string; mediaType: string; ladderStatus: string; reviewSummary: string }>;
  exerciseRoutine: string;
  exerciseDays: number;
  sleepSchedule: string;
  sleepHours: number;
  eatHabits: string;
  habitReflection: string;
  connections: Array<{ personNameOrInitials: string; context: string; whatYouLearnt: string }>;
  prevGoals: Array<{ previousGoal: string; completionStatus: string; reflection: string }>;
  comingGoals: Array<{ goalTitle: string; category: string; measurableStep: string }>;
  essayTopic: string;
  booksReferenced: string;
  essayDiag: EssayNlpDiagnostics;
}

export function buildFilledSectionSuggestions(input: FilledSectionsInput): {
  improvementAreas: ImprovementAreaDetail[];
  specificRecommendations: string[];
} {
  const { essayDiag } = input;
  const essayOut = buildEssayNlpSuggestions({
    essayTopic: input.essayTopic,
    booksReferenced: input.booksReferenced,
    readingTitles: input.allReading.map((r) => r.title),
    diag: essayDiag,
    studentFirstName: input.studentFirstName,
  });

  return {
    improvementAreas: [essayOut.primaryEssayImprovementArea],
    specificRecommendations: [...essayOut.topEssayRecommendations],
  };
}


