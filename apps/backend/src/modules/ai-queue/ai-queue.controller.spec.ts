import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { AiQueueModuleController } from './ai-queue.controller';
import { AiQueueService } from './ai-queue.service';
import { AuthUser } from '../../common/auth/auth-user.interface';

/* ─────────────────────────────────────────────
   Constants & fixtures
───────────────────────────────────────────── */

const PULL_REQUEST_ID = 'pr-1';
const REVIEW_ID = 'review-1';

const authUser: AuthUser = {
  id: 'user-1',
  githubId: '1',
  githubUsername: 'octocat',
  organizationId: 'org-1',
  role: 'DEVELOPER',
};

const mockReviewStatus = {
  id: REVIEW_ID,
  pullRequest: {
    number: 7,
    title: 'feat: new feature',
    status: 'open',
  },
};

/* ─────────────────────────────────────────────
   Test suite
───────────────────────────────────────────── */

describe('AiQueueModuleController', () => {
  let controller: AiQueueModuleController;
  let service: jest.Mocked<AiQueueService>;

  beforeEach(async () => {
    service = {
      queueReviewForUser: jest.fn(),
      sendAiReviewStatus: jest.fn(),
    } as unknown as jest.Mocked<AiQueueService>;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AiQueueModuleController],
      providers: [{ provide: AiQueueService, useValue: service }],
    }).compile();

    controller = module.get<AiQueueModuleController>(AiQueueModuleController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  /* ------------------------------------------------------------------ */
  /* POST prs/:pullRequestId/review                                      */
  /* ------------------------------------------------------------------ */

  describe('queueReview', () => {
    it('should delegate to AiQueueService.queueReviewForUser with the authenticated user', async () => {
      service.queueReviewForUser.mockResolvedValue({ aiReviewId: REVIEW_ID });

      const result = await controller.queueReview(PULL_REQUEST_ID, authUser);

      expect(service.queueReviewForUser).toHaveBeenCalledWith(PULL_REQUEST_ID, authUser);
      expect(result).toEqual({ aiReviewId: REVIEW_ID });
    });

    it('should propagate errors thrown by the service', async () => {
      service.queueReviewForUser.mockRejectedValue(new Error('Queue unavailable'));

      await expect(controller.queueReview(PULL_REQUEST_ID, authUser)).rejects.toThrow('Queue unavailable');
    });
  });

  /* ------------------------------------------------------------------ */
  /* GET review-status/:id                                               */
  /* ------------------------------------------------------------------ */

  describe('getReviewStatus', () => {
    it('should return review status from AiQueueService', async () => {
      service.sendAiReviewStatus.mockResolvedValue(mockReviewStatus as any);

      const result = await controller.getReviewStatus(REVIEW_ID, authUser);

      expect(service.sendAiReviewStatus).toHaveBeenCalledWith(REVIEW_ID, authUser);
      expect(result).toEqual(mockReviewStatus);
    });

    it('should propagate NotFoundException from the service', async () => {
      service.sendAiReviewStatus.mockRejectedValue(
        new NotFoundException(`The review with id ${REVIEW_ID} not found`),
      );

      await expect(controller.getReviewStatus(REVIEW_ID, authUser)).rejects.toThrow(NotFoundException);
    });
  });
});
