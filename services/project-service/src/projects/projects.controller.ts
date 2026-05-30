import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateProjectDto } from './dto/create-project.dto';

@Controller('projects')
@UseGuards(JwtAuthGuard)
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Req() req: any) {
    return this.projects.findAll(req.user.org_id);
  }

  @Post()
  create(@Body() body: CreateProjectDto, @Req() req: any) {
    return this.projects.create(body, req.user.org_id);
  }

  @Get(':id')
  one(@Param('id') id: string, @Req() req: any) {
    return this.projects.findOne(id, req.user.org_id);
  }
}
