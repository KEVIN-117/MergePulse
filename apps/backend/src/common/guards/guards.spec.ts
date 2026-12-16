import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { JwtAuthGuard } from './jwt-auth.guard';
import { InternalTokenGuard } from './internal-token.guard';
import { adminOrgA, devOrgA, userWithoutOrg } from '../auth/test-users';

function contextFor(request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function reflectorReturning(value: unknown): Reflector {
  return { getAllAndOverride: jest.fn().mockReturnValue(value) } as unknown as Reflector;
}

describe('RolesGuard', () => {
  it('lets any authenticated user through when the route declares no roles', () => {
    const guard = new RolesGuard(reflectorReturning(undefined));
    expect(guard.canActivate(contextFor({ user: devOrgA }))).toBe(true);
  });

  it('allows an ADMIN on an ADMIN route', () => {
    const guard = new RolesGuard(reflectorReturning(['ADMIN']));
    expect(guard.canActivate(contextFor({ user: adminOrgA }))).toBe(true);
  });

  it('blocks a DEVELOPER on an ADMIN route', () => {
    const guard = new RolesGuard(reflectorReturning(['ADMIN']));
    expect(() => guard.canActivate(contextFor({ user: devOrgA }))).toThrow(ForbiddenException);
  });

  it('blocks a user without organization even if the role matches', () => {
    const guard = new RolesGuard(reflectorReturning(['DEVELOPER']));
    expect(() => guard.canActivate(contextFor({ user: userWithoutOrg }))).toThrow(ForbiddenException);
  });
});

describe('JwtAuthGuard', () => {
  it('skips token validation on @Public() routes', () => {
    const guard = new JwtAuthGuard(reflectorReturning(true));
    expect(guard.canActivate(contextFor({ headers: {} }))).toBe(true);
  });
});

describe('InternalTokenGuard', () => {
  const config = (value?: string) => ({ get: jest.fn().mockReturnValue(value) }) as any;

  it('is closed when INTERNAL_API_TOKEN is not set', () => {
    const guard = new InternalTokenGuard(config(undefined));
    expect(() =>
      guard.canActivate(contextFor({ headers: { 'x-internal-token': 'anything' } })),
    ).toThrow(ForbiddenException);
  });

  it('rejects a wrong token', () => {
    const guard = new InternalTokenGuard(config('secret-token'));
    expect(() =>
      guard.canActivate(contextFor({ headers: { 'x-internal-token': 'wrong-token!' } })),
    ).toThrow(ForbiddenException);
  });

  it('accepts the right token', () => {
    const guard = new InternalTokenGuard(config('secret-token'));
    expect(guard.canActivate(contextFor({ headers: { 'x-internal-token': 'secret-token' } }))).toBe(true);
  });
});
