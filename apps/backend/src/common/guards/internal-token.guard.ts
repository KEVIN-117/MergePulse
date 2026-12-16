import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * Para endpoints de plataforma (no de un cliente): exige la cabecera
 * `x-internal-token` igual a INTERNAL_API_TOKEN. Sin esa variable, el
 * endpoint queda cerrado.
 */
@Injectable()
export class InternalTokenGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.configService.get<string>('INTERNAL_API_TOKEN');
    const provided = context.switchToHttp().getRequest().headers['x-internal-token'];

    if (!expected || typeof provided !== 'string') {
      throw new ForbiddenException();
    }

    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
