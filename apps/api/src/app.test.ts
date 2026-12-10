import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

describe('My Super Base Phase 1 & 2 API', () => {
  const adminSecret = 'test-admin-secret';
  const jwtSecret = 'test-jwt-secret-123456';
  const storageDir = mkdtempSync(join(tmpdir(), 'msb-storage-'));

  let app: Awaited<ReturnType<typeof buildApp>>['app'];
  let projectA: { id: string; anonKey: string; serviceKey: string };
  let projectB: { id: string; anonKey: string; serviceKey: string };

  beforeAll(async () => {
    const built = await buildApp({
      config: loadConfig({ adminSecret, jwtSecret, storageDir }),
      inMemoryDb: true,
      logger: false,
    });
    app = built.app;
  });

  afterAll(async () => {
    await app.close();
    rmSync(storageDir, { recursive: true, force: true });
  });

  it('returns health status', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('ok');
  });

  it('rejects project creation without admin secret and creates two isolated projects', async () => {
    const unauth = await app.inject({
      method: 'POST',
      url: '/v1/platform/projects',
      payload: { name: 'Unauthorized' },
    });
    expect(unauth.statusCode).toBe(401);

    const resA = await app.inject({
      method: 'POST',
      url: '/v1/platform/projects',
      headers: { 'x-admin-secret': adminSecret },
      payload: { name: 'Coaching LMS', slug: 'coaching-lms' },
    });
    expect(resA.statusCode).toBe(201);
    projectA = resA.json().project;
    expect(projectA.anonKey).toMatch(/^msb_anon_/);
    expect(projectA.serviceKey).toMatch(/^msb_service_/);

    const resB = await app.inject({
      method: 'POST',
      url: '/v1/platform/projects',
      headers: { 'x-admin-secret': adminSecret },
      payload: { name: 'Second Website', slug: 'second-website' },
    });
    expect(resB.statusCode).toBe(201);
    projectB = resB.json().project;
  });

  it('handles user signup, login, me, refresh, and service-only user listing', async () => {
    const signupRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      headers: { 'x-api-key': projectA.anonKey },
      payload: {
        email: 'student1@example.com',
        password: 'password123',
        metadata: { fullName: 'Aarav Sharma', batch: '2026-A' },
      },
    });
    expect(signupRes.statusCode).toBe(201);
    const { user, accessToken, refreshToken } = signupRes.json();
    expect(user.email).toBe('student1@example.com');
    expect(user.role).toBe('authenticated');
    expect(accessToken).toBeTruthy();

    // Duplicate signup returns 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { email: 'student1@example.com', password: 'password123' },
    });
    expect(dupRes.statusCode).toBe(409);

    // Login
    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { email: 'student1@example.com', password: 'password123' },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().accessToken).toBeTruthy();

    // /me with access token
    const meRes = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: {
        'x-api-key': projectA.anonKey,
        authorization: `Bearer ${accessToken}`,
      },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.email).toBe('student1@example.com');

    // Refresh token
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { refreshToken },
    });
    expect(refreshRes.statusCode).toBe(200);
    expect(refreshRes.json().accessToken).toBeTruthy();

    // Users list requires service key
    const forbiddenUsers = await app.inject({
      method: 'GET',
      url: '/v1/auth/users',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(forbiddenUsers.statusCode).toBe(403);

    const allowedUsers = await app.inject({
      method: 'GET',
      url: '/v1/auth/users',
      headers: { 'x-api-key': projectA.serviceKey },
    });
    expect(allowedUsers.statusCode).toBe(200);
    expect(allowedUsers.json().users).toHaveLength(1);
  });

  it('creates tables with service key and performs dynamic CRUD + filtering + isolation', async () => {
    // Anon key cannot create tables
    const forbiddenTable = await app.inject({
      method: 'POST',
      url: '/v1/tables',
      headers: { 'x-api-key': projectA.anonKey },
      payload: {
        name: 'cbt_questions',
        columns: [{ name: 'question', type: 'text', nullable: false }],
      },
    });
    expect(forbiddenTable.statusCode).toBe(403);

    // Service key creates CBT questions table
    const createTable = await app.inject({
      method: 'POST',
      url: '/v1/tables',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        name: 'cbt_questions',
        columns: [
          { name: 'subject', type: 'text', nullable: false },
          { name: 'question', type: 'text', nullable: false },
          { name: 'marks', type: 'integer', nullable: false },
          { name: 'is_active', type: 'boolean', nullable: false },
        ],
      },
    });
    expect(createTable.statusCode).toBe(201);

    // Batch insert via REST
    const insertRes = await app.inject({
      method: 'POST',
      url: '/v1/rest/cbt_questions',
      headers: { 'x-api-key': projectA.anonKey },
      payload: [
        { subject: 'Physics', question: 'What is F = ma?', marks: 4, is_active: true },
        { subject: 'Math', question: 'Derivative of x^2?', marks: 2, is_active: true },
        { subject: 'Chemistry', question: 'Atomic number of Carbon?', marks: 4, is_active: false },
      ],
    });
    expect(insertRes.statusCode).toBe(201);
    const inserted = insertRes.json().data;
    expect(inserted).toHaveLength(3);
    const physicsId = inserted[0].id;

    // Query with filters, select, and order
    const queryRes = await app.inject({
      method: 'GET',
      url: '/v1/rest/cbt_questions?is_active=eq.true&marks=gte.2&order=marks.desc&select=id,subject,marks',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(queryRes.statusCode).toBe(200);
    expect(queryRes.json().data).toHaveLength(2);
    expect(queryRes.json().data[0].subject).toBe('Physics');

    // Project B is isolated and cannot access Project A's table
    const isolatedRes = await app.inject({
      method: 'GET',
      url: '/v1/rest/cbt_questions',
      headers: { 'x-api-key': projectB.anonKey },
    });
    expect(isolatedRes.statusCode).toBe(404);

    // PATCH without filter is rejected
    const unsafePatch = await app.inject({
      method: 'PATCH',
      url: '/v1/rest/cbt_questions',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { marks: 10 },
    });
    expect(unsafePatch.statusCode).toBe(400);

    // PATCH with filter updates row
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/v1/rest/cbt_questions?id=eq.${physicsId}`,
      headers: { 'x-api-key': projectA.anonKey },
      payload: { marks: 5 },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().data[0].marks).toBe(5);

    // DELETE with filter removes row
    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/v1/rest/cbt_questions?id=eq.${physicsId}`,
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(deleteRes.statusCode).toBe(200);
    expect(deleteRes.json().data).toHaveLength(1);
  });

  it('runs SQL queries and manages storage buckets and files', async () => {
    const sqlRes = await app.inject({
      method: 'POST',
      url: '/v1/sql',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: { query: 'SELECT subject, marks FROM cbt_questions ORDER BY marks DESC' },
    });
    expect(sqlRes.statusCode).toBe(200);
    expect(sqlRes.json().rows).toHaveLength(2);
    expect(sqlRes.json().rows[0].subject).toBe('Chemistry');

    const bucketRes = await app.inject({
      method: 'POST',
      url: '/v1/storage/buckets',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: { name: 'course_pdfs', isPublic: false },
    });
    expect(bucketRes.statusCode).toBe(201);

    const contentBase64 = Buffer.from('Hello LMS PDF content').toString('base64');
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/v1/storage/buckets/course_pdfs/upload',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { path: 'notes/chapter1.txt', contentBase64, mimeType: 'text/plain' },
    });
    expect(uploadRes.statusCode).toBe(201);

    const downloadRes = await app.inject({
      method: 'GET',
      url: '/v1/storage/buckets/course_pdfs/files/notes/chapter1.txt',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(downloadRes.statusCode).toBe(200);
    expect(downloadRes.body).toBe('Hello LMS PDF content');

    const delRes = await app.inject({
      method: 'DELETE',
      url: '/v1/storage/buckets/course_pdfs/files/notes/chapter1.txt',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(delRes.statusCode).toBe(200);
  });

  it('serves OpenAPI spec and MCP JSON-RPC tools', async () => {
    const openapi = await app.inject({ method: 'GET', url: '/v1/openapi.json' });
    expect(openapi.statusCode).toBe(200);
    expect(openapi.json().openapi).toBe('3.0.3');

    const mcpList = await app.inject({
      method: 'POST',
      url: '/v1/mcp',
      headers: { 'x-admin-secret': adminSecret },
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(mcpList.statusCode).toBe(200);
    expect(mcpList.json().result.tools.length).toBeGreaterThanOrEqual(4);

    const mcpCall = await app.inject({
      method: 'POST',
      url: '/v1/mcp',
      headers: { 'x-admin-secret': adminSecret },
      payload: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_projects', arguments: {} },
      },
    });
    expect(mcpCall.statusCode).toBe(200);
    expect(mcpCall.json().result.content[0].text).toContain('Coaching LMS');
  });

  it('updates brand/UPI/PayID settings, checks domains, checks out in INR & AUD, and issues branded receipt', async () => {
    const updateBrand = await app.inject({
      method: 'PUT',
      url: '/v1/admin/settings',
      headers: { 'x-admin-secret': adminSecret },
      payload: {
        brandName: 'NexaCloud IT',
        heroTitle: 'All-in-One Cloud Platform',
        currency: 'INR',
        upiId: 'nexacloud@okaxis',
        payidValue: 'pay@nexacloud.com.au',
      },
    });
    expect(updateBrand.statusCode).toBe(200);
    expect(updateBrand.json().settings.brandName).toBe('NexaCloud IT');

    const domainCheck = await app.inject({
      method: 'GET',
      url: '/v1/store/domains/check?name=mycoaching',
    });
    expect(domainCheck.statusCode).toBe(200);
    expect(domainCheck.json().results.length).toBeGreaterThanOrEqual(4);

    const productsRes = await app.inject({ method: 'GET', url: '/v1/store/products' });
    expect(productsRes.statusCode).toBe(200);
    const products = productsRes.json().products;
    expect(products.length).toBeGreaterThanOrEqual(7);

    // INR checkout generates locked UPI QR URI
    const checkoutInr = await app.inject({
      method: 'POST',
      url: '/v1/store/checkout',
      payload: {
        customerName: 'Rohan Verma',
        customerEmail: 'rohan@example.com',
        currency: 'INR',
        items: [{ productId: products[0].id, quantity: 1 }],
      },
    });
    expect(checkoutInr.statusCode).toBe(201);
    const orderInr = checkoutInr.json().order;
    expect(orderInr.paymentMethod).toBe('upi_qr');
    expect(orderInr.lockedPaymentUri).toContain('upi://pay?pa=nexacloud%40okaxis');
    expect(orderInr.lockedPaymentUri).toContain(`am=${products[0].price}`);

    // Customer submits UTR reference -> pending_verification receipt
    const confirmRes = await app.inject({
      method: 'POST',
      url: '/v1/store/confirm-payment',
      payload: { orderId: orderInr.id, paymentReference: 'UTR4291029384' },
    });
    expect(confirmRes.statusCode).toBe(200);
    expect(confirmRes.json().receipt.status).toBe('pending_verification');
    expect(confirmRes.json().receipt.brandName).toBe('NexaCloud IT');

    // Admin verifies payment -> paid receipt
    const adminVerify = await app.inject({
      method: 'POST',
      url: `/v1/admin/orders/${orderInr.id}/verify`,
      headers: { 'x-admin-secret': adminSecret },
    });
    expect(adminVerify.statusCode).toBe(200);
    expect(adminVerify.json().receipt.status).toBe('paid');
  });

  it('enforces owner table policies, supports upsert/count=exact, foreign keys, and signed storage URLs', async () => {
    // Create table with owner policy
    const tRes = await app.inject({
      method: 'POST',
      url: '/v1/tables',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        name: 'student_notes',
        columns: [
          { name: 'user_id', type: 'text', nullable: false },
          { name: 'note_key', type: 'text', nullable: false, unique: true },
          { name: 'body', type: 'text', nullable: false },
        ],
      },
    });
    expect(tRes.statusCode).toBe(201);

    const pRes = await app.inject({
      method: 'PUT',
      url: '/v1/policies/student_notes',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        selectRule: 'owner',
        insertRule: 'owner',
        updateRule: 'owner',
        deleteRule: 'owner',
        ownerColumn: 'user_id',
      },
    });
    expect(pRes.statusCode).toBe(200);

    // Unauthenticated anon request is rejected by owner policy
    const unauthGet = await app.inject({
      method: 'GET',
      url: '/v1/rest/student_notes',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(unauthGet.statusCode).toBe(401);

    // Login as student1 and upsert a note
    const login = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { email: 'student1@example.com', password: 'password123' },
    });
    const token = login.json().accessToken;

    const upsert1 = await app.inject({
      method: 'POST',
      url: '/v1/rest/student_notes?on_conflict=note_key',
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token}` },
      payload: { note_key: 'ch1', body: 'First draft' },
    });
    expect(upsert1.statusCode).toBe(201);

    const upsert2 = await app.inject({
      method: 'POST',
      url: '/v1/rest/student_notes?on_conflict=note_key',
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token}` },
      payload: { note_key: 'ch1', body: 'Updated draft' },
    });
    expect(upsert2.statusCode).toBe(201);
    expect(upsert2.json().data[0].body).toBe('Updated draft');

    const countRes = await app.inject({
      method: 'GET',
      url: '/v1/rest/student_notes?count=exact',
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token}` },
    });
    expect(countRes.statusCode).toBe(200);
    expect(countRes.json().total).toBe(1);

    // Signed Storage URL
    const up = await app.inject({
      method: 'POST',
      url: '/v1/storage/buckets/course_pdfs/upload',
      headers: { 'x-api-key': projectA.anonKey },
      payload: {
        path: 'signed-test.txt',
        contentBase64: Buffer.from('Secret PDF').toString('base64'),
        mimeType: 'text/plain',
      },
    });
    expect(up.statusCode).toBe(201);

    const sign = await app.inject({
      method: 'POST',
      url: '/v1/storage/buckets/course_pdfs/sign',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { path: 'signed-test.txt', expiresInSeconds: 60 },
    });
    expect(sign.statusCode).toBe(200);

    // Download using signedUrl WITHOUT x-api-key
    const dl = await app.inject({
      method: 'GET',
      url: sign.json().signedUrl,
    });
    expect(dl.statusCode).toBe(200);
    expect(dl.body).toBe('Secret PDF');
  });

  it('deploys & invokes serverless functions, resets passwords, updates plan tiers, logs API calls, and runs AI chat', async () => {
    // Deploy and invoke CBT auto-grader function
    const dep = await app.inject({
      method: 'POST',
      url: '/v1/functions',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        slug: 'grade-cbt',
        code: 'const score = (input.answers || []).filter(a => a.correct).length; return { score };',
      },
    });
    expect(dep.statusCode).toBe(201);

    const inv = await app.inject({
      method: 'POST',
      url: '/v1/functions/grade-cbt/invoke',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { answers: [{ correct: true }, { correct: false }, { correct: true }] },
    });
    expect(inv.statusCode).toBe(200);
    expect(inv.json().result.score).toBe(2);

    // Auth password reset flow
    const reqReset = await app.inject({
      method: 'POST',
      url: '/v1/auth/request-reset',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: { email: 'student1@example.com' },
    });
    expect(reqReset.statusCode).toBe(200);
    const resetToken = reqReset.json().resetToken;
    expect(resetToken).toBeTruthy();

    const doReset = await app.inject({
      method: 'POST',
      url: '/v1/auth/reset-password',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { token: resetToken, newPassword: 'newpassword999' },
    });
    expect(doReset.statusCode).toBe(200);

    const loginNew = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { email: 'student1@example.com', password: 'newpassword999' },
    });
    expect(loginNew.statusCode).toBe(200);

    // Update project tier (free -> pro, neverPauses stays true)
    const tierRes = await app.inject({
      method: 'PATCH',
      url: `/v1/platform/projects/${projectA.id}`,
      headers: { 'x-admin-secret': adminSecret },
      payload: { planTier: 'pro' },
    });
    expect(tierRes.statusCode).toBe(200);
    expect(tierRes.json().project.planTier).toBe('pro');
    expect(tierRes.json().project.neverPauses).toBe(true);

    // API Logs endpoint
    const logsRes = await app.inject({
      method: 'GET',
      url: '/v1/logs',
      headers: { 'x-api-key': projectA.serviceKey },
    });
    expect(logsRes.statusCode).toBe(200);
    expect(logsRes.json().logs.length).toBeGreaterThan(0);

    // AI Storefront chat fallback
    const chatRes = await app.inject({
      method: 'POST',
      url: '/v1/ai/chat',
      payload: { message: 'What hosting plans do you offer?' },
    });
    expect(chatRes.statusCode).toBe(200);
    expect(chatRes.json().reply).toContain('Cloud NVMe IT Hosting');
  });

  it('enforces single-device auth, nested REST joins, HTTP chat + WebRTC calls, and project backup export', async () => {
    // Enable single-device lock on projectA
    const lockRes = await app.inject({
      method: 'PATCH',
      url: `/v1/platform/projects/${projectA.id}`,
      headers: { 'x-admin-secret': adminSecret },
      payload: { singleDeviceAuth: true },
    });
    expect(lockRes.statusCode).toBe(200);
    expect(lockRes.json().project.singleDeviceAuth).toBe(true);

    // Login from Device 1 then Device 2
    const dev1 = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { email: 'student1@example.com', password: 'newpassword999' },
    });
    const token1 = dev1.json().accessToken;

    const dev2 = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { email: 'student1@example.com', password: 'newpassword999' },
    });
    const token2 = dev2.json().accessToken;

    const me1 = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token1}` },
    });
    expect(me1.statusCode).toBe(401);

    const me2 = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token2}` },
    });
    expect(me2.statusCode).toBe(200);

    // Nested relational join (?include=lessons)
    await app.inject({
      method: 'POST',
      url: '/v1/tables',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        name: 'courses',
        columns: [{ name: 'title', type: 'text', nullable: false }],
      },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/tables',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        name: 'lessons',
        columns: [
          {
            name: 'course_id',
            type: 'uuid',
            nullable: false,
            references: { table: 'courses', column: 'id', onDelete: 'CASCADE' },
          },
          { name: 'title', type: 'text', nullable: false },
        ],
      },
    });

    const courseIns = await app.inject({
      method: 'POST',
      url: '/v1/rest/courses',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { title: 'UPSC GS Foundation' },
    });
    const courseId = courseIns.json().data[0].id;

    await app.inject({
      method: 'POST',
      url: '/v1/rest/lessons',
      headers: { 'x-api-key': projectA.anonKey },
      payload: [
        { course_id: courseId, title: 'Polity Lecture 1' },
        { course_id: courseId, title: 'Economy Lecture 2' },
      ],
    });

    const joined = await app.inject({
      method: 'GET',
      url: '/v1/rest/courses?include=lessons',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(joined.statusCode).toBe(200);
    expect(joined.json().data[0].lessons).toHaveLength(2);

    // HTTP Realtime Chat & WebRTC Call Signaling
    const pub = await app.inject({
      method: 'POST',
      url: '/v1/realtime/publish',
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token2}` },
      payload: { channel: 'batch-2026', event: 'chat', payload: { text: 'Hello class!' } },
    });
    expect(pub.statusCode).toBe(201);

    const msgs = await app.inject({
      method: 'GET',
      url: '/v1/realtime/messages?channel=batch-2026',
      headers: { 'x-api-key': projectA.anonKey },
    });
    expect(msgs.statusCode).toBe(200);
    expect(msgs.json().messages).toHaveLength(1);

    const roomRes = await app.inject({
      method: 'POST',
      url: '/v1/calls/rooms',
      headers: { 'x-api-key': projectA.anonKey },
      payload: { name: 'ias-mentorship', type: 'video' },
    });
    expect(roomRes.statusCode).toBe(201);
    const roomId = roomRes.json().room.id;

    const sigRes = await app.inject({
      method: 'POST',
      url: `/v1/calls/rooms/${roomId}/signal`,
      headers: { 'x-api-key': projectA.anonKey, authorization: `Bearer ${token2}` },
      payload: { signalType: 'offer', data: { sdp: 'v=0...' } },
    });
    expect(sigRes.statusCode).toBe(200);

    // Backup Export
    const exp = await app.inject({
      method: 'GET',
      url: `/v1/platform/projects/${projectA.id}/export`,
      headers: { 'x-admin-secret': adminSecret },
    });
    expect(exp.statusCode).toBe(200);
    expect(exp.json().data.courses).toHaveLength(1);
    expect(exp.json().data.lessons).toHaveLength(2);
  });

  it('supports self-serve developer SaaS signup, $16 pro upgrade, usage metrics, and AI email reply', async () => {
    const devSignup = await app.inject({
      method: 'POST',
      url: '/v1/dev/signup',
      payload: { email: 'founder@lms.com', password: 'devpass123', fullName: 'Founder' },
    });
    expect(devSignup.statusCode).toBe(201);
    const devToken = devSignup.json().token;
    expect(devSignup.json().developer.planTier).toBe('free');

    const devProj = await app.inject({
      method: 'POST',
      url: '/v1/dev/projects',
      headers: { authorization: `Bearer ${devToken}` },
      payload: { name: 'My SaaS LMS' },
    });
    expect(devProj.statusCode).toBe(201);
    const devProjId = devProj.json().project.id;

    const usageRes = await app.inject({
      method: 'GET',
      url: `/v1/dev/projects/${devProjId}/usage`,
      headers: { authorization: `Bearer ${devToken}` },
    });
    expect(usageRes.statusCode).toBe(200);
    expect(usageRes.json().limits.priceMonthlyUsd).toBe(0);

    const upg = await app.inject({
      method: 'POST',
      url: '/v1/dev/upgrade',
      headers: { authorization: `Bearer ${devToken}` },
      payload: { planTier: 'pro' },
    });
    expect(upg.statusCode).toBe(200);
    expect(upg.json().limits.priceMonthlyUsd).toBe(19);

    // /llms.txt + Developer-scoped MCP via serviceKey
    const llms = await app.inject({ method: 'GET', url: '/llms.txt' });
    expect(llms.statusCode).toBe(200);
    expect(llms.body).toContain('@stackwire/js');

    const scopedMcp = await app.inject({
      method: 'POST',
      url: '/v1/mcp',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: {
        jsonrpc: '2.0',
        id: 99,
        method: 'tools/call',
        params: { name: 'list_tables', arguments: {} },
      },
    });
    expect(scopedMcp.statusCode).toBe(200);
    expect(scopedMcp.json().result.content[0].text).toContain('courses');

    const emailReply = await app.inject({
      method: 'POST',
      url: '/v1/ai/reply-email',
      headers: { 'x-admin-secret': adminSecret },
      payload: {
        toEmail: 'student@example.com',
        subject: 'UPSC Batch Fees',
        incomingMessage: 'Can I pay in UPI?',
      },
    });
    expect(emailReply.statusCode).toBe(200);
    expect(emailReply.json().draft).toBeTruthy();

    // Security headers + SQL system-table isolation + Customer My Orders
    const secCheck = await app.inject({
      method: 'POST',
      url: '/v1/sql',
      headers: { 'x-api-key': projectA.serviceKey },
      payload: { query: 'SELECT * FROM _msb_projects' },
    });
    expect(secCheck.statusCode).toBe(403);
    expect(secCheck.headers['x-content-type-options']).toBe('nosniff');
    expect(secCheck.headers['x-frame-options']).toBe('DENY');

    const myOrdersRes = await app.inject({
      method: 'GET',
      url: '/v1/dev/orders',
      headers: { authorization: `Bearer ${devToken}` },
    });
    expect(myOrdersRes.statusCode).toBe(200);
    expect(Array.isArray(myOrdersRes.json().orders)).toBe(true);

    // Stripe webhook upgrades developer planTier
    const devId = devSignup.json().developer.id;
    const webhookRes = await app.inject({
      method: 'POST',
      url: '/v1/billing/stripe-webhook',
      payload: {
        type: 'checkout.session.completed',
        data: { object: { metadata: { developerId: devId, planTier: 'custom' } } },
      },
    });
    expect(webhookRes.statusCode).toBe(200);

    const meAfter = await app.inject({
      method: 'GET',
      url: '/v1/dev/me',
      headers: { authorization: `Bearer ${devToken}` },
    });
    expect(meAfter.json().developer.planTier).toBe('custom');
  });
});
