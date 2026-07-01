#!/usr/bin/env python3
"""Generate 300 scenarios: 6 fault x 5 service x 2 domain x 5 intensity (deterministic)."""
import yaml, itertools

FAULTS = ['pod-kill', 'net-latency', 'net-loss', 'stress-cpu', 'stress-mem', 'http-abort']

DOMAINS = {
    'sock-shop':   {'ns': 'sock-shop',  'selector': 'name', 'services': ['front-end','catalogue','carts','orders','user']},
    'dechaosbox':  {'ns': 'production',  'selector': 'app',  'services': ['api-gateway','auth-service','deploy-service','project-service','worker-service']},
}

# 5 intensity levels per fault type (fault-specific units)
INTENSITY = {
    'pod-kill':    [1, 1, 1, 1, 1],                       # pod-kill is binary; reps cover variance
    'net-latency': [50, 100, 200, 400, 800],             # delay ms
    'net-loss':    [5, 10, 25, 50, 75],                  # loss %
    'stress-cpu':  [1, 2, 3, 4, 5],                       # cpu workers
    'stress-mem':  ['128MB','256MB','512MB','1GB','2GB'], # memory size
    'http-abort':  [10, 25, 50, 75, 100],                # abort %
}

scenarios = []
sid = 0
for fault in FAULTS:
    for dom_name, dom in DOMAINS.items():
        for svc in dom['services']:
            for i, intensity in enumerate(INTENSITY[fault]):
                sid += 1
                scenarios.append({
                    'scenario_id': f's{sid:03d}',
                    'fault': fault,
                    'domain': dom_name,
                    'namespace': dom['ns'],
                    'selector': dom['selector'],
                    'service': svc,
                    'intensity': intensity,
                    'intensity_level': i + 1,
                })

assert len(scenarios) == 300, f"Expected 300, got {len(scenarios)}"
with open('experiments/harness/scenarios.yaml', 'w') as f:
    yaml.safe_dump({'scenarios': scenarios}, f, default_flow_style=False, sort_keys=False)
print(f" {len(scenarios)} scenarios → experiments/harness/scenarios.yaml")
print(f"   6 fault × 5 service × 2 domain × 5 intensity = {len(scenarios)}")
print(f"   × 5 rep = {len(scenarios)*5} runs/pipeline × 3 pipeline = {len(scenarios)*5*3} total")
