import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Pool } from 'pg';
import type { AuthUser } from '../../auth/decorators/current-user.decorator';

/**
 * Allows only users with moderator (2) or admin (3) role in user_roles.
 */
@Injectable()
export class ModeratorGuard implements CanActivate {
  constructor(
    @Inject('PG_POOL')
    private readonly pool: Pool,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Moderator access required');
    }
    const result = await this.pool.query<{ ok: number }>(
      `
      SELECT 1 AS ok
      FROM user_roles
      WHERE user_id = $1::uuid AND role_id IN (2, 3)
      LIMIT 1
      `,
      [user.userId],
    );
    if ((result.rowCount ?? 0) === 0) {
      throw new ForbiddenException('Moderator access required');
    }
    return true;
  }
}
