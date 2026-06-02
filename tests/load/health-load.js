import http from 'k6/http';
import { check } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 },   // 0→50 user
    { duration: '1m', target: 100 },   // 50→100 user (load বাড়াই)
    { duration: '30s', target: 0 },    // ramp down
  ],
};

export default function () {
  const res = http.get('https://dechaosbox.local/api/v1/health', {
    insecureSkipTLSVerify: true,  // self-signed cert accept
  });
  check(res, { 'status 200': (r) => r.status === 200 });
}
