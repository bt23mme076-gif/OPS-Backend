import { IsEmail, IsEnum, IsOptional } from 'class-validator';
import { squadEnum } from '../../../drizzle/schema';

export class InviteUserDto {
  @IsEmail()
  email: string;

  @IsEnum(['SUPER_ADMIN', 'MANAGER', 'INTERN'])
  role: 'SUPER_ADMIN' | 'MANAGER' | 'INTERN';

  @IsOptional()
  @IsEnum(squadEnum.enumValues)
  squad?: (typeof squadEnum.enumValues)[number];
}
