import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateCustomTagDto {
  @ApiProperty({ example: 'Read later', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  public readonly name!: string;
}
