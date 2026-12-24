import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateAnnouncementDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) title: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(5000) message: string;
  @IsIn(['GENERAL', 'MEETING', 'DEADLINE', 'URGENT']) type: string;
}
