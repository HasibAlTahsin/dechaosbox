import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { register } from 'prom-client';

@Controller({ path: 'metrics', version: VERSION_NEUTRAL })
export class MetricsController {
  @Get()
  async metrics() {
    return register.metrics();
  }
}
