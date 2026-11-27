import { IsString, MaxLength, MinLength } from 'class-validator';
import { CreateUserDto } from '../../users/dto/create-user.dto';

export class RegisterDto extends CreateUserDto {
  // Not trimmed: spaces are valid password characters.
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}
