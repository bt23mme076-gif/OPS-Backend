import { IsString, IsOptional, IsUUID, IsArray, ArrayMaxSize, IsUrl, IsIn, IsDateString, IsNotEmpty, MaxLength } from 'class-validator';
import { priorityEnum, squadEnum, taskStatusEnum } from '../../../drizzle/schema';

export class CreateTaskDto {
  @IsString() @IsNotEmpty() @MaxLength(255) title: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsIn(taskStatusEnum.enumValues) status?: string;
  @IsOptional() @IsIn(priorityEnum.enumValues) priority?: string;
  @IsUUID() assignedToId: string;
  @IsDateString() dueDate: string;
  @IsIn(squadEnum.enumValues) squad: string;
  @IsOptional() @IsString() mentorId?: string;

  @IsOptional() @IsString() studentId?: string;
  @IsOptional() @IsUUID() partnerId?: string | null;
  // Drive, Sheet or deck links the assignee needs; http(s) only because the app renders them as links.
  @IsOptional() @IsArray() @ArrayMaxSize(10)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { each: true })
  resourceLinks?: string[];
}
