/** @jest-environment node */
import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import { GET, POST } from './route';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth-options', () => ({ authOptions: {} }));
const run = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;
const session = getServerSession as jest.Mock;
const url = 'http://localhost/api/applications';
const createRequest = (jobId: string, userId: string) => new NextRequest(url, {
  method: 'POST', body: JSON.stringify({jobId, userId}), headers: {'Content-Type':'application/json'},
});
run('application ownership with disposable PostgreSQL', () => {
  let ownerA = '', ownerB = '', jobId = '';
  beforeAll(async () => {
    // Refuse to run destructive fixture cleanup against any non-test database.
    const dbUrl = new URL(process.env.DATABASE_URL ?? '');
    if (dbUrl.hostname !== '127.0.0.1' || dbUrl.pathname !== '/cyberhire_ci') throw new Error('Disposable CI database required');
    const users = await Promise.all(['a','b'].map(label => prisma.user.create({
      data: { email: label + '@example.test', identities: { create: {provider:'github', subject:'test-' + label} } },
    })));
    ownerA = users[0].id; ownerB = users[1].id;
    const job = await prisma.job.create({ data: {
      title:'Example role', company:'Example', location:'Test', workMode:'remote', jobType:'full-time',
      description:'Synthetic fixture', requirements:[], niceToHaves:[], skills:[], industry:'IT',
      level:'entry', source:'fixture', sourceUrl:'https://example.test/job',
    }});
    jobId = job.id;
  });
  afterAll(async () => {
    if (ownerA && ownerB) await prisma.user.deleteMany({where:{id:{in:[ownerA,ownerB]}}});
    if (jobId) await prisma.job.delete({where:{id:jobId}});
    await prisma.$disconnect();
  });
  test('identity, foreign owner isolation, persistence, duplicate conflict and revocation', async () => {
    const signIn = (subject: string) => session.mockResolvedValue({user:{email:'a@example.test'}, applicationIdentity:{provider:'github',subject}});
    signIn('unknown');
    expect((await GET(new NextRequest(url))).status).toBe(401);
    signIn('test-a');
    expect((await POST(createRequest(jobId,ownerB))).status).toBe(201);
    expect(await prisma.application.count({where:{userId:ownerA,jobId}})).toBe(1);
    expect(await prisma.application.count({where:{userId:ownerB,jobId}})).toBe(0);
    expect((await POST(createRequest(jobId,ownerB))).status).toBe(409);
    const own = await GET(new NextRequest(url));
    expect((await own.json()).data).toHaveLength(1);
    signIn('test-b');
    const other = await GET(new NextRequest(url));
    expect((await other.json()).data).toHaveLength(0);
    await prisma.authIdentity.delete({where:{provider_subject:{provider:'github',subject:'test-a'}}});
    signIn('test-a');
    expect((await GET(new NextRequest(url))).status).toBe(401);
  });
});
