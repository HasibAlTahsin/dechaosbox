// MUST be imported FIRST, before anything else, in main.ts
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { resourceFromAttributes } from '@opentelemetry/resources';

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    'service.name':
      process.env.OTEL_SERVICE_NAME ?? process.env.SERVICE_NAME ?? 'unknown-service',
    'service.version': process.env.SERVICE_VERSION ?? '1.0.0',
    'deployment.environment': process.env.NODE_ENV ?? 'production',
  }),
  traceExporter: new OTLPTraceExporter({
    url: process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
         ?? 'http://tempo:4318/v1/traces',
  }),
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
    }),
  ],
});

if (process.env.OTEL_ENABLED !== 'false') {
  sdk.start();
  // eslint-disable-next-line no-console
  console.log(`OpenTelemetry tracing started → ${process.env.OTEL_SERVICE_NAME}`);
  process.on('SIGTERM', () => sdk.shutdown().finally(() => process.exit(0)));
}
