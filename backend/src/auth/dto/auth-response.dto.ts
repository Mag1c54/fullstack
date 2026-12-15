import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/user.entity.js';

export class AuthResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.refresh...' })
  refreshToken: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType: string;

  @ApiProperty({ example: 3600, description: 'Access token lifetime in seconds' })
  expiresIn: number;

  @ApiProperty({ example: 604800, description: 'Refresh token lifetime in seconds' })
  refreshExpiresIn: number;

  @ApiProperty({ type: () => User })
  user: User;
}
