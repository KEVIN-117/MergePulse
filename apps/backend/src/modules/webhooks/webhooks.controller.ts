import { Controller, Get, Post, Body, Patch, Param, Delete, Req, HttpStatus, HttpCode, UseGuards, Headers } from '@nestjs/common';
import { WebhooksService } from './webhooks.service';
import { CreateWebhookDto } from './dto/create-webhook.dto';
import { UpdateWebhookDto } from './dto/update-webhook.dto';
import { GithubWebhookGuard } from 'src/common/guards/github-webhook.guard';
import { Public } from 'src/common/decorators/public.decorator';

@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) { }

  // Sin sesión de usuario: GitHub se autentica con la firma HMAC (GithubWebhookGuard).
  @Public()
  @Post("github/watch")
  @HttpCode(HttpStatus.OK)
  @UseGuards(GithubWebhookGuard)
  async handleWebhook(@Headers('x-github-event') event: string, @Body() payload: any) {
    if (event === 'ping') {
      return {
        message: 'Webhook received: pong'
      }
    }

    if (event === 'pull_request') {
      return this.webhooksService.handlePullRequest(payload);
    }

    if (event === 'pull_request_review') {
      return this.webhooksService.handlePullRequestReview(payload);
    }

    if (event === 'pull_request_review_comment') {
      return this.webhooksService.handlePullRequestReviewComment(payload);
    }

    if (event === 'installation_repositories') {
      console.log("Installation repositories event received");
      const response = await this.webhooksService.handleInstallationRepositoriesEvent(payload);
      return response;
    }

    return { message: `Event ${event} ignored` };
  }
}
