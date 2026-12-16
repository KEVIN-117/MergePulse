import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from 'src/prisma/prisma.service';
import { ReviewStatus } from '@prisma/client';
import { AuthUser } from 'src/common/auth/auth-user.interface';
import { requireOrganizationId } from 'src/common/auth/tenant';

@Injectable()
export class AiQueueService {

  constructor(@InjectQueue("ai-reviews") private readonly aiQueueModule: Queue, private readonly prisma: PrismaService) { }

  /** Para la API: el PR debe ser de la organización del usuario. */
  async queueReviewForUser(pullRequestId: string, user: AuthUser) {
    const organizationId = requireOrganizationId(user);
    const pullRequest = await this.prisma.pullRequest.findFirst({
      where: { id: pullRequestId, organizationId },
      select: {
        id: true,
        repositoryId: true,
        organization: { select: { githubInstallationId: true } },
      },
    });

    if (!pullRequest) {
      throw new NotFoundException(`The pull request with id ${pullRequestId} not found`);
    }

    const aiReviewId = await this.queueReview(
      pullRequest.id,
      user.id,
      pullRequest.repositoryId,
      pullRequest.organization.githubInstallationId,
    );
    return { aiReviewId };
  }

  async queueReview(pullRequestId: string, userId: string, repositoryId: string, githubInstallationId: string) {

    const aiReview = await this.prisma.aiReview.create({
      data: {
        pullRequestId,
        status: ReviewStatus.PENDING,
      }
    })

    await this.aiQueueModule.add(`review-pr-${pullRequestId}`, {
      aiReviewId: aiReview.id,
      repositoryId,
      pullRequestId,
      userId,
      installationId: githubInstallationId,
    }, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000
      },
      removeOnComplete: true,
      removeOnFail: false,
    })

    return aiReview.id
  }

  async sendAiReviewStatus(id: string, user: AuthUser) {
    const organizationId = requireOrganizationId(user);
    const review = await this.prisma.aiReview.findFirst({
      where: { id, pullRequest: { organizationId } },
      include: {
        pullRequest: {
          select: {
            number: true,
            title: true,
            status: true
          }
        }
      }
    })

    if (!review) {
      throw new NotFoundException(`The review with id ${id} not found`)
    }

    return review
  }
}
