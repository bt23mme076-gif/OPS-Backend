import { IsEmail, IsIn, IsOptional, IsString, IsUrl, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export const PARTNER_TYPES = ['college', 'startup'];
export const PARTNER_STAGES = ['research', 'contacted', 'replied', 'meeting', 'proposal', 'won', 'lost'];

const WEB = { protocols: ['http', 'https'], require_protocol: true };

export class UpdatePartnerDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(255) city?: string | null;
  @IsOptional() @IsUrl(WEB) website?: string | null;
  @IsOptional() @IsString() @MaxLength(255) contactName?: string | null;
  @IsOptional() @IsString() @MaxLength(255) contactRole?: string | null;
  @IsOptional() @IsEmail() contactEmail?: string | null;
  @IsOptional() @IsString() @MaxLength(30) contactPhone?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) openings?: string | null;
  @IsOptional() @IsIn(PARTNER_STAGES) stage?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) nextFollowUp?: string | null;
}

export class CreatePartnerDto extends UpdatePartnerDto {
  @IsIn(PARTNER_TYPES) type: string;
  @IsString() @MinLength(1) @MaxLength(255) name: string;
}

export class PartnerNoteDto {
  @IsString() @MinLength(1) @MaxLength(2000) text: string;
}
