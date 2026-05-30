import { IsString, IsOptional, IsUUID } from 'class-validator';

export class TriggerDeployDto {
  @IsUUID()
  projectId: string;

  @IsOptional()
  @IsString()
  branch?: string;

  @IsOptional()
  @IsString()
  commitSha?: string;
}
