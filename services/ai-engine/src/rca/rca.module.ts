import { Module } from '@nestjs/common';
import { LlmClient } from './llm.client';
import { RcaService } from './rca.service';

@Module({ providers: [LlmClient, RcaService], exports: [RcaService] })
export class RcaModule {}
