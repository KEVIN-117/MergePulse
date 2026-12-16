import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { InternalTokenGuard } from '../common/guards/internal-token.guard';
import { JobsService } from './jobs.service';

interface EnqueueBootstrapJobRequest {
  requestedBy?: string;
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  // Tarea de plataforma, no de un cliente: no usa la sesión de usuario sino
  // la cabecera x-internal-token (INTERNAL_API_TOKEN). Sin esa variable queda cerrada.
  @Public()
  @UseGuards(InternalTokenGuard)
  @Post('bootstrap-database')
  async enqueueBootstrapDatabaseJob(@Body() body: EnqueueBootstrapJobRequest) {
    return this.jobsService.enqueueBootstrapDatabaseJob(
      body.requestedBy ?? 'manual-trigger',
    );
  }
}
