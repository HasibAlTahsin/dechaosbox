// Circuit Breaker ব্যবহারের উদাহরণ
// যেকোনো service এ inject করে use করো

import { Injectable } from '@nestjs/common';
import { CircuitBreakerService } from './circuit-breaker.service';

@Injectable()
export class ExampleService {
  constructor(private readonly cbService: CircuitBreakerService) {}

  async callAuthService(path: string) {
    const breaker = this.cbService.getBreaker(
      'auth-service',
      async (p: string) => {
        const res = await fetch(`${process.env.AUTH_SERVICE_URL}${p}`);
        if (!res.ok) throw new Error(`Auth service ${res.status}`);
        return res.json();
      },
    );

    // Fallback — circuit open হলে এটা return করবে
    breaker.fallback(() => ({
      error: 'Auth service unavailable, please retry',
    }));

    return breaker.fire(path);
  }

  async callProjectService(path: string) {
    const breaker = this.cbService.getBreaker(
      'project-service',
      async (p: string) => {
        const res = await fetch(`${process.env.PROJECT_SERVICE_URL}${p}`);
        if (!res.ok) throw new Error(`Project service ${res.status}`);
        return res.json();
      },
    );

    breaker.fallback(() => ({
      error: 'Project service unavailable, please retry',
    }));

    return breaker.fire(path);
  }
}
