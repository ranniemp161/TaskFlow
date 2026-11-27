import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';
import { IS_PUBLIC_KEY } from './decorators';

/**
 * Registered globally (APP_GUARD): every route requires a valid session
 * unless marked @Public(). The Next.js proxy sends the session token as
 * `Authorization: Bearer <token>`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const user =
      scheme === 'Bearer' && token
        ? await this.authService.userForSession(token)
        : null;
    if (!user) throw new UnauthorizedException('Please sign in to continue.');

    request.user = user;
    request.sessionToken = token;
    return true;
  }
}
