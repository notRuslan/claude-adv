import {
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEmail,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateMeetingDto {
  @IsString()
  @MinLength(1)
  title: string;

  @IsDateString()
  date: string;

  @IsArray()
  @ArrayUnique()
  @IsEmail({}, { each: true })
  participants: string[];
}
