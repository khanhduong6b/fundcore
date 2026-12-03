import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthUser, Role } from '../domain/user';
import { APP_CONFIG, type AppConfig } from './config';

export const IS_PUBLIC = 'fundcore:isPublic';
export const ROLES = 'fundcore:roles';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

interface RequestLike {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthUser;
}

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<RequestLike>().user,
);

/**
 * Khung xác thực phase 0.
 * - AUTH_MODE=dev: user lấy từ header `x-dev-user` (hoặc DEV_USER), roles từ `x-dev-roles` (mặc định admin).
 * - AUTH_MODE=oidc: TODO phase 1 - Entra ID (Office 365) như finsupport; hiện từ chối mọi request.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = ctx.switchToHttp().getRequest<RequestLike>();
    const user = this.authenticate(req);
    req.user = user;
    const required = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (required?.length && !required.some((r) => user.roles.includes(r))) {
      throw new ForbiddenException('Không đủ quyền');
    }
    return true;
  }

  private authenticate(req: RequestLike): AuthUser {
    if (this.config.AUTH_MODE === 'dev') {
      const h = (k: string) => {
        const v = req.headers[k];
        return Array.isArray(v) ? v[0] : v;
      };
      const email = h('x-dev-user') ?? this.config.DEV_USER;
      const roles = (h('x-dev-roles') ?? 'admin').split(',').map((r) => r.trim()) as Role[];
      return { id: email, email, roles, funds: ['*'] };
    }
    throw new UnauthorizedException('OIDC (Entra ID) chưa được cấu hình ở phase 0');
  }
}
