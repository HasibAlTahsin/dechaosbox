import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ProjectsService } from './projects.service';
import { ProjectsController } from './projects.controller';

@Module({
  imports: [HttpModule.register({ timeout: 5000 })],
  controllers: [ProjectsController],
  providers: [ProjectsService],
})
export class ProjectsModule {}
