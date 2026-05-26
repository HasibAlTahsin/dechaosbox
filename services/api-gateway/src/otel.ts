import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

const isOtelEnabled = process.env.OTEL_ENABLED === 'true';

if (isOtelEnabled) {
  const sdk = new NodeSDK({
    serviceName: 'dechaosbox-api-gateway',
    traceExporter: new OTLPTraceExporter({
      url: process.env.OTEL_EXPORTER_URL ?? 'http://localhost:4318/v1/traces',
    }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  sdk.start();
  console.log('✅ OpenTelemetry initialized');
}
