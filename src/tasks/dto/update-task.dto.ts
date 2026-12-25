import { IsString, IsOptional, IsUUID, IsArray, ArrayMaxSize, IsUrl, IsIn, IsDateString, IsNotEmpty, MaxLength } from 'class-validator';
import { priorityEnum, squadEnum, taskStatusEnum } from '../../../drizzle/schema';

export class UpdateTaskDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(255) title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsIn(taskStatusEnum.enumValues) status?: string;
  @IsOptional() @IsIn(priorityEnum.enumValues) priority?: string;
  @IsOptional() @IsUUID() assignedToId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() proofLink?: string;
  @IsOptional() @IsString() feedback?: string;
  @IsOptional() @IsIn(squadEnum.enumValues) squad?: string;

  @IsOptional() @IsString() submissionPrLink?: string;
  @IsOptional() @IsString() submissionDocLink?: string;
  @IsOptional() @IsString() submissionSummary?: string;
  @IsOptional() @IsString() submissionBlockers?: string;
  @IsOptional() @IsString() submittedAt?: string;
  @IsOptional() @IsString() reviewStatus?: string;
  @IsOptional() @IsString() reviewFeedback?: string;
  @IsOptional() @IsString() reviewedAt?: string;
  @IsOptional() @IsUUID() partnerId?: string | null;
  // Drive, Sheet or deck links the assignee needs; http(s) only because the app renders them as links.
  @IsOptional() @IsArray() @ArrayMaxSize(10)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { each: true })
  resourceLinks?: string[];
}