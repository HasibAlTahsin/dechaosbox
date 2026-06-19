import http from 'k6/http';
import { sleep } from 'k6';
export const options = { vus: 5, duration: '30m' };  // হালকা: ৫ vus (RAM বাঁচাতে)
const BASE = __ENV.SOCKSHOP_URL || 'http://front-end.sock-shop.svc.cluster.local';
export default function () {
  http.get(`${BASE}/`);
  http.get(`${BASE}/catalogue`);
  sleep(1);
}
