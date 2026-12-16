import { Controller, Get, Post, Param } from '@nestjs/common';
import { AiQueueService } from './ai-queue.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/auth/auth-user.interface';

@Controller('ai-queue')
export class AiQueueModuleController {
  constructor(private readonly aiQueueService: AiQueueService) { }

  /**
   * Encola una revisión IA de un PR de la organización del usuario.
   * El repositorio, la instalación y el usuario salen del servidor, no del body.
   */
  @Post('prs/:pullRequestId/review')
  queueReview(@Param('pullRequestId') pullRequestId: string, @CurrentUser() user: AuthUser) {
    return this.aiQueueService.queueReviewForUser(pullRequestId, user);
  }

  @Get('review-status/:id')
  async getReviewStatus(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return await this.aiQueueService.sendAiReviewStatus(id, user);
  }

}
