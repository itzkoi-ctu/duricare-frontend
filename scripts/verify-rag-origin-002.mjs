import http from 'http';
import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import crypto from 'crypto';
import { pathToFileURL } from 'url';
import { build as viteBuild } from 'vite';
import puppeteer from 'puppeteer';

const SCRIPT_DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const WORKTREE_ROOT = path.resolve(SCRIPT_DIR, '..');
const DIST_DIR = path.join(WORKTREE_ROOT, 'dist');
const TMP_DIR = path.join(WORKTREE_ROOT, '.tmp-verify-rag-origin-002');
const EVIDENCE_DIR = 'C:/Users/default.LAPTOP-9T9UMS3I/.gemini/antigravity/brain/2cc3cdd9-0f13-4c1a-bbe7-141069b357d2/evidence/fe-rag-origin-002';
const PORT = 5205;
const BASE_URL = `http://127.0.0.1:${PORT}`;

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const results = [];
let passed = 0;
let failed = 0;

function record(id, name, fn) {
  try {
    fn();
    passed++;
    results.push({ id, name, status: 'PASS' });
    console.log(`  [PASS] ${id}: ${name}`);
  } catch (err) {
    failed++;
    results.push({ id, name, status: 'FAIL', error: err instanceof Error ? err.message : String(err) });
    console.error(`  [FAIL] ${id}: ${name} ->`, err);
  }
}

async function recordAsync(id, name, fn) {
  try {
    await fn();
    passed++;
    results.push({ id, name, status: 'PASS' });
    console.log(`  [PASS] ${id}: ${name}`);
  } catch (err) {
    failed++;
    results.push({ id, name, status: 'FAIL', error: err instanceof Error ? err.message : String(err) });
    console.error(`  [FAIL] ${id}: ${name} ->`, err);
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function createSpaServer(port) {
  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    const filePath = path.join(DIST_DIR, urlPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      return fs.createReadStream(filePath).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(path.join(DIST_DIR, 'index.html')).pipe(res);
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server)));
}

// ---------------------------------------------------------------------------
// 1. Bundle & Test Production originValidation.ts + citationParser.ts
// ---------------------------------------------------------------------------
console.log('[1/2] Bundling production originValidation.ts and running unit assertions...');
await viteBuild({
  root: WORKTREE_ROOT,
  configFile: false,
  logLevel: 'silent',
  build: {
    ssr: true,
    outDir: TMP_DIR,
    emptyOutDir: true,
    rollupOptions: {
      input: {
        originValidation: path.resolve(WORKTREE_ROOT, 'src/utils/originValidation.ts'),
        citationParser: path.resolve(WORKTREE_ROOT, 'src/utils/citationParser.ts'),
        governanceApi: path.resolve(WORKTREE_ROOT, 'src/api/governance.ts'),
      },
      output: {
        entryFileNames: '[name].mjs',
        format: 'esm',
      },
    },
  },
});

const originMod = await import(pathToFileURL(path.join(TMP_DIR, 'originValidation.mjs')).href);
const citationMod = await import(pathToFileURL(path.join(TMP_DIR, 'citationParser.mjs')).href);
const governanceApiMod = await import(pathToFileURL(path.join(TMP_DIR, 'governanceApi.mjs')).href);

record('U1', 'UTF-16 300/2000 boundary checks (NFC + surrogate pairs)', () => {
  const valid300 = '👍'.repeat(150);
  const invalid301 = `${'👍'.repeat(150)}a`;
  const rValid = originMod.buildAndValidateDraftOrigin({
    ...originMod.INITIAL_ORIGIN_FORM_STATE,
    originClass: 'EXPERT_AUTHORED',
    authorState: 'NAMED',
    publicAuthorName: valid300,
    authorshipEvidence: 'e'.repeat(2000),
    displayAuthorizationEvidence: 'd'.repeat(2000),
  });
  assert.equal(Object.keys(rValid.fieldErrors).length, 0);

  const rInvalid = originMod.buildAndValidateDraftOrigin({
    ...originMod.INITIAL_ORIGIN_FORM_STATE,
    originClass: 'EXPERT_AUTHORED',
    authorState: 'NAMED',
    publicAuthorName: invalid301,
    authorshipEvidence: 'e'.repeat(2001),
    displayAuthorizationEvidence: 'd'.repeat(2001),
  });
  assert.ok(rInvalid.fieldErrors['origin.publicAuthorName']);
  assert.ok(rInvalid.fieldErrors['origin.authorshipEvidence']);
  assert.ok(rInvalid.fieldErrors['origin.displayAuthorizationEvidence']);
});

record('U2', 'Rejects NUL, unpaired surrogate, ISO control in publicAuthorName while allowing newline in evidence', () => {
  const rCtrl = originMod.buildAndValidateDraftOrigin({
    ...originMod.INITIAL_ORIGIN_FORM_STATE,
    originClass: 'EXPERT_AUTHORED',
    authorState: 'NAMED',
    publicAuthorName: 'TS. An\x07CTU',
    authorshipEvidence: 'Line 1\nLine 2',
  });
  assert.ok(rCtrl.fieldErrors['origin.publicAuthorName']);
  assert.equal(rCtrl.fieldErrors['origin.authorshipEvidence'], undefined);

  const rSurrogate = originMod.buildAndValidateDraftOrigin({
    ...originMod.INITIAL_ORIGIN_FORM_STATE,
    originClass: 'EXPERT_AUTHORED',
    authorState: 'NAMED',
    publicAuthorName: 'TS. An\uD800',
    authorshipEvidence: 'Bad\u0000Nul',
  });
  assert.ok(rSurrogate.fieldErrors['origin.publicAuthorName']);
  assert.ok(rSurrogate.fieldErrors['origin.authorshipEvidence']);
});

record('U3', 'originalExpertUserId safe integer check rejects overflow/negative/non-digits', () => {
  assert.deepEqual(originMod.parseOriginalExpertUserIdInput(''), { value: null, error: null });
  assert.deepEqual(originMod.parseOriginalExpertUserIdInput('1042'), { value: 1042, error: null });
  assert.ok(originMod.parseOriginalExpertUserIdInput('0').error);
  assert.ok(originMod.parseOriginalExpertUserIdInput('9007199254740993').error);
  assert.ok(originMod.parseOriginalExpertUserIdInput('10abc').error);
});

record('U4', 'WITHHELD/UNKNOWN forces publicAuthorName=null and displayAuthorized=false in draft normalization', () => {
  const r = originMod.buildAndValidateDraftOrigin({
    ...originMod.INITIAL_ORIGIN_FORM_STATE,
    originClass: 'EXTERNAL_REFERENCE',
    authorState: 'WITHHELD',
    publicAuthorName: 'Should Be Stripped',
    displayAuthorized: true,
    authorshipEvidence: 'Contract #18',
  });
  assert.equal(r.payload.publicAuthorName, null);
  assert.equal(r.payload.displayAuthorized, false);
});

record('U5', 'validateOriginForSubmission enforces strict BE OriginService rules', () => {
  assert.equal(originMod.validateOriginForSubmission(null).isValid, false);
  assert.equal(
    originMod.validateOriginForSubmission({
      originClass: 'UNDETERMINED',
      authorState: 'UNKNOWN',
      publicAuthorName: null,
      declarationConfirmed: true,
      displayAuthorized: false,
      authorshipEvidence: 'Note',
      displayAuthorizationEvidence: null,
      originalExpertUserId: null,
    }).isValid,
    false
  );
  assert.equal(
    originMod.validateOriginForSubmission({
      originClass: 'EXPERT_AUTHORED',
      authorState: 'NAMED',
      publicAuthorName: 'TS. An',
      declarationConfirmed: true,
      displayAuthorized: true,
      authorshipEvidence: 'Bien ban CTU',
      displayAuthorizationEvidence: 'Quyet dinh 04',
      originalExpertUserId: 1042,
    }).isValid,
    true
  );
  assert.equal(
    originMod.validateOriginForSubmission({
      originClass: 'EXTERNAL_REFERENCE',
      authorState: 'WITHHELD',
      publicAuthorName: null,
      declarationConfirmed: true,
      displayAuthorized: false,
      authorshipEvidence: 'Hop dong bao mat #99',
      displayAuthorizationEvidence: null,
      originalExpertUserId: null,
    }).isValid,
    true
  );
});

record('U6', 'buildPublicOriginPreview never leaks private evidence or IDs and respects WITHHELD', () => {
  const withheld = originMod.buildPublicOriginPreview({
    originClass: 'EXPERT_AUTHORED',
    authorState: 'WITHHELD',
    publicAuthorName: 'SECRET-NAME-SHOULD-NOT-SHOW',
    declarationConfirmed: true,
    displayAuthorized: false,
    authorshipEvidence: 'TOP-SECRET-AUTHORSHIP-EVIDENCE',
    displayAuthorizationEvidence: 'TOP-SECRET-DISPLAY-EVIDENCE',
    originalExpertUserId: 9999,
  });
  const jsonStr = JSON.stringify(withheld);
  assert.equal(withheld.isPublicNamed, false);
  assert.equal(withheld.publicAuthorDisplay, 'Không hiển thị tên tác giả công khai');
  assert.equal(jsonStr.includes('TOP-SECRET'), false);
  assert.equal(jsonStr.includes('9999'), false);
});

record('U7', 'citationParser extractCitations sanity check unchanged', () => {
  const res = citationMod.extractCitations('Khuyến nghị tưới ẩm cho sầu riêng.');
  assert.equal(res.cleanContent, 'Khuyến nghị tưới ẩm cho sầu riêng.');
  assert.equal(res.citations.length, 0);
});

record('U8', 'F1: parseGovernanceError maps 409 origin_changed before generic BE message while keeping stale_version & assignment_changed distinct', () => {
  const mk409 = (code) => ({
    isAxiosError: true,
    response: {
      status: 409,
      data: {
        error: 'conflict',
        code,
        message: 'Hồ sơ đã thay đổi.',
      },
    },
  });
  const originParsed = governanceApiMod.parseGovernanceError(mk409('origin_changed'));
  const staleParsed = governanceApiMod.parseGovernanceError(mk409('stale_version'));
  const assignParsed = governanceApiMod.parseGovernanceError(mk409('assignment_changed'));

  assert.notEqual(originParsed.message, 'Hồ sơ đã thay đổi.');
  assert.ok(originParsed.message.includes('xuất xứ') && originParsed.message.includes('hash'));
  assert.notEqual(originParsed.message, staleParsed.message);
  assert.notEqual(originParsed.message, assignParsed.message);
  assert.notEqual(staleParsed.message, assignParsed.message);
});

record('U9', 'F2: validateOriginApprovalBinding blocks null, empty, malformed hash and absent/incomplete origin; accepts valid 64-hex hash', () => {
  const validOrigin = {
    originClass: 'EXPERT_AUTHORED',
    authorState: 'NAMED',
    publicAuthorName: 'TS. An',
    declarationConfirmed: true,
    displayAuthorized: true,
    authorshipEvidence: 'HD-18',
    displayAuthorizationEvidence: 'CV-04',
    originalExpertUserId: 2001,
  };
  const validHash = '9f84a27b8e1042d3c90f55ba0000000000000000000000000000000000001111';

  assert.equal(originMod.validateOriginApprovalBinding(null, null, true).canApprove, false);
  assert.equal(originMod.validateOriginApprovalBinding(validOrigin, null, true).canApprove, false);
  assert.equal(originMod.validateOriginApprovalBinding(validOrigin, '', true).canApprove, false);
  assert.equal(originMod.validateOriginApprovalBinding(validOrigin, 'sha256:bad', true).canApprove, false);
  assert.equal(originMod.validateOriginApprovalBinding(validOrigin, validHash.slice(0, 63), true).canApprove, false);
  assert.equal(originMod.validateOriginApprovalBinding({ ...validOrigin, originClass: 'UNDETERMINED' }, validHash, true).canApprove, false);
  assert.equal(originMod.validateOriginApprovalBinding(validOrigin, validHash, false).canApprove, false);

  const ok = originMod.validateOriginApprovalBinding(validOrigin, validHash, true);
  assert.equal(ok.canApprove, true);
  assert.equal(ok.boundOriginHash, validHash);
});

// ---------------------------------------------------------------------------
// 2. Real-App Puppeteer End-to-End Verification against dist/
// ---------------------------------------------------------------------------
console.log('\n[2/2] Starting SPA server and launching Puppeteer browser...');
const server = await createSpaServer(PORT);
const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});

const LIVE_CLONE_SOURCE_ID = '23601fca-330f-4312-8d99-2f746e70e5ea';
const LIVE_CLONE_REV_ID = '8a22be80-946f-49ca-b99d-1d6cd7e1fdfc';

const baseChunks12 = Array.from({ length: 12 }, (_, idx) => ({
  chunkId: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
  position: idx,
  title: `Mảnh kỹ thuật #${idx + 1} — Quy trình chăm sóc sầu riêng CTU`,
  topic: idx % 2 === 0 ? 'IRRIGATION' : 'FERTILIZATION',
  stage: 'DAU_TRAI',
  content: `Nội dung chuẩn hóa kỹ thuật đoạn ${idx + 1}: kiểm tra độ ẩm tầng rễ 20–30 cm trước khi tưới.`,
  originalExcerpt: `Trích đoạn nguyên văn đoạn ${idx + 1} từ sổ tay canh tác.`,
  locator: `Trang ${idx + 2}`,
  applicabilityNotes: 'Vườn ĐBSCL',
  measurementNotes: 'cm / % độ ẩm',
}));

const VALID_ORIGIN_NAMED = {
  originClass: 'EXPERT_AUTHORED',
  authorState: 'NAMED',
  publicAuthorName: 'TS. Nguyễn Văn An (Đại học Cần Thơ)',
  declarationConfirmed: true,
  displayAuthorized: true,
  authorshipEvidence: 'PRIVATE-BIEN-BAN-BAN-GIAO-18-2024',
  displayAuthorizationEvidence: 'PRIVATE-THOA-THUAN-CONG-BO-04-2024',
  originalExpertUserId: 2001,
};

const VALID_ORIGIN_WITHHELD = {
  originClass: 'EXTERNAL_REFERENCE',
  authorState: 'WITHHELD',
  publicAuthorName: null,
  declarationConfirmed: true,
  displayAuthorized: false,
  authorshipEvidence: 'PRIVATE-HOP-DONG-BAO-MAT-99',
  displayAuthorizationEvidence: null,
  originalExpertUserId: null,
};

const ORIGIN_HASH_V1 = '9f84a27b8e1042d3c90f55ba0000000000000000000000000000000000001111';
const ORIGIN_HASH_V2 = 'aa11bb22cc33dd44ee55ff660000000000000000000000000000000000002222';

try {
  const state = {
    role: 'ADMIN',
    userId: 1,
    lang: 'vi',
    dark: false,
    sources: new Map(),
    revisions: new Map(),
    assignments: new Map(),
    lastCreatePayload: null,
    lastSavePayload: null,
    lastImportConfirmPayloads: [],
    importConflictOnce: true,
    reviewConflictOnce: true,
    lastDecisionPayloads: [],
  };

  // Seed LIVE_CLONE source/revision (DRAFT, 12 chunks, origin: null)
  const cloneRev = {
    id: LIVE_CLONE_REV_ID,
    sourceId: LIVE_CLONE_SOURCE_ID,
    revisionNumber: 1,
    status: 'DRAFT',
    title: 'Sổ tay kỹ thuật canh tác sầu riêng ĐBSCL (Clone kiểm thử)',
    version: 3,
    submittedAt: null,
    updatedAt: '2026-11-29T10:00:00Z',
    baseRevisionId: null,
    metadata: {
      title: 'Sổ tay kỹ thuật canh tác sầu riêng ĐBSCL (Clone kiểm thử)',
      authors: 'PGS.TS Trần Văn Hậu',
      publisher: 'NXB Nông Nghiệp Cần Thơ',
      sourceType: 'RESEARCH_INSTITUTE_GUIDE',
      year: 2024,
      edition: 'Lần 1',
      sourceUrl: 'https://ctu.edu.vn/durian-guide',
      evidenceReference: 'HD-18/2024/CTU',
      provenanceNotes: null,
      proposedTier: 'B',
      proposedTierRationale: 'Tài liệu viện nghiên cứu CTU',
    },
    chunks: baseChunks12,
    createdAt: '2026-11-29T09:00:00Z',
    closedAt: null,
    tierPolicyVersion: 'DURI-1B-v1',
    assessedTier: null,
    tierRationale: null,
    activeAssignment: null,
    decision: null,
    origin: null,
    originHash: null,
    originReviewStatus: 'DRAFT',
  };
  const cloneSource = {
    id: LIVE_CLONE_SOURCE_ID,
    ownerUserId: 1,
    ownerDisplayName: 'Quản trị viên CTU',
    createdAt: '2026-11-29T09:00:00Z',
    updatedAt: '2026-11-29T10:00:00Z',
    version: 1,
    latestRevision: {
      id: cloneRev.id,
      sourceId: cloneRev.sourceId,
      revisionNumber: 1,
      status: 'DRAFT',
      title: cloneRev.title,
      version: cloneRev.version,
      submittedAt: null,
      updatedAt: cloneRev.updatedAt,
    },
    latestRevisionId: cloneRev.id,
  };
  state.revisions.set(cloneRev.id, cloneRev);
  state.sources.set(cloneSource.id, cloneSource);

  // Seed APPROVED revision for Publish & Inherited Edit test
  const REV_APPROVED_NAMED = 'rev-approved-named-001';
  const SRC_APPROVED_NAMED = 'src-approved-named-001';
  const revApproved = {
    ...cloneRev,
    id: REV_APPROVED_NAMED,
    sourceId: SRC_APPROVED_NAMED,
    revisionNumber: 2,
    baseRevisionId: LIVE_CLONE_REV_ID,
    status: 'APPROVED',
    version: 5,
    assessedTier: 'A',
    tierRationale: 'Đã thẩm định đầy đủ chuẩn khoa học.',
    decision: {
      id: 'dec-001',
      assignmentId: 'assign-completed-001',
      revisionId: REV_APPROVED_NAMED,
      reviewerUserId: 2002,
      decidedAt: '2026-11-29T11:00:00Z',
      outcome: 'APPROVED',
      reason: 'Đạt chuẩn kỹ thuật và xuất xứ.',
      assessedTier: 'A',
      tierRationale: 'Tài liệu nghiên cứu chính thức ĐH Cần Thơ.',
      conflictOfInterestDeclared: true,
      checkedSource: true,
      checkedFaithfulness: true,
      checkedApplicability: true,
      chunkComments: [],
    },
    origin: VALID_ORIGIN_NAMED,
    originHash: ORIGIN_HASH_V1,
    originReviewStatus: 'REVIEWED',
  };
  state.revisions.set(REV_APPROVED_NAMED, revApproved);
  state.sources.set(SRC_APPROVED_NAMED, {
    ...cloneSource,
    id: SRC_APPROVED_NAMED,
    latestRevision: { ...revApproved, latestRevision: undefined },
    latestRevisionId: REV_APPROVED_NAMED,
  });

  // Seed INHERITED DRAFT Rev 2 (declarationConfirmed = false)
  const REV_INHERITED = 'rev-inherited-draft-002';
  state.revisions.set(REV_INHERITED, {
    ...cloneRev,
    id: REV_INHERITED,
    sourceId: LIVE_CLONE_SOURCE_ID,
    revisionNumber: 2,
    baseRevisionId: LIVE_CLONE_REV_ID,
    status: 'DRAFT',
    version: 2,
    origin: { ...VALID_ORIGIN_NAMED, declarationConfirmed: false },
    originHash: ORIGIN_HASH_V1,
    originReviewStatus: 'DRAFT',
  });

  // Seed SUBMITTED revision for Admin Assign COI check (originalExpertUserId: 2001)
  const REV_SUBMITTED = 'rev-submitted-coi-001';
  const SRC_SUBMITTED = 'src-submitted-coi-001';
  const revSubmitted = {
    ...cloneRev,
    id: REV_SUBMITTED,
    sourceId: SRC_SUBMITTED,
    status: 'SUBMITTED',
    version: 4,
    origin: VALID_ORIGIN_NAMED,
    originHash: ORIGIN_HASH_V1,
    originReviewStatus: 'DRAFT',
  };
  state.revisions.set(REV_SUBMITTED, revSubmitted);
  state.sources.set(SRC_SUBMITTED, {
    ...cloneSource,
    id: SRC_SUBMITTED,
    latestRevision: {
      id: REV_SUBMITTED,
      sourceId: SRC_SUBMITTED,
      revisionNumber: 1,
      status: 'SUBMITTED',
      title: revSubmitted.title,
      version: 4,
      submittedAt: '2026-11-29T10:30:00Z',
      updatedAt: '2026-11-29T10:30:00Z',
    },
    latestRevisionId: REV_SUBMITTED,
  });

  // Seed IN_REVIEW assignment for Expert Review workspace (reviewerUserId: 2002)
  const ASSIGN_ID = 'assign-review-001';
  const REV_REVIEW = 'rev-in-review-001';
  const revReview = {
    ...cloneRev,
    id: REV_REVIEW,
    sourceId: SRC_SUBMITTED,
    status: 'IN_REVIEW',
    version: 6,
    origin: VALID_ORIGIN_NAMED,
    originHash: ORIGIN_HASH_V1,
    originReviewStatus: 'DRAFT',
  };
  state.revisions.set(REV_REVIEW, revReview);
  state.assignments.set(ASSIGN_ID, {
    id: ASSIGN_ID,
    revisionId: REV_REVIEW,
    reviewerUserId: 2002,
    reviewerDisplayName: 'PGS.TS Lê Quốc Bình',
    assignedBy: 1,
    assignedAt: '2026-11-29T11:00:00Z',
    assignmentReason: 'Chuyên gia cây ăn quả độc lập',
    status: 'ACTIVE',
    version: 2,
    closedAt: null,
    closureReason: null,
    replacesAssignmentId: null,
    closedBy: null,
    revision: revReview,
    decision: null,
  });

  // Seed legacy null-origin assignment and malformed-hash assignment for F2 verification
  const ASSIGN_LEGACY_NULL_HASH = 'assign-legacy-null-hash';
  state.assignments.set(ASSIGN_LEGACY_NULL_HASH, {
    id: ASSIGN_LEGACY_NULL_HASH,
    revisionId: 'rev-legacy-null-001',
    reviewerUserId: 2002,
    reviewerDisplayName: 'PGS.TS Lê Quốc Bình',
    assignedBy: 1,
    assignedAt: '2026-11-29T11:00:00Z',
    assignmentReason: 'Hồ sơ kế thừa thiếu origin',
    status: 'ACTIVE',
    version: 1,
    closedAt: null,
    closureReason: null,
    replacesAssignmentId: null,
    closedBy: null,
    revision: {
      ...cloneRev,
      id: 'rev-legacy-null-001',
      status: 'IN_REVIEW',
      origin: null,
      originHash: null,
      originReviewStatus: 'LEGACY',
    },
    decision: null,
  });

  const ASSIGN_MALFORMED_HASH = 'assign-malformed-hash';
  state.assignments.set(ASSIGN_MALFORMED_HASH, {
    id: ASSIGN_MALFORMED_HASH,
    revisionId: 'rev-malformed-hash-001',
    reviewerUserId: 2002,
    reviewerDisplayName: 'PGS.TS Lê Quốc Bình',
    assignedBy: 1,
    assignedAt: '2026-11-29T11:00:00Z',
    assignmentReason: 'Hồ sơ có originHash sai định dạng',
    status: 'ACTIVE',
    version: 1,
    closedAt: null,
    closureReason: null,
    replacesAssignmentId: null,
    closedBy: null,
    revision: {
      ...cloneRev,
      id: 'rev-malformed-hash-001',
      status: 'IN_REVIEW',
      origin: VALID_ORIGIN_NAMED,
      originHash: 'malformed-hash-not-64hex',
      originReviewStatus: 'DRAFT',
    },
    decision: null,
  });

  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('dialog', dialog => dialog.accept().catch(() => {}));

  const CORS = {
    'Access-Control-Allow-Origin': BASE_URL,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-XSRF-TOKEN',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  };
  const reply = (req, status, body) =>
    req.respond({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });

  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = req.url();
    const method = req.method();
    if (method === 'OPTIONS') return req.respond({ status: 204, headers: CORS });

    // Only intercept browser XHR/Fetch API calls; let SPA document/script/css assets load from localhost SPA server
    if (!['xhr', 'fetch'].includes(req.resourceType())) {
      return req.continue();
    }

    if (url.includes('/auth/csrf')) return reply(req, 200, { token: 'mock-csrf' });
    if (url.includes('/auth/refresh')) {
      return reply(req, 200, {
        accessToken: 'mock-jwt',
        user: {
          id: state.userId,
          email: state.role === 'EXPERT' ? 'expert2002@ctu.edu.vn' : 'admin@ctu.edu.vn',
          role: state.role,
          farmId: null,
        },
      });
    }
    if (url.includes('/auth/me')) {
      return reply(req, 200, {
        id: state.userId,
        email: state.role === 'EXPERT' ? 'expert2002@ctu.edu.vn' : 'admin@ctu.edu.vn',
        role: state.role,
        farmId: null,
      });
    }
    if (url.includes('/expert/profile')) {
      return reply(req, 200, state.role === 'EXPERT'
        ? { userId: 2002, fullName: 'PGS.TS Lê Quốc Bình', verificationStatus: 'VERIFIED' }
        : null);
    }

    // Governance sources create/get/history/revisions
    if (url.match(/\/knowledge\/sources$/) && method === 'POST') {
      const payload = JSON.parse(req.postData() || '{}');
      state.lastCreatePayload = payload;
      const newSrcId = 'src-created-001';
      const newRevId = 'rev-created-001';
      const createdRev = {
        ...cloneRev,
        id: newRevId,
        sourceId: newSrcId,
        metadata: payload.metadata,
        chunks: (payload.chunks || []).map((c, i) => ({ ...c, chunkId: `chk-new-${i}`, position: i })),
        origin: payload.origin ?? null,
        originHash: payload.origin ? ORIGIN_HASH_V1 : null,
        originReviewStatus: 'DRAFT',
      };
      const createdSrc = {
        ...cloneSource,
        id: newSrcId,
        latestRevision: createdRev,
        latestRevisionId: newRevId,
      };
      state.revisions.set(newRevId, createdRev);
      state.sources.set(newSrcId, createdSrc);
      return reply(req, 201, { source: createdSrc, revision: createdRev });
    }

    const srcRevMatch = url.match(/\/knowledge\/sources\/([^/]+)\/revisions/);
    if (srcRevMatch && method === 'GET') {
      const sid = srcRevMatch[1];
      const list = Array.from(state.revisions.values()).filter(r => r.sourceId === sid);
      return reply(req, 200, { content: list, page: 0, size: 20, totalElements: list.length, totalPages: 1 });
    }

    const srcHistoryMatch = url.match(/\/knowledge\/sources\/([^/]+)\/history/);
    if (srcHistoryMatch && method === 'GET') {
      return reply(req, 200, { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    }

    // Publications head/list
    const pubHeadMatch = url.match(/\/knowledge\/sources\/([^/]+)\/publication$/);
    if (pubHeadMatch && method === 'GET') {
      return reply(req, 200, {
        sourceId: pubHeadMatch[1],
        version: 1,
        generation: 1,
        activePublicationId: null,
        pendingPublicationId: null,
        updatedAt: null,
      });
    }
    if (url.includes('/publications')) {
      return reply(req, 200, { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    }

    const srcMatch = url.match(/\/knowledge\/sources\/([^/?]+)$/);
    if (srcMatch && method === 'GET') {
      const s = state.sources.get(srcMatch[1]);
      return s ? reply(req, 200, s) : reply(req, 404, { error: 'not_found', message: 'Not found' });
    }

    const revMatch = url.match(/\/knowledge\/revisions\/([^/?]+)$/);
    if (revMatch) {
      const rid = revMatch[1];
      const rev = state.revisions.get(rid);
      if (!rev) return reply(req, 404, { error: 'not_found', message: 'Revision not found' });
      if (method === 'GET') return reply(req, 200, rev);
      if (method === 'PUT') {
        const body = JSON.parse(req.postData() || '{}');
        state.lastSavePayload = body;
        const updated = {
          ...rev,
          version: rev.version + 1,
          metadata: body.metadata,
          chunks: body.chunks.map((c, i) => ({ ...c, chunkId: c.chunkId || `chk-${i}`, position: i })),
          origin: 'origin' in body ? body.origin : rev.origin,
          originHash: ('origin' in body ? body.origin : rev.origin) ? ORIGIN_HASH_V1 : null,
        };
        state.revisions.set(rid, updated);
        return reply(req, 200, updated);
      }
    }

    // Document Import
    if (url.includes('/knowledge/imports/capabilities')) {
      return reply(req, 200, {
        enabled: true,
        formats: ['.txt', '.md', '.pdf', '.docx'],
        ocr: false,
        maxFiles: 1,
        limits: {
          fileBytes: 5242880,
          requestBytes: 1048576,
          confirmBytes: 2097152,
          extractedUtf16Units: 120000,
          pages: 100,
          chunks: 20,
          chunkUtf16Units: 8000,
          previewTtlSeconds: 1800,
        },
      });
    }
    if (url.match(/\/knowledge\/imports$/) && method === 'POST') {
      return reply(req, 201, {
        id: 'imp-001',
        version: 1,
        state: 'READY',
        createdAt: '2026-11-29T10:00:00Z',
        expiresAt: new Date(Date.now() + 1800000).toISOString(),
        purgeAfter: new Date(Date.now() + 3600000).toISOString(),
        file: { displayName: 'so-tay-ctu.txt', mediaType: 'text/plain', bytes: 256, sha256: 'abc' },
        extraction: {
          parser: 'JDK-UTF8',
          parserVersion: '21',
          normalization: 'DURI-IMPORT-TEXT-1',
          text: 'Quy trình tưới sầu riêng ĐBSCL mùa khô: giữ ẩm độ 70%.',
          textSha256: 'def',
          segments: [{ id: 1, start: 0, end: 56, locator: { kind: 'LINES', display: 'Dòng 1', lineStart: 1, lineEnd: 1, pageStart: null, pageEnd: null, paragraph: null, table: null, row: null, cell: null, heading: null } }],
          warnings: [],
          counters: { utf16Units: 56, utf8Bytes: 72, segments: 1, pages: null, paragraphs: 1, tables: 0, cells: 0, zipEntries: 0, inflatedBytes: 0 },
          truncated: false,
        },
        metadataSuggestion: { title: 'Quy trình tưới sầu riêng CTU', sourceType: null, proposedTier: 'UNKNOWN' },
        proposals: [{ proposalId: 1, title: 'Tưới nước mùa khô', topic: null, stage: null, content: 'Giữ ẩm độ 70%.', originalExcerpt: 'Quy trình tưới sầu riêng ĐBSCL mùa khô: giữ ẩm độ 70%.', locator: 'Dòng 1', selectedSpans: [{ segmentId: 1, start: 0, end: 56 }] }],
        chunkingStatus: 'PROPOSED',
        receipt: null,
      });
    }
    if (url.match(/\/knowledge\/imports\/[^/]+\/confirm$/) && method === 'POST') {
      const payload = JSON.parse(req.postData() || '{}');
      state.lastImportConfirmPayloads.push(payload);
      if (state.importConflictOnce) {
        state.importConflictOnce = false;
        return reply(req, 409, {
          error: 'conflict',
          code: 'idempotency_conflict',
          message: 'Khai báo xuất xứ đã thay đổi so với yêu cầu trước cùng requestId.',
          fieldErrors: [],
        });
      }
      return reply(req, 200, {
        importId: 'imp-001',
        documentId: 'doc-001',
        snapshotId: 'snap-001',
        confirmedAt: '2026-11-29T10:15:00Z',
        requestId: payload.requestId,
        replayed: false,
        created: { source: cloneSource, revision: cloneRev },
        chunkMappings: [],
      });
    }

    // Admin submissions & reviewer candidates
    if (url.includes('/admin/knowledge/submissions')) {
      return reply(req, 200, {
        content: [
          {
            id: REV_SUBMITTED,
            sourceId: SRC_SUBMITTED,
            revisionNumber: 1,
            status: 'SUBMITTED',
            title: revSubmitted.title,
            version: 4,
            submittedAt: '2026-11-29T10:30:00Z',
            updatedAt: '2026-11-29T10:30:00Z',
          },
        ],
        page: 0,
        size: 15,
        totalElements: 1,
        totalPages: 1,
      });
    }
    if (url.includes('/reviewer-candidates')) {
      return reply(req, 200, {
        content: [
          { userId: 2001, fullName: 'TS. Nguyễn Văn An', affiliation: 'ĐH Cần Thơ', specialties: 'Sầu riêng' },
          { userId: 2002, fullName: 'PGS.TS Lê Quốc Bình', affiliation: 'Viện Lúa ĐBSCL', specialties: 'Thổ nhưỡng' },
        ],
        page: 0,
        size: 50,
        totalElements: 2,
        totalPages: 1,
      });
    }

    // Expert review get & decision
    const reviewDecisionMatch = url.match(/\/knowledge\/reviews\/([^/]+)\/decision$/);
    if (reviewDecisionMatch && method === 'POST') {
      const payload = JSON.parse(req.postData() || '{}');
      state.lastDecisionPayloads.push(payload);
      if (state.reviewConflictOnce) {
        state.reviewConflictOnce = false;
        const assign = state.assignments.get(reviewDecisionMatch[1]);
        assign.revision = {
          ...assign.revision,
          version: assign.revision.version + 1,
          originHash: ORIGIN_HASH_V2,
          origin: {
            ...assign.revision.origin,
            authorshipEvidence: 'UPDATED-BIEN-BAN-V2',
          },
        };
        return reply(req, 409, {
          error: 'conflict',
          code: 'origin_changed',
          message: 'Hồ sơ đã thay đổi.',
          fieldErrors: [],
        });
      }
      const assign = state.assignments.get(reviewDecisionMatch[1]);
      assign.status = 'COMPLETED';
      assign.decision = {
        id: 'dec-new',
        assignmentId: assign.id,
        revisionId: assign.revision.id,
        reviewerUserId: 2002,
        decidedAt: '2026-11-29T12:00:00Z',
        outcome: payload.outcome,
        reason: payload.reason,
        assessedTier: payload.assessedTier,
        tierRationale: payload.tierRationale,
        conflictOfInterestDeclared: false,
        checkedSource: payload.checkedSource,
        checkedFaithfulness: payload.checkedFaithfulness,
        checkedApplicability: payload.checkedApplicability,
        chunkComments: payload.chunkComments,
      };
      return reply(req, 200, { decision: assign.decision, revision: assign.revision, assignment: assign });
    }
    const reviewGetMatch = url.match(/\/knowledge\/reviews\/([^/?]+)$/);
    if (reviewGetMatch && method === 'GET') {
      const a = state.assignments.get(reviewGetMatch[1]);
      return a ? reply(req, 200, a) : reply(req, 404, { error: 'not_found', message: 'Not found' });
    }

    // Chat regression endpoints
    if (url.includes('/agent/conversations') && url.endsWith('/messages')) {
      return reply(req, 200, [
        {
          id: 1,
          role: 'ASSISTANT',
          content: 'Khuyến nghị chăm sóc sầu riêng giai đoạn đậu trái.',
          createdAt: '2026-11-29T10:00:00Z',
          citations: {
            schemaVersion: 1,
            status: 'VERIFIED_CONTEXT',
            supportLevel: 'RETRIEVED_CONTEXT',
            groups: [
              {
                citationId: 'cit-named',
                sourceId: SRC_APPROVED_NAMED,
                revisionId: REV_APPROVED_NAMED,
                publicationId: 'pub-01',
                sourceTitle: 'Sổ tay kỹ thuật canh tác sầu riêng ĐBSCL',
                revisionNumber: 2,
                tier: 'A',
                year: 2024,
                originClass: 'EXPERT_AUTHORED',
                authorState: 'NAMED',
                publicAuthorName: 'TS. Nguyễn Văn An (Đại học Cần Thơ)',
                originStatus: 'REVIEWED',
                chunks: [{ chunkId: '00000000-0000-4000-8000-000000000001', locator: 'Trang 2', content: 'Giữ ẩm 70%.' }],
              },
              {
                citationId: 'cit-withheld',
                sourceId: 'src-wth',
                revisionId: 'rev-wth',
                publicationId: 'pub-02',
                sourceTitle: 'Tài liệu nghiên cứu nội bộ ẩn tên',
                revisionNumber: 1,
                tier: 'B',
                originClass: 'EXTERNAL_REFERENCE',
                authorState: 'WITHHELD',
                publicAuthorName: null,
                originStatus: 'REVIEWED',
                chunks: [{ chunkId: '00000000-0000-4000-8000-000000000002', locator: 'Mục 1', content: 'Theo dõi sâu đục thân.' }],
              },
            ],
          },
        },
      ]);
    }
    if (url.includes('/agent/conversations')) {
      return reply(req, 200, [{ id: 'conv-1', title: 'Test origin citation', zoneCode: 'Z1', updatedAt: '2026-11-29T10:00:00Z' }]);
    }
    if (url.includes('/farms')) return reply(req, 200, [{ id: 1, name: 'Vườn Test' }]);
    if (url.includes('/alerts')) return reply(req, 200, []);

    return reply(req, 200, {});
  });

  await page.setViewport({ width: 1440, height: 900 });

  const gotoRoute = async route => {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 350));
  };

  const clearAndType = async (selector, text) => {
    await page.focus(selector);
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.type(selector, text);
  };

  // --- E1: Surface B Create + Origin Validation + Submission ---
  await recordAsync('E1', 'Surface B Create: validates invalid origin & includes 8-key origin payload on valid submit', async () => {
    await gotoRoute('/knowledge/sources/new');
    await page.waitForSelector('#origin-section-root');

    await page.type('#meta-title', 'Tài liệu kiểm thử xuất xứ E1');
    // Activate origin & test invalid control char
    const buttons = await page.$$('button');
    for (const btn of buttons) {
      const txt = await page.evaluate(el => el.textContent || '', btn);
      if (txt.includes('Khai báo xuất xứ ngay')) {
        await btn.click();
        break;
      }
    }
    const radios = await page.$$('button[role="radio"]');
    for (const r of radios) {
      const txt = await page.evaluate(el => el.textContent || '', r);
      if (txt.includes('Chuyên gia cung cấp') || txt.includes('Công bố tên tác giả')) {
        await r.click();
      }
    }
    await page.waitForSelector('#origin-public-author-name');
    await page.type('#origin-public-author-name', 'TS. An\x07Test');

    const submitBtns = await page.$$('button[type="submit"]');
    await submitBtns[0].click();
    await new Promise(r => setTimeout(r, 150));
    const ctrlErr = await page.$eval('#origin-field-publicAuthorName', el => el.textContent || '');
    assert.ok(ctrlErr.includes('điều khiển'), 'Expected ISO control char error');
    assert.equal(state.lastCreatePayload, null);

    // Fix valid input and submit
    await clearAndType('#origin-public-author-name', 'TS. Nguyễn Văn An');
    await page.click('#origin-display-authorized');
    await page.type('#origin-display-auth-evidence', 'CV-04-CTU');
    await page.type('#origin-authorship-evidence', 'HD-18-CTU');
    await page.type('#origin-expert-user-id', '2001');
    await page.click('#origin-declaration-confirmed');

    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01_create_origin_desktop_light.png'), fullPage: true });
    const submitBtns2 = await page.$$('button[type="submit"]');
    await submitBtns2[0].click();
    await new Promise(r => setTimeout(r, 300));

    assert.ok(state.lastCreatePayload?.origin, 'Expected origin object in CreateSourceRequest');
    assert.equal(state.lastCreatePayload.origin.originClass, 'EXPERT_AUTHORED');
    assert.equal(state.lastCreatePayload.origin.authorState, 'NAMED');
    assert.equal(state.lastCreatePayload.origin.originalExpertUserId, 2001);
  });

  // --- E2: Surface B Edit Clone of 23601fca (no origin -> no null deletion; explicit copy + WITHHELD warn) ---
  await recordAsync('E2', 'Surface B Edit (clone 23601fca rev 8a22be80): preserves omitted origin without null & confirms NAMED->WITHHELD', async () => {
    await gotoRoute(`/knowledge/sources/${LIVE_CLONE_SOURCE_ID}/revisions/${LIVE_CLONE_REV_ID}/edit`);
    await page.waitForSelector('#origin-section-root');

    // Save first without touching origin -> PUT MUST NOT send origin: null
    state.lastSavePayload = null;
    const submitBtns = await page.$$('button[type="submit"]');
    await submitBtns[0].click();
    await new Promise(r => setTimeout(r, 300));
    assert.ok(state.lastSavePayload, 'Expected save payload');
    assert.equal('origin' in state.lastSavePayload, false, 'Must not send origin: null unintentionally');

    // Return to edit page & test Reuse button + NAMED -> WITHHELD confirmation dialog
    await gotoRoute(`/knowledge/sources/${LIVE_CLONE_SOURCE_ID}/revisions/${LIVE_CLONE_REV_ID}/edit`);
    await page.waitForSelector('#origin-section-root');
    const allBtns = await page.$$('button');
    for (const btn of allBtns) {
      const txt = await page.evaluate(el => el.textContent || '', btn);
      if (txt.includes('Khai báo xuất xứ ngay')) {
        await btn.click();
        break;
      }
    }
    const namedRadios = await page.$$('button[role="radio"]');
    for (const r of namedRadios) {
      const txt = await page.evaluate(el => el.textContent || '', r);
      if (txt.includes('Công bố tên tác giả')) {
        await r.click();
        break;
      }
    }
    const btns2 = await page.$$('button');
    for (const btn of btns2) {
      const txt = await page.evaluate(el => el.textContent || '', btn);
      if (txt.includes('Dùng lại từ Tác giả tài liệu')) {
        await btn.click();
        break;
      }
    }
    await page.waitForSelector('#origin-public-author-name');
    const copiedVal = await page.$eval('#origin-public-author-name', el => el.value);
    const displayChecked = await page.$eval('#origin-display-authorized', el => el.checked);
    assert.equal(copiedVal, 'PGS.TS Trần Văn Hậu');
    assert.equal(displayChecked, false, 'Reuse button must NOT auto-enable displayAuthorized');

    // Click WITHHELD radio -> must trigger alertdialog before wiping publicAuthorName
    const radios = await page.$$('button[role="radio"]');
    for (const r of radios) {
      const txt = await page.evaluate(el => el.textContent || '', r);
      if (txt.includes('Ẩn tên công khai')) {
        await r.click();
        break;
      }
    }
    await page.waitForSelector('[role="alertdialog"]');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02_edit_clone_withheld_confirm_desktop.png'), fullPage: false });
  });

  // --- E2b: Inherited Revision banner ---
  await recordAsync('E2b', 'Surface B Edit Inherited Rev 2: shows re-confirmation warning & declarationConfirmed=false', async () => {
    await gotoRoute(`/knowledge/sources/${LIVE_CLONE_SOURCE_ID}/revisions/${REV_INHERITED}/edit`);
    await page.waitForSelector('#origin-declaration-confirmed');
    const bodyText = await page.evaluate(() => document.body.innerText);
    const checked = await page.$eval('#origin-declaration-confirmed', el => el.checked);
    assert.ok(bodyText.includes('Phiên bản kế thừa yêu cầu rà soát'));
    assert.equal(checked, false);
  });

  // --- E3: Surface C Import + Origin + 409 idempotency_conflict ---
  await recordAsync('E3', 'Surface C Import: sends origin & recovers cleanly from 409 idempotency_conflict', async () => {
    await gotoRoute('/knowledge/import');
    await page.waitForSelector('input[type="file"]');
    const tmpFile = path.join(TMP_DIR, 'sample-durian.txt');
    fs.writeFileSync(tmpFile, 'Quy trình tưới sầu riêng ĐBSCL mùa khô: giữ ẩm độ 70%.', 'utf8');
    const fileInput = await page.$('input[type="file"]');
    await fileInput.uploadFile(tmpFile);
    await new Promise(r => setTimeout(r, 200));

    // Trigger upload button
    const uploadBtns = await page.$$('button');
    for (const b of uploadBtns) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Bắt đầu trích xuất')) {
        await b.click();
        break;
      }
    }
    await page.waitForSelector('#origin-section-root');

    // Fill required metadata & chunk fields by matching exact option values (avoids topbar language <select>)
    const selects = await page.$$('select');
    for (const sel of selects) {
      const opts = await page.evaluate(el => Array.from(el.options).map(o => o.value), sel);
      if (opts.includes('OFFICIAL_DOCUMENT')) await sel.select('OFFICIAL_DOCUMENT');
      if (opts.includes('IRRIGATION')) await sel.select('IRRIGATION');
    }

    // Declare origin in Import
    const btns = await page.$$('button');
    for (const b of btns) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Khai báo xuất xứ ngay')) {
        await b.click();
        break;
      }
    }
    const radios = await page.$$('button[role="radio"]');
    for (const r of radios) {
      const txt = await page.evaluate(el => el.textContent || '', r);
      if (txt.includes('Tài liệu tham khảo') || txt.includes('Ẩn tên công khai')) {
        await r.click();
      }
    }
    await page.type('#origin-authorship-evidence', 'Hop dong #18/2024');
    await page.click('#origin-declaration-confirmed');

    // Tick reviewConfirmed checkbox
    const checkboxes = await page.$$('input[type="checkbox"]');
    for (const cb of checkboxes) {
      const id = await page.evaluate(el => el.id || '', cb);
      if (!id.startsWith('origin-')) {
        const isChecked = await page.evaluate(el => el.checked, cb);
        if (!isChecked) await cb.click();
      }
    }

    const proceedBtns = await page.$$('button');
    let clickedProceed = false;
    for (const b of proceedBtns) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Xác nhận tạo bản nháp tri thức')) {
        const disabled = await page.evaluate(el => el.disabled, b);
        if (disabled) {
          const bodySnippet = await page.evaluate(() => document.body.innerText.slice(0, 1500));
          throw new Error('Proceed button disabled: ' + bodySnippet);
        }
        await b.click();
        clickedProceed = true;
        break;
      }
    }
    assert.ok(clickedProceed, 'Expected proceed confirm button');
    await page.waitForFunction(
      () => Array.from(document.querySelectorAll('button')).some(b => (b.textContent || '').includes('Đồng ý và Tạo DRAFT')),
      { timeout: 5000 }
    );

    // Confirm once -> hits 409 idempotency_conflict
    const modalBtns1 = await page.$$('button');
    for (const b of modalBtns1) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Đồng ý và Tạo DRAFT')) {
        await b.click();
        break;
      }
    }
    await page.waitForFunction(
      () => (document.body.innerText || '').includes('idempotency_conflict'),
      { timeout: 5000 }
    );
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03_import_origin_409_conflict.png'), fullPage: false });

    // Click regenerate requestId button -> then Confirm succeeds
    const btnsAfter409 = await page.$$('button');
    for (const b of btnsAfter409) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Tạo requestId mới')) {
        await b.click();
        break;
      }
    }
    await new Promise(r => setTimeout(r, 150));
    const btnsRetry = await page.$$('button');
    for (const b of btnsRetry) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Đồng ý và Tạo DRAFT')) {
        await b.click();
        break;
      }
    }
    await new Promise(r => setTimeout(r, 250));
    assert.equal(state.lastImportConfirmPayloads.length, 2);
    assert.notEqual(state.lastImportConfirmPayloads[0].requestId, state.lastImportConfirmPayloads[1].requestId);
    assert.equal(state.lastImportConfirmPayloads[1].origin.authorState, 'WITHHELD');
  });

  // --- E4: Surface D Submit Preflight + Surface F Publish Preview ---
  await recordAsync('E4', 'Surface D Detail/Submit + Surface F Publish Modal: blocks un-origined DRAFT & hides private evidence in public preview', async () => {
    await gotoRoute(`/knowledge/sources/${LIVE_CLONE_SOURCE_ID}`);
    await page.waitForSelector('[data-testid="submit-revision-button"], button');
    // Open Submit Modal on DRAFT without origin
    const detailBtns = await page.$$('button');
    for (const b of detailBtns) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Gửi thẩm định')) {
        await b.click();
        break;
      }
    }
    await page.waitForSelector('[data-testid="preflight-error-banner"]');
    const preflightTxt = await page.$eval('[data-testid="preflight-error-banner"]', el => el.textContent || '');
    assert.ok(preflightTxt.includes('xuất xứ') || preflightTxt.includes('origin'));

    // Open APPROVED NAMED source Detail -> Publish modal -> verify public preview isolation
    await gotoRoute(`/knowledge/sources/${SRC_APPROVED_NAMED}`);
    await page.waitForSelector('[data-testid="open-publish-modal-button"]');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '04_detail_origin_card_desktop.png'), fullPage: false });
    await page.click('[data-testid="open-publish-modal-button"]');
    await page.waitForSelector('[data-testid="origin-public-preview-card"]');
    const previewHtml = await page.$eval('[data-testid="origin-public-preview-card"]', el => el.textContent || '');
    assert.ok(previewHtml.includes('TS. Nguyễn Văn An (Đại học Cần Thơ)'));
    assert.equal(previewHtml.includes('PRIVATE-BIEN-BAN'), false, 'Must NEVER leak private authorshipEvidence');
    assert.equal(previewHtml.includes('PRIVATE-THOA-THUAN'), false, 'Must NEVER leak private displayAuthorizationEvidence');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '05_publish_origin_preview_modal.png'), fullPage: false });

    // Switch APPROVED source to WITHHELD and verify exact C0 hidden wording
    state.revisions.get(REV_APPROVED_NAMED).origin = VALID_ORIGIN_WITHHELD;
    await gotoRoute(`/knowledge/sources/${SRC_APPROVED_NAMED}`);
    await page.waitForSelector('[data-testid="open-publish-modal-button"]');
    await page.click('[data-testid="open-publish-modal-button"]');
    await page.waitForSelector('[data-testid="origin-public-preview-card"]');
    const withheldPreview = await page.$eval('[data-testid="origin-public-preview-card"]', el => el.textContent || '');
    assert.ok(withheldPreview.includes('Không hiển thị tên tác giả công khai'));
    assert.equal(withheldPreview.includes('PRIVATE-HOP-DONG'), false);
  });

  // --- E5: Surface E Admin Assign COI + Expert Review checkedOrigin & 409 origin_changed ---
  await recordAsync('E5', 'Surface E Admin Assign COI + Expert Review: enforces checkedOrigin & recovers from 409 origin_changed preserving notes', async () => {
    await gotoRoute('/settings/knowledge');
    await page.waitForSelector('button');
    const adminBtns = await page.$$('button');
    for (const b of adminBtns) {
      const txt = await page.evaluate(el => el.textContent || '', b);
      if (txt.includes('Phân công')) {
        await b.click();
        break;
      }
    }
    await page.waitForSelector('[data-testid="candidate-option-2001"]');
    const coiText = await page.$eval('[data-testid="candidate-option-2001"]', el => el.textContent || '');
    assert.ok(coiText.includes('Xung đột lợi ích') || coiText.includes('Trùng tác giả gốc'));

    // Switch role to EXPERT #2002
    state.role = 'EXPERT';
    state.userId = 2002;
    await gotoRoute(`/knowledge/reviews/${ASSIGN_ID}`);
    await page.waitForSelector('[data-testid="checklist-origin"]');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '06_expert_review_origin_desktop.png'), fullPage: false });

    // Check required fields EXCEPT checkedOrigin -> button stays disabled
    await page.click('[data-testid="conflict-of-interest-checkbox"]');
    await page.click('[data-testid="checklist-source"]');
    await page.click('[data-testid="checklist-faithfulness"]');
    await page.click('[data-testid="checklist-applicability"]');
    await page.type('[data-testid="tier-rationale-input"]', 'Nguồn đạt chuẩn Tầng A ĐH Cần Thơ.');
    await page.type('[data-testid="decision-reason-input"]', 'Đồng ý phê duyệt, giữ nguyên ghi chú.');

    const disabledWithoutOrigin = await page.$eval('[data-testid="open-decision-confirm-button"]', el => el.disabled);
    assert.equal(disabledWithoutOrigin, true, 'Approval must stay disabled without checkedOrigin');

    // Check checklist-origin -> submit -> hits 409 origin_changed
    await page.click('[data-testid="checklist-origin"]');
    await page.click('[data-testid="open-decision-confirm-button"]');
    await page.waitForSelector('[data-testid="confirm-decision-submit-button"]');
    await page.click('[data-testid="confirm-decision-submit-button"]');
    await page.waitForSelector('[data-testid="decision-error-banner"]');
    const conflictTxt = await page.$eval('[data-testid="decision-error-banner"]', el => el.textContent || '');
    assert.ok(conflictTxt.includes('Khai báo xuất xứ') && conflictTxt.includes('hash'));
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '07_expert_review_409_origin_changed.png'), fullPage: false });

    // Reload -> modal closes cleanly on hash change, checkedOrigin resets to false, notes preserved
    await page.click('[data-testid="reload-and-verify-button"]');
    await new Promise(r => setTimeout(r, 300));
    const rechecked = await page.$eval('[data-testid="checklist-origin"]', el => el.checked);
    const preservedReason = await page.$eval('[data-testid="decision-reason-input"]', el => el.value);
    assert.equal(rechecked, false, 'checkedOrigin must reset when originHash changes');
    assert.equal(preservedReason, 'Đồng ý phê duyệt, giữ nguyên ghi chú.');

    // Re-tick & approve with updated originHash
    await page.click('[data-testid="checklist-origin"]');
    await page.click('[data-testid="open-decision-confirm-button"]');
    await page.waitForSelector('[data-testid="confirm-decision-submit-button"]');
    await page.click('[data-testid="confirm-decision-submit-button"]');
    await new Promise(r => setTimeout(r, 300));

    assert.equal(state.lastDecisionPayloads.length, 2);
    assert.equal(state.lastDecisionPayloads[0].originHash, ORIGIN_HASH_V1);
    assert.equal(state.lastDecisionPayloads[1].originHash, ORIGIN_HASH_V2);
    assert.equal(state.lastDecisionPayloads[1].checkedOrigin, true);
  });

  // --- E5b: F2 Legacy/Missing/Malformed hash blocks APPROVED while allowing CHANGES_REQUESTED ---
  await recordAsync('E5b', 'Surface E F2: blocks APPROVED on legacy/null/malformed originHash without POST, while allowing CHANGES_REQUESTED', async () => {
    state.role = 'EXPERT';
    state.userId = 2002;
    const countBefore = state.lastDecisionPayloads.length;

    // 1. Legacy absent origin + null hash
    await gotoRoute(`/knowledge/reviews/${ASSIGN_LEGACY_NULL_HASH}`);
    await page.waitForSelector('[data-testid="origin-legacy-approval-block-notice"]');
    await page.click('[data-testid="conflict-of-interest-checkbox"]');
    await page.click('[data-testid="checklist-source"]');
    await page.click('[data-testid="checklist-faithfulness"]');
    await page.click('[data-testid="checklist-applicability"]');
    await page.click('[data-testid="checklist-origin"]');
    await page.type('[data-testid="tier-rationale-input"]', 'Nguồn cần bổ sung xuất xứ trước khi duyệt.');
    await page.type('[data-testid="decision-reason-input"]', 'Đề nghị tác giả bổ sung origin ở bản nháp.');

    const blockedOnNull = await page.$eval('[data-testid="open-decision-confirm-button"]', el => el.disabled);
    assert.equal(blockedOnNull, true, 'APPROVED must stay disabled locally when origin/originHash missing');
    assert.equal(state.lastDecisionPayloads.length, countBefore, 'Must NOT dispatch decision POST');

    // Switch to CHANGES_REQUESTED -> allowed cleanly
    await page.click('[data-testid="outcome-radio-CHANGES_REQUESTED"]');
    const enabledOnChangesRequested = await page.$eval('[data-testid="open-decision-confirm-button"]', el => !el.disabled);
    assert.equal(enabledOnChangesRequested, true, 'CHANGES_REQUESTED must remain usable for missing origin');
    await page.click('[data-testid="open-decision-confirm-button"]');
    await page.waitForSelector('[data-testid="confirm-decision-submit-button"]');
    await page.click('[data-testid="confirm-decision-submit-button"]');
    await new Promise(r => setTimeout(r, 250));
    assert.equal(state.lastDecisionPayloads.length, countBefore + 1);
    assert.equal(state.lastDecisionPayloads[countBefore].outcome, 'CHANGES_REQUESTED');

    // 2. Malformed hash (with valid origin) -> APPROVED blocked locally
    await gotoRoute(`/knowledge/reviews/${ASSIGN_MALFORMED_HASH}`);
    await page.waitForSelector('[data-testid="origin-legacy-approval-block-notice"]');
    await page.click('[data-testid="conflict-of-interest-checkbox"]');
    await page.click('[data-testid="checklist-source"]');
    await page.click('[data-testid="checklist-faithfulness"]');
    await page.click('[data-testid="checklist-applicability"]');
    await page.click('[data-testid="checklist-origin"]');
    await page.type('[data-testid="tier-rationale-input"]', 'Tier B');
    await page.type('[data-testid="decision-reason-input"]', 'Kiểm tra hash sai.');

    const blockedOnMalformed = await page.$eval('[data-testid="open-decision-confirm-button"]', el => el.disabled);
    assert.equal(blockedOnMalformed, true, 'APPROVED must stay disabled on malformed originHash');
    assert.equal(state.lastDecisionPayloads.length, countBefore + 1, 'No POST on malformed hash');
  });

  // --- E6: Surface G Agent Citation Regression + Mobile 390 + Dark/EN screenshots ---
  await recordAsync('E6', 'Surface G Citation Regression + Mobile 390px + Dark/EN overflow check', async () => {
    state.role = 'OWNER';
    state.userId = 3;
    await gotoRoute('/agent?conversationId=conv-1');
    await page.waitForSelector('[data-testid="citation-chip"]');
    const chips = await page.$$('[data-testid="citation-chip"]');
    assert.ok(chips.length >= 2, 'Expected citation chips in chat regression');
    await chips[0].click();
    await page.waitForSelector('[data-testid="citation-detail-modal"]');
    const modalTxt = await page.$eval('[data-testid="citation-detail-modal"]', el => el.textContent || '');
    assert.ok(modalTxt.includes('TS. Nguyễn Văn An (Đại học Cần Thơ)'));
    assert.equal(modalTxt.includes('PRIVATE-BIEN-BAN'), false);

    // Mobile 390x844 Create/Edit Origin zero horizontal overflow check + dark/EN
    await page.setViewport({ width: 390, height: 844 });
    state.role = 'ADMIN';
    state.userId = 1;
    await gotoRoute(`/knowledge/sources/${LIVE_CLONE_SOURCE_ID}/revisions/${LIVE_CLONE_REV_ID}/edit`);
    await page.waitForSelector('#origin-section-root');
    const btns = await page.$$('button');
    for (const btn of btns) {
      const txt = await page.evaluate(el => el.textContent || '', btn);
      if (txt.includes('Khai báo xuất xứ ngay')) {
        await btn.click();
        break;
      }
    }
    await new Promise(r => setTimeout(r, 200));
    const overflowMobile = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(overflowMobile, false, 'Mobile 390px must have zero horizontal overflow');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '08_edit_origin_mobile_390_light.png'), fullPage: false });

    // Dark + EN check at 1440
    await page.setViewport({ width: 1440, height: 900 });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await page.evaluate(() => {
      localStorage.setItem('duricare-language', 'en');
      document.documentElement.classList.add('dark');
    });
    await gotoRoute(`/knowledge/sources/${LIVE_CLONE_SOURCE_ID}/revisions/${LIVE_CLONE_REV_ID}/edit`);
    await page.waitForSelector('#origin-section-root');
    const enBtns = await page.$$('button');
    for (const btn of enBtns) {
      const txt = await page.evaluate(el => el.textContent || '', btn);
      if (txt.includes('Declare origin now')) {
        await btn.click();
        break;
      }
    }
    await new Promise(r => setTimeout(r, 200));
    const bodyEn = await page.evaluate(() => document.body.innerText);
    assert.ok(bodyEn.includes('Knowledge Origin Declaration'), 'Expected EN localization on Origin section');
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '09_edit_origin_desktop_dark_en.png'), fullPage: false });
  });

  if (pageErrors.length > 0) {
    console.warn('Page errors observed:', pageErrors);
  }
} finally {
  await browser.close();
  server.close();
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
}

// Hash PNG evidence
const evidenceManifest = {};
for (const file of fs.readdirSync(EVIDENCE_DIR).sort()) {
  if (!file.endsWith('.png')) continue;
  const bytes = fs.readFileSync(path.join(EVIDENCE_DIR, file));
  evidenceManifest[file] = {
    bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  };
}
fs.writeFileSync(
  path.join(EVIDENCE_DIR, 'verification-report.json'),
  JSON.stringify({ passed, failed, total: results.length, results, evidenceManifest }, null, 2)
);

console.log(`\nSUMMARY: ${passed} PASS / ${failed} FAIL (Total ${results.length})`);
if (failed > 0) process.exit(1);
