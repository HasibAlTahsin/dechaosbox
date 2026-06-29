import { Injectable, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

const DEPLOY_SVC =
  process.env.DEPLOY_SERVICE_URL ??
  'http://deploy-service.production.svc.cluster.local:80';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly http: HttpService,
  ) {}

  async findAll(orgId: string) {
    return this.prisma.withRLS(orgId, (tx: any) =>
      tx.project.findMany({
        where: { orgId, status: 'ACTIVE' },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          framework: true,
          status: true,
          createdAt: true,
          _count: { select: { deployments: true } },
        },
      }),
    );
  }

  async create(data: { name: string; framework?: string }, orgId: string) {
    const slug = data.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
    return this.prisma.withRLS(orgId, (tx: any) =>
      tx.project.create({
        data: {
          name: data.name,
          slug,
          framework: data.framework || 'nodejs',
          orgId,
        },
      }),
    );
  }

  async findOne(id: string, orgId: string) {
    const project = await this.prisma.withRLS(orgId, (tx: any) =>
      tx.project.findFirst({ where: { id, orgId } }),
    );
    if (!project) throw new NotFoundException('Project not found');

    // Downstream call to deploy-service — makes this endpoint fault-visible
    // (a latency/abort fault on deploy-service now propagates to project-service p95)
    let deployments: any = null;
    try {
      const res = await firstValueFrom(
        this.http.get(`${DEPLOY_SVC}/api/v1/deploy/project/${id}`),
      );
      deployments = res.data;
    } catch (e) {
      deployments = { error: 'deploy-service unavailable' };
    }

    return { ...project, deployments };
  }
}
