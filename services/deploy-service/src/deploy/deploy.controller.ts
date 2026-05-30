import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { DeployService } from './deploy.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TriggerDeployDto } from './dto/trigger-deploy.dto';

@Controller('deploy')
@UseGuards(JwtAuthGuard)
export class DeployController {
  constructor(private readonly deploy: DeployService) {}

  @Post()
  trigger(@Body() dto: TriggerDeployDto, @Req() req: any) {
    return this.deploy.triggerDeploy(
      dto.projectId,
      req.user.org_id,
      dto.branch,
      dto.commitSha,
    );
  }

  @Get(':id/status')
  status(@Param('id') id: string, @Req() req: any) {
    return this.deploy.status(id, req.user.org_id);
  }

  @Post(':id/rollback')
  rollback(@Param('id') id: string, @Req() req: any) {
    return this.deploy.rollback(id, req.user.org_id);
  }

  @Get('project/:projectId')
  listByProject(@Param('projectId') projectId: string, @Req() req: any) {
    return this.deploy.listByProject(projectId, req.user.org_id);
  }
}
