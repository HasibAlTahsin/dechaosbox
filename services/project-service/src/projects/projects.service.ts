import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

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
    return project;
  }
}
