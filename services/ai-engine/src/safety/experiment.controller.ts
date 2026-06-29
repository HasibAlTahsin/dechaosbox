import { Controller, Post, Body, Logger } from '@nestjs/common';
import { RemediationOrchestrator } from './remediation.orchestrator';
import { RuleBasedRemediation } from './baseline-rulebased';
import { PureLlmRemediation } from './baseline-purellm';
import { MicroRcaRemediation } from './baseline-microrca';
import { Anomaly } from '../detector/anomaly-detector.service';

@Controller('experiment')
export class ExperimentController {
  private readonly logger = new Logger(ExperimentController.name);
  constructor(
    private readonly dechaosbox: RemediationOrchestrator,
    private readonly ruleBased: RuleBasedRemediation,
    private readonly pureLlm: PureLlmRemediation,
    private readonly microRca: MicroRcaRemediation,
  ) {}

  /** Called by the experiment harness. Routes to the active pipeline, threads runId. */
  @Post('trigger')
  async trigger(@Body() body: { service: string; runId: string; faultType?: string }) {
    const anomaly: Anomaly = {
      service: body.service,
      type: 'HIGH_ERROR_RATE',
      severity: 'HIGH',
      confidence: 0.9,
      errorRate: 0.5,
      timestamp: new Date(),
    };
    const mode = process.env.PIPELINE_MODE ?? 'dechaosbox';
    this.logger.log(`Experiment trigger: ${mode} ${body.service} run=${body.runId}`);
    if (mode === 'rulebased') return this.ruleBased.handle(anomaly, body.runId);
    if (mode === 'pure_llm')  return this.pureLlm.handle(anomaly, body.runId);
    if (mode === 'microrca')  return this.microRca.handle(anomaly, body.runId);
    return this.dechaosbox.handle(anomaly, body.runId);
  }
}
