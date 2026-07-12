#!/usr/bin/env python3
"""
dechaosbox experiment harness — crash-safe, resumable.
Per run: inject fault -> wait detect -> POST /experiment/trigger -> poll MTTR -> cleanup -> CSV row.
Resume: skips (pipeline, scenario_id, rep) already in results.csv.
"""
import os, sys, csv, json, time, subprocess, argparse, urllib.request, urllib.parse, yaml

HARNESS_DIR = os.path.dirname(os.path.abspath(__file__))
TEMPLATES   = os.path.join(HARNESS_DIR, '..', 'faults', 'templates')
SCENARIOS   = os.path.join(HARNESS_DIR, 'scenarios.yaml')
RESULTS     = os.path.join(HARNESS_DIR, os.environ.get('RESULTS_FILE','results.csv'))

AI_ENGINE_URL = os.environ.get('AI_ENGINE_URL', 'http://localhost:3006')
PROM_URL      = os.environ.get('PROM_URL', 'http://localhost:9090')
PIPELINE      = os.environ.get('PIPELINE_MODE', 'dechaosbox')
RCA_SAMPLES   = os.environ.get('RCA_SAMPLES', '5')
LLM_MODEL     = os.environ.get('LLM_MODEL', 'mistral-small-latest')

REPS          = int(os.environ.get('REPS', '5'))
DETECT_WAIT   = int(os.environ.get('DETECT_WAIT', '5'))
SETTLE_WAIT   = int(os.environ.get('SETTLE_WAIT', '15'))
MTTR_TIMEOUT  = int(os.environ.get('MTTR_TIMEOUT', '120'))
THROTTLE      = float(os.environ.get('THROTTLE', '1.2'))
FAULT_DURATION= os.environ.get('FAULT_DURATION', '60s')

CSV_FIELDS = [
    'runId','pipeline','rca_samples','llm_model','scenario_id','fault','domain','service','intensity','intensity_level','rep',
    'incidentId','rcaCategory','recommendedAction','C','B','H','R','theta','agreement',
    'grounded','autoExecuted','escalated','shadow',
    'decisionLatencyMs','llmLatencyMs','llmCostTokens',
    'mttr_2pct','mttr_5pct','mttr_10pct','injectOk','triggerOk','error'
]

def sh(cmd, timeout=60):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout)

def load_done():
    done = set()
    if os.path.exists(RESULTS):
        with open(RESULTS) as f:
            for row in csv.DictReader(f):
                done.add((row['pipeline'], row.get('rca_samples',''), row['scenario_id'], row['rep']))
    return done

def render_template(sc, name):
    with open(os.path.join(TEMPLATES, f"{sc['fault']}.yaml")) as f:
        t = f.read()
    return (t.replace('__NAME__', name)
             .replace('__NAMESPACE__', sc['namespace'])
             .replace('__SELECTOR__', sc['selector'])
             .replace('__SERVICE__', sc['service'])
             .replace('__INTENSITY__', str(sc['intensity']))
             .replace('__DURATION__', FAULT_DURATION))

def pod_unready_frac(svc, namespace):
    """Fraction of <svc> pods NOT ready. 0.0 = all ready (recovered), 1.0 = all down."""
    q = (f'1 - (sum(kube_pod_status_ready{{namespace="{namespace}",condition="true",'
         f'pod=~"{svc}-.*"}}) / count(kube_pod_status_ready{{namespace="{namespace}",'
         f'condition="true",pod=~"{svc}-.*"}}))')
    try:
        url = f"{PROM_URL}/api/v1/query?query=" + urllib.parse.quote(q)
        r = json.load(urllib.request.urlopen(url, timeout=5))
        res = r['data']['result']
        return float(res[0]['value'][1]) if res else 0.0
    except Exception:
        return -1.0

def poll_mttr(svc, namespace, t_remediate):
    out = {2: None, 5: None, 10: None}
    start = time.time()
    while time.time() - start < MTTR_TIMEOUT:
        er = pod_unready_frac(svc, namespace)
        if er < 0:
            time.sleep(3); continue
        elapsed = time.time() - t_remediate
        for thr in (10, 5, 2):
            if out[thr] is None and er <= thr/100.0:
                out[thr] = round(elapsed, 1)
        if all(out[t] is not None for t in (2,5,10)):
            break
        time.sleep(3)
    return out

def trigger(svc, run_id, fault):
    body = json.dumps({'service': svc, 'runId': run_id, 'faultType': fault}).encode()
    req = urllib.request.Request(f"{AI_ENGINE_URL}/experiment/trigger", data=body,
                                 headers={'Content-Type':'application/json'}, method='POST')
    with urllib.request.urlopen(req, timeout=300) as resp:
        return json.load(resp)

def run_one(sc, rep, writer, fh):
    run_id = f"{PIPELINE}-k{RCA_SAMPLES}-{sc['scenario_id']}-r{rep}"
    name = f"chaos-{sc['scenario_id']}-r{rep}".lower()[:50]
    row = {k: '' for k in CSV_FIELDS}
    row.update({'runId':run_id,'pipeline':PIPELINE,'rca_samples':RCA_SAMPLES,'llm_model':LLM_MODEL,'scenario_id':sc['scenario_id'],
                'fault':sc['fault'],'domain':sc['domain'],'service':sc['service'],
                'intensity':sc['intensity'],'intensity_level':sc['intensity_level'],'rep':rep})
    manifest = render_template(sc, name)
    mf = f"/tmp/{name}.yaml"
    open(mf,'w').write(manifest)
    try:
        inj = sh(f"kubectl apply -f {mf}")
        row['injectOk'] = inj.returncode == 0
        t_inject = time.time()
        time.sleep(DETECT_WAIT)
        try:
            resp = trigger(sc['service'], run_id, sc['fault'])
            row['triggerOk'] = True
            for k in ('incidentId','rcaCategory','recommendedAction','C','B','H','R','theta',
                      'agreement','grounded','autoExecuted','escalated','shadow',
                      'decisionLatencyMs','llmLatencyMs','llmCostTokens'):
                if k in resp: row[k] = resp[k]
        except Exception as e:
            row['triggerOk'] = False; row['error'] = f"trigger:{str(e)[:80]}"
        mttr = poll_mttr(sc['service'], sc['namespace'], t_inject)
        row['mttr_2pct'], row['mttr_5pct'], row['mttr_10pct'] = mttr[2], mttr[5], mttr[10]
    except Exception as e:
        row['error'] = f"run:{str(e)[:80]}"
    finally:
        sh(f"kubectl delete -f {mf} --ignore-not-found=true --wait=false", timeout=90)
        try: os.remove(mf)
        except: pass
    writer.writerow(row); fh.flush(); os.fsync(fh.fileno())
    time.sleep(SETTLE_WAIT + THROTTLE)
    return row

def main():
    scenarios = yaml.safe_load(open(SCENARIOS))['scenarios']
    done = load_done()
    new_file = not os.path.exists(RESULTS)
    fh = open(RESULTS,'a',newline='')
    writer = csv.DictWriter(fh, fieldnames=CSV_FIELDS)
    if new_file: writer.writeheader(); fh.flush()
    total = len(scenarios)*REPS
    done_n = len([d for d in done if d[0]==PIPELINE and (len(d)<2 or d[1]==RCA_SAMPLES)])
    print(f"Pipeline={PIPELINE}  scenarios={len(scenarios)}  reps={REPS}  total={total}  already_done={done_n}")
    n = 0
    for sc in scenarios:
        for rep in range(1, REPS+1):
            n += 1
            key = (PIPELINE, RCA_SAMPLES, sc['scenario_id'], str(rep))
            if key in done:
                continue
            t0 = time.time()
            r = run_one(sc, rep, writer, fh)
            print(f"[{n}/{total}] {r['runId']} grounded={r['grounded']} "
                  f"action={r['recommendedAction']} mttr5={r['mttr_5pct']} "
                  f"({time.time()-t0:.0f}s)")
    fh.close()
    print(f" {PIPELINE} batch complete")

if __name__ == '__main__':
    main()
