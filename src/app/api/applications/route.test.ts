/** @jest-environment node */
import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import { GET, POST } from './route';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth-options', () => ({ authOptions: {} }));
jest.mock('@/lib/prisma', () => ({
  prisma: {
    authIdentity: { findUnique: jest.fn() },
    application: { findMany: jest.fn(), create: jest.fn() },
    job: { findUnique: jest.fn() },
  },
}));
const session = getServerSession as jest.Mock;
const user = prisma.authIdentity.findUnique as jest.Mock;
const findMany = prisma.application.findMany as jest.Mock;
const create = prisma.application.create as jest.Mock;
const job = prisma.job.findUnique as jest.Mock;
const url = 'http://localhost/api/applications';
const request = (body: unknown) => new NextRequest(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
beforeEach(() => {
  jest.resetAllMocks();
  session.mockResolvedValue({ user: { email: 'learner@example.test' }, applicationIdentity: { provider: 'github', subject: 'synthetic-account' } });
  user.mockResolvedValue({ user: { id: 'owner' } });
});
test('unauthenticated and unmapped accounts cannot read or create records', async () => {
  session.mockResolvedValueOnce(null);
  expect((await GET(new NextRequest(url))).status).toBe(401);
  session.mockResolvedValueOnce({ user: { email: 'learner@example.test' } });
  expect((await GET(new NextRequest(url))).status).toBe(401);
  user.mockResolvedValueOnce(null);
  expect((await POST(request({jobId:'job'}))).status).toBe(401);
  expect(findMany).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});
test('reads are scoped to the authenticated owner and never cached', async () => {
  findMany.mockResolvedValue([{ id: 'record', job: { title: 'SOC role', company: 'Example' }}]);
  const response = await GET(new NextRequest(url + '?status=applied'));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where:{userId:'owner',status:'applied'}}));
  expect((await response.json()).data[0].role).toBe('SOC role');
});
test('creates use server owner and reject unsupported status', async () => {
  expect((await POST(request({jobId:'job',status:'invalid'}))).status).toBe(400);
  job.mockResolvedValue({id:'job'});
  create.mockResolvedValue({id:'created'});
  expect((await POST(request({jobId:'job',userId:'other'}))).status).toBe(201);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({data: expect.objectContaining({userId:'owner',jobId:'job'})}));
});
test('duplicate application is a conflict', async () => {
  job.mockResolvedValue({id:'job'});
  create.mockRejectedValue({code:'P2002'});
  expect((await POST(request({jobId:'job'}))).status).toBe(409);
});
